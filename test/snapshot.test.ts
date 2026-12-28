import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  ipv4AddressFromBytes,
  ipv6AddressFromBytes,
  euiFormat,
  expandUriTemplate,
  InternetTextError,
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

  /** What `write` threw for `given`: its class and message. */
  function thrown(given: Uint8Array): unknown {
    try {
      format.write(given);
    } catch (error) {
      return [(error as Error).constructor, (error as Error).message];
    }
    return 'nothing';
  }

  it('hold no octets in a view over a detached buffer, and never throw for one', () => {
    const view = Uint8Array.of(0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff);
    structuredClone(view.buffer, { transfer: [view.buffer] });
    expect((view.buffer as ArrayBuffer & { readonly detached: boolean }).detached).toBe(true);
    expect(format.isWritable(view)).toBe(false);
    expect(euiFormat({ width: 'EUI_64' }).isWritable(view)).toBe(false);
    expect(thrown(view)).toEqual(thrown(new Uint8Array(0)));
    expect(() => ipv4AddressFromBytes(view)).toThrow('expected 4 octets, found 0');
  });

  it('hold no octets in a view out of its buffer, and never throw for one', () => {
    // ES2024's resizable buffer, which the ES2023 library's types do not hold.
    const Resizable = ArrayBuffer as unknown as new (
      length: number,
      options: { readonly maxByteLength: number },
    ) => ArrayBuffer & { resize(length: number): void };
    const buffer = new Resizable(6, { maxByteLength: 12 });
    const view = new Uint8Array(buffer, 0, 6);
    view.set(octets);
    buffer.resize(5);
    expect(format.isWritable(view)).toBe(false);
    expect(euiFormat({ width: 'EUI_64' }).isWritable(view)).toBe(false);
    expect(thrown(view)).toEqual(thrown(new Uint8Array(0)));
    buffer.resize(12);
    // The octet the shrink cut off comes back as 0.
    expect(format.write(view)).toBe('AA-BB-CC-DD-EE-00');
    const tracking = new Uint8Array(buffer, 6);
    expect(euiFormat({ width: 'EUI_48' }).isWritable(tracking)).toBe(true);
    buffer.resize(4);
    expect(format.isWritable(tracking)).toBe(false);
  });

  it('read a view at an offset from its own octets, and no others of its buffer', () => {
    const buffer = Uint8Array.of(1, 2, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 3, 4).buffer;
    const view = new Uint8Array(buffer, 2, 6);
    expect(format.isWritable(view)).toBe(true);
    expect(format.write(view)).toBe('AA-BB-CC-DD-EE-FF');
    expect(ipv4AddressFromBytes(new Uint8Array(buffer, 2, 4))).toBe('170.187.204.221');
  });

  it("call no subarray, species, iterator or getter of a subclass's", () => {
    class Lying extends Uint8Array {
      static get [Symbol.species](): Uint8ArrayConstructor {
        throw new Error('species was read');
      }
      override get length(): number {
        return 64;
      }
      override subarray(): Uint8Array<ArrayBuffer> {
        throw new Error('subarray was called');
      }
      override slice(): Uint8Array<ArrayBuffer> {
        throw new Error('slice was called');
      }
      override *[Symbol.iterator](): ArrayIterator<number> {
        yield* [1, 2, 3, 4, 5, 6, 7, 8];
        throw new Error('an iterator was called');
      }
    }
    const lying = new Lying(octets);
    Object.defineProperty(lying, 'length', { get: () => 8 });
    Object.defineProperty(lying, 'byteOffset', { get: () => 2 });
    Object.defineProperty(lying, 'buffer', { get: () => new ArrayBuffer(16) });
    expect(format.isWritable(lying)).toBe(true);
    expect(euiFormat({ width: 'EUI_64' }).isWritable(lying)).toBe(false);
    expect(format.write(lying)).toBe('AA-BB-CC-DD-EE-FF');
    expect(ipv4AddressFromBytes(new Lying(Uint8Array.of(192, 0, 2, 1)))).toBe('192.0.2.1');
  });

  it('take no array as octets, sparse, subclassed or with an iterator of its own', () => {
    const sparse = [0xaa, 0xbb, 0xcc, 0xdd, 0xee];
    sparse[7] = 0xff;
    class Octets extends Array<number> {}
    const subclassed = Octets.from(octets);
    const iterated = Array.from(octets);
    Object.defineProperty(iterated, Symbol.iterator, {
      value: () => {
        throw new Error('an iterator was called');
      },
    });
    for (const value of [sparse, subclassed, iterated]) {
      expect(format.isWritable(value as unknown as Uint8Array)).toBe(false);
      expect(() => format.write(value as unknown as Uint8Array)).toThrow(TypeError);
      expect(() => ipv4AddressFromBytes(value as unknown as Uint8Array)).toThrow(TypeError);
    }
  });

  it('take a Uint8Array of another realm', () => {
    const foreign = runInNewContext(
      'Uint8Array.of(0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff)',
    ) as Uint8Array;
    expect(foreign instanceof Uint8Array).toBe(false);
    expect(format.isWritable(foreign)).toBe(true);
    expect(format.write(foreign)).toBe('AA-BB-CC-DD-EE-FF');
    expect(ipv4AddressFromBytes(foreign.subarray(0, 4))).toBe('170.187.204.221');
  });

  /** Each entry that takes octets, given `value`: its answer, or the class of what it threw. */
  function entries(value: unknown): unknown[] {
    const octets = value as Uint8Array;
    const answer = (f: () => unknown): unknown => {
      try {
        return f();
      } catch (error) {
        return (error as Error).constructor;
      }
    };
    const eui64 = euiFormat({ width: 'EUI_64' });
    return [
      format.isWritable(octets),
      eui64.isWritable(octets),
      answer(() => format.write(octets)),
      answer(() => eui64.write(octets)),
      answer(() => ipv4AddressFromBytes(octets)),
      answer(() => ipv6AddressFromBytes(octets)),
    ];
  }

  it('take no other typed array and no DataView given the prototype of a Uint8Array', () => {
    // Rule 11: `instanceof` and `ArrayBuffer.isView` take each of these; the brand takes none.
    const forged = [
      new DataView(new ArrayBuffer(16)),
      new Float64Array(6).fill(1.5),
      new Float64Array(4).fill(1.5),
      new Uint8ClampedArray(16).fill(200),
      new Uint16Array(8).fill(0x101),
    ].map((view) => Object.setPrototypeOf(view, Uint8Array.prototype) as Uint8Array);
    for (const value of forged) {
      expect(value instanceof Uint8Array && ArrayBuffer.isView(value)).toBe(true);
      expect(entries(value)).toEqual([false, false, TypeError, TypeError, TypeError, TypeError]);
    }
  });

  it("read a subclass through the host's getters, whose buffer, byteOffset and length lie", () => {
    class Lying extends Uint8Array {
      override get length(): number {
        return 16;
      }
      override get byteOffset(): number {
        return 3;
      }
      override get buffer(): ArrayBuffer {
        return new ArrayBuffer(32);
      }
    }
    const storage = Uint8Array.of(9, 9, 192, 0, 2, 1, 0xee, 0xff, 9, 9).buffer;
    expect(entries(new Lying(storage, 2, 4))).toEqual([
      false,
      false,
      InternetTextError,
      InternetTextError,
      '192.0.2.1',
      RangeError,
    ]);
    expect(entries(new Lying(storage, 2, 6))).toEqual([
      true,
      false,
      'C0-00-02-01-EE-FF',
      InternetTextError,
      RangeError,
      RangeError,
    ]);
  });

  it('take a Buffer, pooled at an offset or not, as octets', () => {
    const pooled = Buffer.from([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff]);
    const own = Buffer.alloc(6, 0xab);
    expect(pooled.byteOffset >= 0 && own.byteOffset === 0).toBe(true);
    expect(entries(pooled)).toEqual([
      true,
      false,
      'AA-BB-CC-DD-EE-FF',
      InternetTextError,
      RangeError,
      RangeError,
    ]);
    expect(entries(own)[2]).toBe('AB-AB-AB-AB-AB-AB');
    expect(entries(pooled.subarray(1, 5))[4]).toBe('187.204.221.238');
    expect(entries(Buffer.alloc(16, 0))[5]).toBe('::');
  });

  it('take a Uint8Array of another realm at every entry', () => {
    const foreign = (text: string): unknown => runInNewContext(text);
    expect(entries(foreign('Uint8Array.of(0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff)'))).toEqual([
      true,
      false,
      'AA-BB-CC-DD-EE-FF',
      InternetTextError,
      RangeError,
      RangeError,
    ]);
    expect(entries(foreign('Uint8Array.of(192, 0, 2, 1)'))[4]).toBe('192.0.2.1');
    expect(entries(foreign('new Uint8Array(16)'))[5]).toBe('::');
    expect(entries(foreign('new Uint8Array(8)'))[1]).toBe(true);
    // Another realm's forged view is no Uint8Array there either.
    expect(
      entries(foreign('Object.setPrototypeOf(new Float64Array(6), Uint8Array.prototype)')),
    ).toEqual([false, false, TypeError, TypeError, TypeError, TypeError]);
  });

  it('take a revoked proxy as no octets: a check answers false, and a write throws TypeError', () => {
    const { proxy, revoke } = Proxy.revocable(octets, {});
    revoke();
    expect(format.isWritable(proxy)).toBe(false);
    expect(euiFormat({ width: 'EUI_64' }).isWritable(proxy)).toBe(false);
    expect(() => format.write(proxy)).toThrow('octets must be a Uint8Array');
    expect(() => ipv4AddressFromBytes(proxy)).toThrow('octets must be a Uint8Array');
  });
});

describe('an expansion of a list', () => {
  const template = STANDARD_URI_TEMPLATE_FORMAT.read('{x}');

  it("reads each member once by index, and never through the caller's iterator", () => {
    const lying = ['a'];
    Object.defineProperty(lying, Symbol.iterator, {
      value: function* () {
        yield 'a';
      },
    });
    lying.push(1n as unknown as string);
    expect(() => expandUriTemplate(template, { x: lying })).toThrow(TypeError);

    let reads = 0;
    const inTurn = ['a', 'b'];
    Object.defineProperty(inTurn, 0, {
      get: () => (reads++ === 0 ? 'a' : 'a b/\u00fc'),
      enumerable: true,
    });
    expect(expandUriTemplate(template, { x: inTurn })).toBe('a,b');
    expect(reads).toBe(1);
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{x*}'), { x: ['a', 'b'] })).toBe(
      'a,b',
    );
  });

  it('reads its length once', () => {
    let lengths = 0;
    const counted = new Proxy(['a', 'b'], {
      get(target, key, receiver) {
        if (key === 'length') lengths++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{x,x*,y}'), { x: counted })).toBe(
      'a,b,a,b',
    );
    expect(lengths).toBe(2);
  });

  it("walks a map by the host's own forEach, and never its own iterator", () => {
    const map = new Map([['k', 'v']]);
    Object.defineProperty(map, Symbol.iterator, {
      value: () => {
        throw new Error('an iterator was called');
      },
    });
    Object.defineProperty(map, 'forEach', {
      value: () => {
        throw new Error('its forEach was called');
      },
    });
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{x*}'), { x: map })).toBe('k=v');
  });
});

describe('the source', () => {
  it('holds no try statement but the one the lint allows, in the expansion, which is no check', () => {
    const dir = fileURLToPath(new URL('../src/', import.meta.url));
    const found: string[] = [];
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.ts')) continue;
      const source = readFileSync(join(dir, file), 'utf8');
      for (const match of source.matchAll(
        /\btry\s*\{|\bcatch\b|eslint-disable[^\n]*no-restricted-syntax/g,
      )) {
        found.push(`${file}: ${match[0]}`);
      }
    }
    expect(found).toEqual([
      'uriTemplate.ts: eslint-disable-next-line no-restricted-syntax',
      'uriTemplate.ts: try {',
      'uriTemplate.ts: catch',
    ]);
    const expansion = readFileSync(join(dir, 'uriTemplate.ts'), 'utf8');
    const isMap = expansion.slice(expansion.indexOf('function isMap('));
    expect(isMap.slice(0, isMap.indexOf('\n}\n'))).toContain('try {');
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
