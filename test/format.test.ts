import { describe, expect, it } from 'vitest';
import {
  CidrConstraintError,
  hostFormat,
  hostNameFormat,
  hostPortFormat,
  InternetTextError,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  ipv6AddressFormat,
  ipv6NetworkFormat,
  iriFormat,
  IriConstraintError,
  euiFormat,
  MacAddressSyntaxError,
  mailboxFormat,
  parseIpv4Network,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IPV6_NETWORK_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_EUI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  uriTemplateFormat,
  type Ipv4Address,
  type Iri,
} from '../src/index.js';
import { thrownOf } from './support.js';

/**
 * What every format of the library holds to: its reads, quiet and raising, of a text and of a
 * range of a larger one; the refusals a caller gives it, handed the text read; the write rule; the
 * checks of a value; and the checks of its options when it is made.
 */

/** What every format has, of a value of type `V`. */
interface Reading {
  readonly options: object;
  readonly read: (text: string, from?: number, to?: number) => unknown;
  readonly tryRead: (text: string, from?: number, to?: number) => unknown;
  readonly readString: (text: string, from?: number, to?: number) => string;
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  readonly write: (value: never) => string;
  readonly writeString: (text: string) => string;
  readonly isWritable: (value: never) => boolean;
  readonly isWritableString: (text: string) => boolean;
}

/** Each standard format, with a text it reads and one it refuses for its syntax. */
const FORMATS: readonly (readonly [string, Reading, string, string])[] = [
  ['an IPv4 address', STANDARD_IPV4_ADDRESS_FORMAT, '192.0.2.1', '192.0.2.01'],
  ['an IPv6 address', STANDARD_IPV6_ADDRESS_FORMAT, '2001:db8::1', '1::2::3'],
  ['an IPv4 network', STANDARD_IPV4_NETWORK_FORMAT, '10.0.0.0/8', '10.0.0.0/33'],
  ['an IPv6 network', STANDARD_IPV6_NETWORK_FORMAT, '2001:db8::/32', '2001:db8::/129'],
  ['an EUI-48', STANDARD_EUI_FORMAT, '00-1B-63-84-45-E6', '00-1B-63-84-45'],
  ['an EUI-64', euiFormat({ width: 'EUI_64' }), '02-00-5E-10-00-00-00-01', '02-00'],
  ['a host name', STANDARD_HOST_NAME_FORMAT, 'example.com', 'a..b'],
  ['a host', STANDARD_HOST_FORMAT, '[::1]', 'fe80::1%eth0'],
  ['a host and port', STANDARD_HOST_PORT_FORMAT, 'example.com:80', 'h:65536'],
  ['a mailbox', STANDARD_MAILBOX_FORMAT, 'ada@example.com', 'a..b@c'],
  ['an IRI reference', STANDARD_IRI_FORMAT, 'https://example.com/caf\u00e9', 'http://a/^'],
  ['a URI reference', STANDARD_URI_FORMAT, 'https://example.com/', 'http://a/\u00e9'],
  ['a URI Template', STANDARD_URI_TEMPLATE_FORMAT, '/{a}{?b,c}', '{a'],
];

const BEFORE = '\u{1F600}z';

/** What `act` throws: the error itself, of whatever kind. */
function caught(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  throw new Error('nothing was thrown');
}

describe.each(FORMATS)('the format of %s', (_name, format, good, bad) => {
  it('is frozen, its options with it', () => {
    expect(Object.isFrozen(format)).toBe(true);
    expect(Object.isFrozen(format.options)).toBe(true);
  });

  it('reads a range of a larger text as it reads the text, an index moved by its start', () => {
    const larger = `${BEFORE}${good}z`;
    const to = BEFORE.length + good.length;
    expect(format.read(larger, BEFORE.length, to)).toEqual(format.read(good));
    expect(format.tryRead(larger, BEFORE.length, to)).toEqual(format.read(good));
    expect(format.readString(larger, BEFORE.length, to)).toBe(good);
    expect(format.tryReadString(larger, BEFORE.length, to)).toBe(good);
    expect(format.isValid(larger, BEFORE.length, to)).toBe(true);
    // The range's end is the text's when it is not given.
    expect(format.readString(`${BEFORE}${good}`, BEFORE.length)).toBe(good);
    const whole = thrownOf(() => format.read(bad)) as { index?: number };
    const ranged = thrownOf(() =>
      format.read(`${BEFORE}${bad}z`, BEFORE.length, BEFORE.length + bad.length),
    ) as {
      index?: number;
    };
    expect(ranged.constructor).toBe(whole.constructor);
    expect(ranged.index).toBe(whole.index === undefined ? undefined : whole.index + BEFORE.length);
  });

  it('refuses a range that is none, from every read, quiet or not', () => {
    for (const [from, to] of [
      [-1, 1],
      [2, 1],
      [0, good.length + 1],
      [0.5, 1],
      [Number.NaN, 1],
    ] as const) {
      for (const read of [
        format.read,
        format.tryRead,
        format.readString,
        format.tryReadString,
        format.isValid,
      ]) {
        expect(() => read(good, from, to), `${String(from)}, ${String(to)}`).toThrow(RangeError);
      }
    }
  });

  it('answers undefined and false of what is no text, and throws TypeError from a raising read', () => {
    for (const no of [undefined, null, 7, 7n, {}, ['a'], () => good]) {
      const given = no as string;
      expect(format.tryRead(given)).toBeUndefined();
      expect(format.tryReadString(given)).toBeUndefined();
      expect(format.isValid(given)).toBe(false);
      expect(format.isWritableString(given)).toBe(false);
      expect(() => format.read(given)).toThrow(TypeError);
      expect(() => format.readString(given)).toThrow(TypeError);
      expect(() => format.writeString(given)).toThrow(TypeError);
    }
  });

  it('writes what it reads, as its read gives it back, and refuses what its read refuses', () => {
    const value = format.read(good) as never;
    expect(format.isWritable(value)).toBe(true);
    expect(format.read(format.write(value))).toEqual(value);
    expect(format.writeString(good)).toBe(good);
    expect(format.isWritableString(good)).toBe(true);
    expect(format.isWritableString(bad)).toBe(false);
    const read = thrownOf(() => format.read(bad));
    const written = thrownOf(() => format.writeString(bad));
    expect(written).toEqual(read);
    expect((written as Error).constructor).toBe((read as Error).constructor);
  });

  it('answers false from a check of what is no value, where the write throws TypeError', () => {
    for (const no of NO_VALUES) {
      expect(format.isWritable(no as never)).toBe(false);
      expect(() => format.write(no as never)).toThrow(TypeError);
    }
  });
});

/** What is no value of any form: no string, no octets, no template. */
const NO_VALUES: readonly unknown[] = [undefined, null, 7, 7n, {}, [], () => 'a'];

/**
 * Of each format, values of the right shape with a wrong part: a string the form does not spell
 * canonically, octets of another type, a template whose level or variables its text has not.
 */
const FORGED: readonly (readonly [string, Reading, readonly unknown[]])[] = [
  ['an IPv4 address', STANDARD_IPV4_ADDRESS_FORMAT, ['192.0.2.01', '::1', ['192.0.2.1']]],
  ['an IPv6 address', STANDARD_IPV6_ADDRESS_FORMAT, ['2001:DB8::1', '1.2.3.4']],
  ['an IPv4 network', STANDARD_IPV4_NETWORK_FORMAT, ['10.0.0.0/33', '10.0.0.0/08']],
  ['an IPv6 network', STANDARD_IPV6_NETWORK_FORMAT, ['2001:DB8::/32']],
  ['an EUI-48', STANDARD_EUI_FORMAT, [new Uint16Array(6), [0, 1, 2, 3, 4, 5]]],
  ['a host name', STANDARD_HOST_NAME_FORMAT, ['A..B', 'Example.com']],
  ['a host', STANDARD_HOST_FORMAT, ['[::1]', 'Example.com']],
  ['a host and port', STANDARD_HOST_PORT_FORMAT, ['Example.com:80', 'h:080']],
  ['a mailbox', STANDARD_MAILBOX_FORMAT, ['a b@c']],
  ['an IRI reference', STANDARD_IRI_FORMAT, ['a b']],
  [
    'a URI Template',
    STANDARD_URI_TEMPLATE_FORMAT,
    [
      { text: '{a}', level: 2, variables: ['a'] },
      { text: '{a}', level: 1, variables: ['b'] },
      { text: '{a}', level: 1, variables: 'a' },
    ],
  ],
];

describe.each(FORGED)('a forged value of %s', (_name, format, forged) => {
  it('is no value: the check answers false and the write throws TypeError', () => {
    for (const value of forged) {
      expect(format.isWritable(value as never)).toBe(false);
      expect(() => format.write(value as never)).toThrow(TypeError);
    }
  });
});

describe('a check of parts', () => {
  it('answers false for parts of no value, where the write throws', () => {
    const cases: readonly (readonly [() => boolean, () => unknown, ErrorConstructor])[] = [
      [
        () => STANDARD_IPV4_ADDRESS_FORMAT.isWritableParts('1' as never),
        () => STANDARD_IPV4_ADDRESS_FORMAT.writeParts('1' as never),
        TypeError,
      ],
      [
        () => STANDARD_IPV4_ADDRESS_FORMAT.isWritableParts(1n as never),
        () => STANDARD_IPV4_ADDRESS_FORMAT.writeParts(1n as never),
        TypeError,
      ],
      [
        () => STANDARD_IPV4_ADDRESS_FORMAT.isWritableParts(2 ** 32),
        () => STANDARD_IPV4_ADDRESS_FORMAT.writeParts(2 ** 32),
        RangeError,
      ],
      [
        () => STANDARD_IPV6_ADDRESS_FORMAT.isWritableParts(1 as never),
        () => STANDARD_IPV6_ADDRESS_FORMAT.writeParts(1 as never),
        TypeError,
      ],
      [
        () => STANDARD_IPV6_ADDRESS_FORMAT.isWritableParts(-1n),
        () => STANDARD_IPV6_ADDRESS_FORMAT.writeParts(-1n),
        RangeError,
      ],
      [
        () => STANDARD_IPV4_NETWORK_FORMAT.isWritableParts(1, '8' as never),
        () => STANDARD_IPV4_NETWORK_FORMAT.writeParts(1, '8' as never),
        TypeError,
      ],
      [
        () => STANDARD_EUI_FORMAT.isWritableParts(1 as never),
        () => STANDARD_EUI_FORMAT.writeParts(1 as never),
        TypeError,
      ],
      [
        () => STANDARD_HOST_FORMAT.isWritableIpv4('x' as never),
        () => STANDARD_HOST_FORMAT.writeIpv4('x' as never),
        TypeError,
      ],
      [
        () => STANDARD_HOST_FORMAT.isWritableIpv6(1 as never),
        () => STANDARD_HOST_FORMAT.writeIpv6(1 as never),
        TypeError,
      ],
      [
        () => STANDARD_HOST_PORT_FORMAT.isWritableIpv4(1, '80' as never),
        () => STANDARD_HOST_PORT_FORMAT.writeIpv4(1, '80' as never),
        TypeError,
      ],
      [
        () => STANDARD_HOST_PORT_FORMAT.isWritableIpv6(1 as never, 80),
        () => STANDARD_HOST_PORT_FORMAT.writeIpv6(1 as never, 80),
        TypeError,
      ],
    ];
    for (const [check, write, thrown] of cases) {
      expect(check()).toBe(false);
      expect(write).toThrow(thrown);
    }
    // A value no text spells answers false too, and its write is refused as unwritable.
    expect(STANDARD_IPV4_NETWORK_FORMAT.isWritableParts(0, 33)).toBe(false);
    expect(STANDARD_HOST_PORT_FORMAT.isWritableIpv4(1, 65536)).toBe(false);
    expect(caught(() => STANDARD_HOST_PORT_FORMAT.writeIpv4(1, 65536))).toBeInstanceOf(
      InternetTextError,
    );
  });
});

describe('a refusal of a range', () => {
  it("states a host's label by its index in the text, and a part's cause from the part", () => {
    const name = caught(() => STANDARD_HOST_NAME_FORMAT.read('<<<a.b..c>', 3, 9));
    expect(name).toMatchObject({ reason: 'EMPTY_LABEL', index: 7 });
    const long = `xyz${'a'.repeat(64)}.b`;
    expect(caught(() => STANDARD_HOST_NAME_FORMAT.read(long, 3))).toMatchObject({
      index: 3,
      detail:
        'has a label at index 3 that is 64 octets as an A-label, and a label is at most 63 octets',
    });
    expect(caught(() => STANDARD_HOST_FORMAT.read(long, 3))).toMatchObject({
      index: 3,
      detail:
        'has a label at index 3 that is 64 octets as an A-label, and a label is at most 63 octets',
    });
    expect(caught(() => STANDARD_IPV4_NETWORK_FORMAT.read('xyz1.2.3/8', 3))).toMatchObject({
      reason: 'ADDRESS',
      index: 8,
      cause: { reason: 'UNEXPECTED_END', index: 5 },
    });
    expect(caught(() => STANDARD_MAILBOX_FORMAT.read('xyzada@b..c', 3))).toMatchObject({
      reason: 'DOMAIN',
      index: 9,
      cause: { reason: 'EMPTY_LABEL', index: 2 },
    });
    expect(caught(() => STANDARD_HOST_PORT_FORMAT.read('xyza..b:80', 3))).toMatchObject({
      reason: 'HOST',
      index: 5,
      cause: { reason: 'EMPTY_LABEL', index: 2 },
    });
  });
});

describe('a value function', () => {
  it('is called once of a text read, and never of one refused', () => {
    let calls = 0;
    const count = (bits: number): number => {
      calls++;
      return bits;
    };
    expect(STANDARD_IPV4_ADDRESS_FORMAT.readValue('192.0.2.1', count)).toBe(0xc0000201);
    expect(STANDARD_IPV4_ADDRESS_FORMAT.tryReadValue('192.0.2.01', count)).toBeUndefined();
    expect(calls).toBe(1);
  });

  it("that answers null or undefined is the caller's fault, and throws TypeError", () => {
    expect(() => STANDARD_IPV4_ADDRESS_FORMAT.readValue('1.2.3.4', () => null)).toThrow(TypeError);
    expect(() => {
      STANDARD_MAILBOX_FORMAT.tryReadValue('a@b', () => undefined);
    }).toThrow(TypeError);
    expect(() =>
      STANDARD_HOST_FORMAT.readValue('a', { name: () => undefined, ipv4: () => 1, ipv6: () => 1 }),
    ).toThrow(TypeError);
  });

  it('must be one, or an object of one function a kind of host', () => {
    expect(() => STANDARD_IRI_FORMAT.readValue('a', 7 as never)).toThrow(TypeError);
    expect(() => STANDARD_IRI_FORMAT.tryReadValue('a', 7 as never)).toThrow(TypeError);
    expect(() => STANDARD_HOST_FORMAT.readValue('a', { name: () => 1 } as never)).toThrow(
      TypeError,
    );
    expect(() => STANDARD_HOST_PORT_FORMAT.readValue('a', (() => 1) as never)).toThrow(TypeError);
  });

  it('is handed the parts of each form', () => {
    expect(
      STANDARD_IPV6_NETWORK_FORMAT.readValue('2001:db8::/32', (bits, prefix) => [bits, prefix]),
    ).toEqual([0x20010db8n << 96n, 32]);
    expect(STANDARD_EUI_FORMAT.readValue('00-1B-63-84-45-E6', (bits) => bits)).toBe(
      0x001b638445e6n,
    );
    const text = 'x.b\u00fccher.example:8080';
    expect(
      STANDARD_HOST_PORT_FORMAT.readValue(
        text,
        {
          name: (t, from, to, idn, port) => [t.slice(from, to), idn, port],
          ipv4: () => [],
          ipv6: () => [],
        },
        2,
      ),
    ).toEqual(['b\u00fccher.example', true, 8080]);
    expect(
      STANDARD_MAILBOX_FORMAT.readValue('ada@example.com', (t, from, to, at) => [
        t.slice(from, at),
        t.slice(at + 1, to),
      ]),
    ).toEqual(['ada', 'example.com']);
    expect(
      STANDARD_IRI_FORMAT.readValue('http://u@h:8/p?q#f', (...parts) => parts.slice(3)),
    ).toEqual([4, 8, 9, 10, 'REG_NAME', 10, 12, 14, 16]);
    // A part the reference lacks has no position: `undefined`, never -1, whole and in a range.
    expect(STANDARD_IRI_FORMAT.readValue('p', (...parts) => parts.slice(3))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      0,
      undefined,
      undefined,
    ]);
    expect(STANDARD_IRI_FORMAT.readValue(`${BEFORE}p?q`, (...parts) => parts.slice(3), 3)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      3,
      4,
      undefined,
    ]);
    expect(
      STANDARD_IRI_FORMAT.readValue('http://h#f', (...parts) => parts.slice(3)).map(
        (part) => part === -1,
      ),
    ).not.toContain(true);
    expect(STANDARD_URI_TEMPLATE_FORMAT.readValue('{+a}', (_t, _f, _e, level) => level)).toBe(2);
  });
});

describe("a caller's refusal", () => {
  /** A refusal of a plain class, which records what it was handed. */
  class Recorder {
    handed: unknown[] = [];
    syntax(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('syntax');
    }
    constraint(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('constraint');
    }
    length(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('length');
    }
    bound(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('bound');
    }
    hostBits(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('hostBits');
    }
    unwritable(...handed: unknown[]): Error {
      this.handed = handed;
      return new Error('unwritable');
    }
  }

  it('is handed the text read, its range and the format, and its error is thrown', () => {
    const read = new Recorder();
    const format = ipv4AddressFormat({ readRefusal: read });
    const text = `${BEFORE}10.0.0.01z`;
    expect(() => format.read(text, 3, text.length - 1)).toThrow('syntax');
    expect(read.handed).toEqual([text, 3, text.length - 1, format, 'LEADING_ZERO', 11]);
    expect(read.handed[0]).toBe(text);
    expect(read.handed[3]).toBe(format);
    // A quiet read calls no refusal.
    read.handed = [];
    expect(format.tryRead(text, 3, text.length - 1)).toBeUndefined();
    expect(format.isValid(text, 3, text.length - 1)).toBe(false);
    expect(read.handed).toEqual([]);
  });

  it('is handed the figures of a length, a bound and a network with host bits', () => {
    const read = new Recorder();
    const write = new Recorder();
    const references = iriFormat({
      maxLength: 4,
      readRefusal: read,
      writeRefusal: write,
    });
    expect(() => references.read('abcde')).toThrow('length');
    expect(read.handed).toEqual(['abcde', 0, 5, references, 'MAX_LENGTH', 5, 4]);
    // A range is counted alone, in code points, the text around it left out.
    expect(() => references.read(`${BEFORE}ab\u{1F600}cde`, 3, 10)).toThrow('length');
    expect(read.handed).toEqual([`${BEFORE}ab\u{1F600}cde`, 3, 10, references, 'MAX_LENGTH', 6, 4]);
    expect(() => references.write('abcde' as Iri)).toThrow('length');
    expect(write.handed).toEqual([references, 'MAX_LENGTH', 5, 4]);
    expect(() => references.writeString('a^')).toThrow('syntax');
    expect(write.handed).toEqual(['a^', references, 'CHARACTER', 1]);
    // A mailbox's and a template's length are counted so too, of a read, a range and a write; the
    // library's error holds the bound alone.
    const mailboxes = mailboxFormat({
      allowDotAtomDomain: true,
      minLength: 8,
      readRefusal: read,
      writeRefusal: write,
    });
    expect(() => mailboxes.read('\u{1F600}@b.c')).toThrow('length');
    expect(read.handed).toEqual(['\u{1F600}@b.c', 0, 6, mailboxes, 'MIN_LENGTH', 5, 8]);
    expect(() => mailboxes.read('xyz\u{1F600}@b.cxyz', 3, 9)).toThrow('length');
    expect(read.handed).toEqual(['xyz\u{1F600}@b.cxyz', 3, 9, mailboxes, 'MIN_LENGTH', 5, 8]);
    expect(() => mailboxes.write(STANDARD_MAILBOX_FORMAT.read('a@b.c'))).toThrow('length');
    expect(write.handed).toEqual([mailboxes, 'MIN_LENGTH', 5, 8]);
    const shortTemplates = uriTemplateFormat({
      maxLength: 2,
      readRefusal: read,
      writeRefusal: write,
    });
    expect(() => shortTemplates.read('{\u{1F600}}')).toThrow('length');
    expect(read.handed).toEqual(['{\u{1F600}}', 0, 4, shortTemplates, 'MAX_LENGTH', 3, 2]);
    expect(() => shortTemplates.read('xyz{a}', 3, 6)).toThrow('length');
    expect(read.handed).toEqual(['xyz{a}', 3, 6, shortTemplates, 'MAX_LENGTH', 3, 2]);
    expect(() => shortTemplates.write(STANDARD_URI_TEMPLATE_FORMAT.read('{a}'))).toThrow('length');
    expect(write.handed).toEqual([shortTemplates, 'MAX_LENGTH', 3, 2]);

    // The library's own error holds the same count, in code points, beside the bound: of a read,
    // of a range, the text around it left out, and of the text a write would have written.
    const astral = '\u{1F600}';
    const shortIris = iriFormat({ maxLength: 4 });
    const iri = `ab${astral}c${astral}`;
    const shortMailboxes = mailboxFormat({
      allowDotAtomDomain: true,
      allowInternationalized: true,
      maxLength: 4,
    });
    const mailbox = `${astral}@b.c`;
    const longTemplates = uriTemplateFormat({ minLength: 8 });
    const template = `{a}${astral}${astral}`;
    const counted: readonly (readonly [() => unknown, string, number, number])[] = [
      [() => shortIris.read(iri), 'MAX_LENGTH', 4, 5],
      [() => shortIris.read(`${BEFORE}${iri}${BEFORE}`, 3, 3 + iri.length), 'MAX_LENGTH', 4, 5],
      [() => shortIris.write(STANDARD_IRI_FORMAT.read(iri)), 'MAX_LENGTH', 4, 5],
      [() => shortIris.writeString(iri), 'MAX_LENGTH', 4, 5],
      [() => shortMailboxes.read(mailbox), 'MAX_LENGTH', 4, 5],
      [() => shortMailboxes.read(`${BEFORE}${mailbox}`, 3), 'MAX_LENGTH', 4, 5],
      [
        () => shortMailboxes.write(mailboxFormat({ allowInternationalized: true }).read(mailbox)),
        'MAX_LENGTH',
        4,
        5,
      ],
      [() => longTemplates.read(template), 'MIN_LENGTH', 8, 5],
      [
        () => longTemplates.read(`${BEFORE}${template}x`, 3, 3 + template.length),
        'MIN_LENGTH',
        8,
        5,
      ],
      [() => longTemplates.write(STANDARD_URI_TEMPLATE_FORMAT.read(template)), 'MIN_LENGTH', 8, 5],
    ];
    for (const [refused, constraint, bound, count] of counted) {
      const thrown = caught(refused);
      expect(thrown).toMatchObject({ constraint, bound, count });
      expect(Object.keys(thrown as object).sort()).toEqual([
        'bound',
        'constraint',
        'count',
        'name',
      ]);
      expect((thrown as Error).message).not.toContain('it is');
    }
    // A constraint that is no length has neither figure.
    const relative = caught(() => iriFormat({ schemes: ['https'] }).read('a'));
    expect('count' in (relative as object) || 'bound' in (relative as object)).toBe(false);

    const networks = ipv4NetworkFormat({
      minPrefix: 16,
      readRefusal: read,
      writeRefusal: write,
    });
    expect(() => networks.read('10.0.0.0/8')).toThrow('bound');
    expect(read.handed).toEqual(['10.0.0.0/8', 0, 10, networks, 'MIN_PREFIX', 8, 16]);
    expect(() => networks.read('10.1.1.0/16')).toThrow('hostBits');
    expect(read.handed).toEqual(['10.1.1.0/16', 0, 11, networks, 16]);
    expect(() => networks.writeParts(0x0a000000, 33)).toThrow('unwritable');
    expect(write.handed).toEqual([networks, 'PREFIX_LENGTH']);
    expect(() => networks.write(parseIpv4Network('10.1.1.0/16'))).toThrow('hostBits');
    expect(write.handed).toEqual(['10.1.1.0/16', networks, 16]);

    const ports = hostPortFormat({
      maxPort: 100,
      readRefusal: read,
      writeRefusal: write,
    });
    expect(() => ports.read('h:101')).toThrow('bound');
    expect(read.handed).toEqual(['h:101', 0, 5, ports, 'MAX_PORT', 101, 100]);

    const templates = uriTemplateFormat({ maxLevel: 1, readRefusal: read });
    expect(() => templates.read('{+a}')).toThrow('bound');
    expect(read.handed).toEqual(['{+a}', 0, 4, templates, 'MAX_LEVEL', 2, 1]);

    const iris = iriFormat({ schemes: ['https'], readRefusal: read });
    expect(() => iris.read('http:x')).toThrow('constraint');
    expect(read.handed).toEqual(['http:x', 0, 6, iris, 'SCHEMES', 4]);
    expect(() => iris.read('x')).toThrow('constraint');
    expect(read.handed).toEqual(['x', 0, 1, iris, 'SCHEMES', undefined]);
    expect(() => iris.read(`${BEFORE}http:x`, 3)).toThrow('constraint');
    expect(read.handed).toEqual([`${BEFORE}http:x`, 3, 9, iris, 'SCHEMES', 7]);
    // A write's constraint is handed the scheme's end of the text it would write, too.
    const written = iriFormat({ schemes: ['https'], writeRefusal: write });
    expect(() => written.write(STANDARD_IRI_FORMAT.read('http:x'))).toThrow('constraint');
    expect(write.handed).toEqual(['http:x', written, 'SCHEMES', 4]);
    expect(() => written.writeString('x')).toThrow('constraint');
    expect(write.handed).toEqual(['x', written, 'SCHEMES', undefined]);
    // The options that narrow a read refuse as syntax, a value's write at the place in its text.
    const absolute = iriFormat({ refuseRelative: true, refuseFragment: true, writeRefusal: write });
    expect(() => absolute.write(STANDARD_IRI_FORMAT.read('a/b'))).toThrow('syntax');
    expect(write.handed).toEqual(['a/b', absolute, 'MISSING_SCHEME', 0]);
    expect(() => absolute.write(STANDARD_IRI_FORMAT.read('s:a#b'))).toThrow('syntax');
    expect(write.handed).toEqual(['s:a#b', absolute, 'FRAGMENT', 3]);
    const ascii = hostNameFormat({ refuseIdn: true, writeRefusal: write });
    expect(() => ascii.write(STANDARD_HOST_NAME_FORMAT.read('a.XN--Bcher-kva.b'))).toThrow(
      'syntax',
    );
    expect(write.handed).toEqual(['a.bücher.b', ascii, 'INTERNATIONALIZED_LABEL', 2]);
    const portsRequired = hostPortFormat({
      refuseIdn: true,
      refuseNoPort: true,
      writeRefusal: write,
    });
    expect(() => portsRequired.write(STANDARD_HOST_PORT_FORMAT.read('a.xn--bcher-kva:1'))).toThrow(
      'syntax',
    );
    expect(write.handed).toEqual([
      'a.bücher:1',
      portsRequired,
      'HOST',
      2,
      'INTERNATIONALIZED_LABEL',
    ]);
    expect(() => portsRequired.writeIpv6(1n, undefined)).toThrow('syntax');
    expect(write.handed).toEqual(['[::1]', portsRequired, 'MISSING_PORT', 5, undefined]);
  });

  it('must hold every method, each a function', () => {
    expect(() => ipv4AddressFormat({ readRefusal: {} as never })).toThrow(TypeError);
    expect(() => hostPortFormat({ readRefusal: { syntax: () => new Error() } as never })).toThrow(
      'readRefusal.bound must be a function',
    );
    expect(() => mailboxFormat({ writeRefusal: 7 as never })).toThrow(TypeError);
    expect(() => hostFormat({ readRefusal: null as never })).toThrow(TypeError);
  });
});

describe('a value no text spells', () => {
  it('is refused as unwritable, with a reason of the library', () => {
    const wrong = caught(() => STANDARD_EUI_FORMAT.write(new Uint8Array(8)));
    expect(wrong).toBeInstanceOf(InternetTextError);
    expect(wrong).toBeInstanceOf(RangeError);
    expect(wrong).toMatchObject({ name: 'InternetTextError', reason: 'EUI_WIDTH' });
    expect(Object.keys(wrong as object).sort()).toEqual(['name', 'reason']);
    expect(STANDARD_EUI_FORMAT.isWritable(new Uint8Array(8))).toBe(false);
    expect(STANDARD_EUI_FORMAT.isWritableParts(1n << 48n)).toBe(false);
    expect(caught(() => STANDARD_EUI_FORMAT.writeParts(-1n))).toMatchObject({
      reason: 'EUI_WIDTH',
    });
    expect(caught(() => STANDARD_IPV4_NETWORK_FORMAT.writeParts(0, 33))).toMatchObject({
      reason: 'PREFIX_LENGTH',
    });
    expect(caught(() => STANDARD_HOST_PORT_FORMAT.writeIpv4(0, 65536))).toMatchObject({
      reason: 'PORT',
    });
    expect((wrong as Error).message).toBe(
      "the value has no text of the form: it is an EUI of another width than the format's",
    );
  });

  it("of the wrong type, or out of its family, is the caller's fault", () => {
    expect(() => STANDARD_IPV4_ADDRESS_FORMAT.writeParts(1n as never)).toThrow(TypeError);
    expect(() => STANDARD_IPV4_ADDRESS_FORMAT.writeParts(2 ** 32)).toThrow(RangeError);
    expect(() => STANDARD_IPV6_ADDRESS_FORMAT.writeParts(1 as never)).toThrow(TypeError);
    expect(() => STANDARD_IPV4_ADDRESS_FORMAT.write('192.0.2.01' as Ipv4Address)).toThrow(
      TypeError,
    );
    expect(() => STANDARD_IPV4_ADDRESS_FORMAT.write('::1' as Ipv4Address)).toThrow(TypeError);
    expect(() => STANDARD_IRI_FORMAT.write('a b' as Iri)).toThrow(TypeError);
    expect(() =>
      STANDARD_URI_TEMPLATE_FORMAT.write({
        text: '{a}',
        level: 2,
        variables: ['a'],
      }),
    ).toThrow(TypeError);
    expect(STANDARD_URI_TEMPLATE_FORMAT.write({ text: '{a}', level: 1, variables: ['a'] })).toBe(
      '{a}',
    );
  });
});

describe('a write of a value the options refuse', () => {
  it('is refused for the constraint the read would refuse it for', () => {
    const private4 = ipv4AddressFormat({ within: [parseIpv4Network('10.0.0.0/8')] });
    const outside = STANDARD_IPV4_ADDRESS_FORMAT.read('192.0.2.1');
    expect(private4.isWritable(outside)).toBe(false);
    expect(thrownOf(() => private4.write(outside))).toMatchObject({ constraint: 'WITHIN' });
    expect(thrownOf(() => private4.writeParts(0xc0000201))).toMatchObject({ constraint: 'WITHIN' });
    expect(
      caught(() => STANDARD_IPV4_NETWORK_FORMAT.write(parseIpv4Network('10.1.0.0/8'))),
    ).toBeInstanceOf(CidrConstraintError);
    const short = iriFormat({ minLength: 3 });
    const refused = caught(() => short.write('ab' as Iri));
    expect(refused).toEqual(new IriConstraintError('MIN_LENGTH', 3, 2));
    expect(Object.keys(refused as object).sort()).toEqual(['bound', 'constraint', 'count', 'name']);
  });
});

describe('the options a format is made of', () => {
  it('are checked when it is made', () => {
    expect(() => euiFormat({ width: 'EUI_32' as never })).toThrow(RangeError);
    expect(() => euiFormat(7 as never)).toThrow(TypeError);
    expect(() => ipv6NetworkFormat({ minPrefix: 129 })).toThrow(RangeError);
    expect(() => ipv6AddressFormat({ within: [] })).toThrow(
      'within is empty, so the format would admit nothing',
    );
    expect(() => iriFormat({ grammar: 'URL' as never })).toThrow(RangeError);
    expect(() => hostPortFormat({ refuseNoPort: 'no' as never })).toThrow(TypeError);
    expect(() => uriTemplateFormat({ maxLevel: 5 })).toThrow(RangeError);
  });

  it('hold the value in force of each option with a default, and no restriction unset', () => {
    expect(euiFormat().options).toEqual({ width: 'EUI_48' });
    expect(STANDARD_IPV4_NETWORK_FORMAT.options).toEqual({});
    expect(ipv4AddressFormat({ excluding: [] }).options).toEqual({});
    expect(STANDARD_HOST_NAME_FORMAT.options).toEqual({ refuseIdn: false });
    expect(STANDARD_IRI_FORMAT.options).toEqual({
      grammar: 'IRI',
      minLength: 0,
      maxLength: 8192,
      refuseRelative: false,
      refuseFragment: false,
    });
    expect(STANDARD_EUI_FORMAT.read('00-1B-63-84-45-E6')).toBeInstanceOf(Uint8Array);
    expect(caught(() => STANDARD_EUI_FORMAT.read('00-1B'))).toBeInstanceOf(MacAddressSyntaxError);
  });
});
