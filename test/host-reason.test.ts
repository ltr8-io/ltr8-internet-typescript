import { describe, expect, it } from 'vitest';
import {
  HOST_PORT_READ_REFUSAL,
  HOST_PORT_WRITE_REFUSAL,
  HostPortSyntaxError,
  HostSyntaxError,
  STANDARD_HOST_PORT_FORMAT,
  hostPortFormat,
  type HostPort,
  type HostPortFormatOptions,
  type HostPortReadRefusal,
  type HostPortSyntaxReason,
  type HostPortWriteRefusal,
  type HostSyntaxReason,
} from '../src/index.js';

/** What a caller's syntax refusal was handed, of a read or of a write. */
interface Handed {
  readonly reason: HostPortSyntaxReason;
  readonly index: number | undefined;
  readonly hostReason: HostSyntaxReason | undefined;
}

class Recorded extends Error {
  constructor(readonly handed: Handed) {
    super('recorded');
  }
}

const RECORD_READ: HostPortReadRefusal = {
  ...HOST_PORT_READ_REFUSAL,
  syntax: (_text, _from, _to, _format, reason, index, hostReason) =>
    new Recorded({ reason, index, hostReason }),
};

const RECORD_WRITE: HostPortWriteRefusal = {
  ...HOST_PORT_WRITE_REFUSAL,
  syntax: (_text, _format, reason, index, hostReason) =>
    new Recorded({ reason, index, hostReason }),
};

function handed(act: () => unknown): Handed {
  try {
    act();
  } catch (error) {
    if (error instanceof Recorded) return error.handed;
    throw error;
  }
  throw new Error('not refused');
}

/** The library's own refusal of `text` under `options`: its reason, index and cause's reason. */
function own(
  options: HostPortFormatOptions,
  act: (format: ReturnType<typeof hostPortFormat>) => unknown,
): Handed {
  try {
    act(hostPortFormat(options));
  } catch (error) {
    expect(error).toBeInstanceOf(HostPortSyntaxError);
    const refused = error as HostPortSyntaxError;
    const cause = refused.cause;
    if (cause !== undefined) expect(cause).toBeInstanceOf(HostSyntaxError);
    return { reason: refused.reason, index: refused.index, hostReason: cause?.reason };
  }
  throw new Error('not refused');
}

const LONG_NAME = `${Array<string>(127).fill('a').join('.')}.ab`;

/** Texts refused for the host, with the options, the reason and the host's reason. */
const HOST_FAULTS: readonly (readonly [
  string,
  string,
  HostPortFormatOptions,
  HostPortSyntaxReason,
  number | undefined,
  HostSyntaxReason,
])[] = [
  ['an empty label', 'a..b:80', {}, 'HOST', 2, 'EMPTY_LABEL'],
  ['a bad character', 'a_b:80', {}, 'HOST', 1, 'LABEL_CHARACTER'],
  ['a label too long', `${'a'.repeat(64)}.b:80`, {}, 'HOST', 0, 'LABEL_TOO_LONG'],
  ['a name too long', `${LONG_NAME}:80`, {}, 'HOST_TOO_LONG', undefined, 'NAME_TOO_LONG'],
  ['an A-label that is none', 'xn--zz:80', {}, 'HOST', 0, 'NOT_AN_A_LABEL'],
  [
    'the same under refuseIdn',
    'xn--zz:80',
    { refuseIdn: true },
    'HOST',
    0,
    'INTERNATIONALIZED_LABEL',
  ],
  [
    'a U-label under refuseIdn',
    'a.bücher.example:80',
    { refuseIdn: true },
    'HOST',
    2,
    'INTERNATIONALIZED_LABEL',
  ],
  [
    'an A-label under refuseIdn',
    'a.XN--bcher-kva:80',
    { refuseIdn: true, refuseNoPort: true },
    'HOST',
    2,
    'INTERNATIONALIZED_LABEL',
  ],
  ['an IPv6 fault in brackets', '[1::2::3]:80', {}, 'HOST', 6, 'NOT_IPV6'],
  ['a bracketed host of no version', '[v1.]:80', {}, 'HOST', 1, 'NOT_IPV6'],
  ['an IPv4 address of three parts', '1.2.3:80', {}, 'HOST', 5, 'NOT_IPV4'],
];

/** Texts refused for what is not the host. */
const OTHER_FAULTS: readonly (readonly [string, HostPortFormatOptions, HostPortSyntaxReason])[] = [
  ['a:x', {}, 'PORT'],
  ['a:99999', {}, 'PORT_RANGE'],
  ['example.com', { refuseNoPort: true }, 'MISSING_PORT'],
  ['bücher.example:', { refuseNoPort: true }, 'MISSING_PORT'],
  ['[::1', {}, 'UNCLOSED_IP_LITERAL'],
  ['[::1]x', {}, 'AFTER_IP_LITERAL'],
  ['a:1:2', {}, 'UNBRACKETED_IPV6'],
  ['bücher:1:2', { refuseIdn: true }, 'UNBRACKETED_IPV6'],
];

describe("a host and port's syntax refusal is handed the host's reason", () => {
  for (const [what, text, options, reason, index, hostReason] of HOST_FAULTS) {
    it(`a read of ${what}: ${hostReason}, as the library's own cause`, () => {
      const format = hostPortFormat({ ...options, readRefusal: RECORD_READ });
      const got = handed(() => format.read(text));
      expect(got).toEqual({ reason, index, hostReason });
      expect(own(options, (f) => f.read(text))).toEqual(got);
      // Of a range, the index moves and the host's reason does not.
      const moved = handed(() => format.read(`<${text}>`, 1, text.length + 1));
      expect(moved).toEqual({
        reason,
        index: index === undefined ? undefined : index + 1,
        hostReason,
      });
    });

    it(`a write of the text of ${what}: ${hostReason}`, () => {
      const format = hostPortFormat({ ...options, writeRefusal: RECORD_WRITE });
      const got = handed(() => format.writeString(text));
      expect(got).toEqual({ reason, index, hostReason });
      expect(own(options, (f) => f.writeString(text))).toEqual(got);
    });
  }

  for (const [text, options, reason] of OTHER_FAULTS) {
    it(`${reason} of ${JSON.stringify(text)} is handed no host's reason, read or written`, () => {
      const read = handed(() =>
        hostPortFormat({ ...options, readRefusal: RECORD_READ }).read(text),
      );
      expect(read.reason).toBe(reason);
      expect(read.hostReason).toBeUndefined();
      const written = handed(() =>
        hostPortFormat({ ...options, writeRefusal: RECORD_WRITE }).writeString(text),
      );
      expect(written).toEqual(read);
      expect(own(options, (f) => f.read(text))).toEqual(read);
    });
  }

  it("a value's write under refuseIdn is handed INTERNATIONALIZED_LABEL at the U-label", () => {
    for (const text of [
      'a.bücher.example:80',
      'a.xn--bcher-kva.example:80',
      'A.XN--BCHER-KVA.example',
    ]) {
      const value: HostPort = STANDARD_HOST_PORT_FORMAT.read(text);
      const options = { refuseIdn: true };
      const format = hostPortFormat({ ...options, writeRefusal: RECORD_WRITE });
      const got = handed(() => format.write(value));
      expect(got).toEqual({ reason: 'HOST', index: 2, hostReason: 'INTERNATIONALIZED_LABEL' });
      expect(own(options, (f) => f.write(value))).toEqual(got);
    }
  });

  it("a value's write under refuseNoPort is handed no host's reason", () => {
    const format = hostPortFormat({
      refuseIdn: true,
      refuseNoPort: true,
      writeRefusal: RECORD_WRITE,
    });
    expect(handed(() => format.write(STANDARD_HOST_PORT_FORMAT.read('example.com')))).toEqual({
      reason: 'MISSING_PORT',
      index: 11,
      hostReason: undefined,
    });
    expect(handed(() => format.writeIpv6(1n, undefined))).toEqual({
      reason: 'MISSING_PORT',
      index: 5,
      hostReason: undefined,
    });
    expect(handed(() => format.writeIpv4(0xc0000201, undefined))).toEqual({
      reason: 'MISSING_PORT',
      index: 9,
      hostReason: undefined,
    });
  });

  it('a refusal of six parameters, written before the seventh, still works', () => {
    const six: HostPortReadRefusal = {
      ...HOST_PORT_READ_REFUSAL,
      syntax: (_text, _from, _to, _format, reason, index) =>
        new RangeError(`${reason} ${String(index)}`),
    };
    expect(() => hostPortFormat({ readRefusal: six }).read('xn--zz:80')).toThrow('HOST 0');
  });

  it("the library's own refusal, handed no host's reason, keeps its cause", () => {
    const format = hostPortFormat({ refuseIdn: true });
    const error = (HOST_PORT_READ_REFUSAL.syntax as (...args: unknown[]) => Error)(
      'xn--zz:80',
      0,
      9,
      format,
      'HOST',
      0,
    ) as HostPortSyntaxError;
    expect(error.cause?.reason).toBe('INTERNATIONALIZED_LABEL');
  });
});
