import { describe, expect, it } from 'vitest';
import {
  euiFormat,
  expandUriTemplate,
  IRI_READ_REFUSAL,
  iriFormat,
  ipv4AddressFormat,
  ipv6AddressFormat,
  parseIpv4Network,
  parseIpv6Network,
  STANDARD_EUI_FORMAT,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IPV6_NETWORK_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  type IriFormat,
  type IriReadRefusal,
  type UriTemplate,
} from '../src/index.js';

/** A template-shaped object whose every field is a getter, counting each read of it. */
function counted(fields: { text: () => unknown; level: () => unknown; variables: () => unknown }): {
  readonly value: UriTemplate;
  readonly reads: Record<string, number>;
} {
  const reads: Record<string, number> = { text: 0, level: 0, variables: 0 };
  const value = {
    get text() {
      reads.text = (reads.text ?? 0) + 1;
      return fields.text();
    },
    get level() {
      reads.level = (reads.level ?? 0) + 1;
      return fields.level();
    },
    get variables() {
      reads.variables = (reads.variables ?? 0) + 1;
      return fields.variables();
    },
  } as unknown as UriTemplate;
  return { value, reads };
}

/** A getter's answers in turn: the first, then the second ever after. */
function inTurn(first: unknown, second: unknown): () => unknown {
  let calls = 0;
  return () => (calls++ === 0 ? first : second);
}

describe('a check and a write of a template', () => {
  const format = STANDARD_URI_TEMPLATE_FORMAT;

  it('read each field once, and judge and spell what they read', () => {
    for (const act of [
      (value: UriTemplate) => format.isWritable(value),
      (value: UriTemplate) => format.write(value),
    ]) {
      const { value, reads } = counted({
        text: inTurn('{a}', '{b}{c}'),
        level: inTurn(1, 4),
        variables: inTurn(['a'], ['b', 'c']),
      });
      const answered = act(value);
      expect(answered === true || answered === '{a}').toBe(true);
      expect(reads).toEqual({ text: 1, level: 1, variables: 1 });
    }
    const { value } = counted({
      text: inTurn('{a}', '{b}'),
      level: () => 1,
      variables: () => ['a'],
    });
    const written = format.write(value);
    expect(written).toBe('{a}');
    expect(format.read(written)).toEqual({ text: '{a}', level: 1, variables: ['a'] });
  });

  it('walk the variables by index over one read of their length, and call no iterator', () => {
    let lengths = 0;
    const indexes: PropertyKey[] = [];
    const proxied = new Proxy(['a', 'b'], {
      get(target, key, receiver) {
        if (key === 'length') lengths++;
        else if (typeof key === 'string' && /^\d+$/u.test(key)) indexes.push(key);
        else if (key === Symbol.iterator) throw new Error('an iterator was called');
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    const template = { text: '{a}{b}', level: 1, variables: proxied } as unknown as UriTemplate;
    expect(format.isWritable(template)).toBe(true);
    expect(format.write(template)).toBe('{a}{b}');
    expect(lengths).toBe(2);
    expect(indexes).toEqual(['0', '1', '0', '1']);

    class Names extends Array<string> {}
    const subclassed = Names.of('a', 'b');
    Object.defineProperty(subclassed, Symbol.iterator, {
      value: () => {
        throw new Error('an iterator was called');
      },
    });
    const own = { text: '{a}{b}', level: 1, variables: subclassed } as unknown as UriTemplate;
    expect(format.isWritable(own)).toBe(true);
    expect(format.read(format.write(own))).toEqual({
      text: '{a}{b}',
      level: 1,
      variables: ['a', 'b'],
    });
  });

  it('judge a hole as undefined, which is no name', () => {
    // eslint-disable-next-line no-sparse-arrays
    const sparse = ['a', , 'c'];
    const template = { text: '{a}{b}{c}', level: 1, variables: sparse } as unknown as UriTemplate;
    expect(format.isWritable(template)).toBe(false);
    expect(() => format.write(template)).toThrow(TypeError);
    const long = { text: '{a}', level: 1, variables: new Array<string>(1) };
    expect(format.isWritable(long as unknown as UriTemplate)).toBe(false);
  });

  it("let what the caller's own code throws pass, and catch nothing", () => {
    for (const thrown of [new TypeError('a getter'), new RangeError('a getter'), new Error('a')]) {
      const { value } = counted({
        text: () => {
          throw thrown;
        },
        level: () => 1,
        variables: () => ['a'],
      });
      expect(() => format.isWritable(value)).toThrow(thrown);
      expect(() => format.write(value)).toThrow(thrown);
    }
    const { proxy, revoke } = Proxy.revocable({ text: '{a}', level: 1, variables: ['a'] }, {});
    revoke();
    expect(() => format.isWritable(proxy as unknown as UriTemplate)).toThrow(TypeError);
    const variables = Proxy.revocable(['a'], {});
    variables.revoke();
    const revokedNames = { text: '{a}', level: 1, variables: variables.proxy };
    expect(() => format.isWritable(revokedNames as unknown as UriTemplate)).toThrow(TypeError);
  });
});

describe('an expansion of a template it did not make', () => {
  it('reads its text once, and refuses one past the greatest length with its count', () => {
    const text = '\u{1F600}'.repeat(65_537);
    const { value, reads } = counted({
      text: () => text,
      level: () => 1,
      variables: () => [],
    });
    let thrown: unknown;
    try {
      expandUriTemplate(value, {});
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({ constraint: 'MAX_LENGTH', bound: 65_536, count: 65_537 });
    expect(reads.text).toBe(1);
  });
});

describe('a check and a write of octets', () => {
  const format = STANDARD_EUI_FORMAT;
  const octets = Uint8Array.of(0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff);

  it("read the octets from their own storage, calling none of the caller's getters", () => {
    class Longer extends Uint8Array {
      override get length(): number {
        throw new Error('a getter was called');
      }
    }
    const subclassed = new Longer(octets);
    Object.defineProperty(subclassed, Symbol.iterator, {
      value: () => {
        throw new Error('an iterator was called');
      },
    });
    expect(format.isWritable(subclassed)).toBe(true);
    const written = format.write(subclassed);
    expect(written).toBe('AA-BB-CC-DD-EE-FF');
    expect(format.read(written)).toEqual(octets);
    expect(euiFormat({ width: 'EUI_64' }).isWritable(subclassed)).toBe(false);
  });

  it('take no proxy of octets and no object that inherits from them', () => {
    const proxied = new Proxy(octets, {});
    const inherits = Object.create(Uint8Array.prototype) as Uint8Array;
    for (const value of [proxied, inherits, Array.from(octets), new Uint16Array(6)]) {
      expect(format.isWritable(value as Uint8Array)).toBe(false);
      expect(() => format.write(value as Uint8Array)).toThrow(TypeError);
    }
  });
});

describe('a check of a string value', () => {
  it('answers false for a String object, which is no string, and the write throws', () => {
    const cases: readonly (readonly [
      { isWritable(v: never): boolean; write(v: never): string },
      string,
    ])[] = [
      [STANDARD_IPV4_ADDRESS_FORMAT, '192.0.2.1'],
      [STANDARD_IPV6_ADDRESS_FORMAT, '::1'],
      [STANDARD_IPV4_NETWORK_FORMAT, '10.0.0.0/8'],
      [STANDARD_IPV6_NETWORK_FORMAT, '2001:db8::/32'],
      [STANDARD_HOST_NAME_FORMAT, 'example.com'],
      [STANDARD_HOST_FORMAT, 'example.com'],
      [STANDARD_HOST_PORT_FORMAT, 'example.com:80'],
      [STANDARD_MAILBOX_FORMAT, 'a@example.com'],
      [STANDARD_IRI_FORMAT, 'a/b'],
    ];
    for (const [format, text] of cases) {
      expect(format.isWritable(text as never)).toBe(true);
      expect(format.isWritable(Object(text) as never)).toBe(false);
      expect(() => format.write(Object(text) as never)).toThrow(TypeError);
    }
  });
});

describe("an address's check of parts", () => {
  it('holds the bits to the options, as the write does', () => {
    const outside4 = ipv4AddressFormat({ excluding: [parseIpv4Network('10.0.0.0/8')] });
    expect(outside4.isWritableParts(0x0a000001)).toBe(false);
    expect(() => outside4.writeParts(0x0a000001)).toThrow(RangeError);
    expect(outside4.isWritableParts(0x0b000001)).toBe(true);
    const inside4 = ipv4AddressFormat({ within: [parseIpv4Network('10.0.0.0/8')] });
    expect(inside4.isWritableParts(0x0b000001)).toBe(false);
    expect(inside4.isWritableParts(0x0a000001)).toBe(true);
    const inside6 = ipv6AddressFormat({ within: [parseIpv6Network('2001:db8::/32')] });
    expect(inside6.isWritableParts(1n)).toBe(false);
    expect(() => inside6.writeParts(1n)).toThrow(RangeError);
    expect(inside6.isWritableParts(0x20010db8n << 96n)).toBe(true);
  });
});

describe('a range bound', () => {
  it('is absent only where it is undefined: null is no integer, and a RangeError', () => {
    const formats = [
      STANDARD_IPV4_ADDRESS_FORMAT,
      STANDARD_IPV4_NETWORK_FORMAT,
      STANDARD_EUI_FORMAT,
      STANDARD_HOST_NAME_FORMAT,
      STANDARD_HOST_FORMAT,
      STANDARD_HOST_PORT_FORMAT,
      STANDARD_MAILBOX_FORMAT,
      STANDARD_IRI_FORMAT,
      STANDARD_URI_TEMPLATE_FORMAT,
    ] as const;
    for (const format of formats) {
      const read = format as unknown as {
        read(text: string, from?: unknown, to?: unknown): unknown;
        tryRead(text: string, from?: unknown, to?: unknown): unknown;
        isValid(text: string, from?: unknown, to?: unknown): boolean;
        readString(text: string, from?: unknown, to?: unknown): unknown;
      };
      for (const [from, to] of [
        [0, null],
        [null, undefined],
        [null, null],
      ] as const) {
        expect(() => read.read('a', from, to)).toThrow(RangeError);
        expect(() => read.tryRead('a', from, to)).toThrow(RangeError);
        expect(() => read.isValid('a', from, to)).toThrow(RangeError);
        expect(() => read.readString('a', from, to)).toThrow(RangeError);
      }
      expect(() => read.isValid('a', 0, undefined)).not.toThrow();
    }
  });
});

describe("a caller's refusal", () => {
  it('may take a narrower parameter, since its methods are method signatures', () => {
    // This compiles only because `constraint` is a method of the interface, whose parameters are
    // compared both ways: a property typed as a function would refuse the narrower `SCHEMES`.
    const refusal: IriReadRefusal = {
      ...IRI_READ_REFUSAL,
      constraint(
        _text: string,
        _from: number,
        _to: number,
        _format: IriFormat,
        constraint: 'SCHEMES',
        schemeEnd: number | undefined,
      ): Error {
        return new RangeError(`${constraint} ${String(schemeEnd)}`);
      },
    };
    const format = iriFormat({ schemes: ['https'], readRefusal: refusal });
    expect(() => format.read('http://h/')).toThrow('SCHEMES 4');
  });
});
