import { describe, expect, it } from 'vitest';
import {
  euiFormat,
  hostFormat,
  hostNameFormat,
  hostPortFormat,
  iriFormat,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  ipv6AddressFormat,
  ipv6NetworkFormat,
  mailboxFormat,
  uriTemplateFormat,
} from '../src/index.js';

/** A factory as these tests call it: options in, a format or a throw out. */
type Factory = (options: object) => {
  readonly options: object;
  readonly read: (text: string) => unknown;
  readonly writeString: (text: string) => string;
};

/**
 * Each factory, with each of its options but the refusals and values to give it: legal ones,
 * and ones its checks refuse.
 */
const FACTORIES: readonly (readonly [
  string,
  Factory,
  Readonly<Record<string, readonly unknown[]>>,
])[] = [
  [
    'ipv4AddressFormat',
    ipv4AddressFormat,
    {
      within: [['192.0.2.0/24'], ['10.0.0.0/8'], ['2001:db8::/32'], 'x'],
      excluding: [['192.0.2.0/24'], ['10.0.0.0/8'], [{ not: 'a network' }]],
    },
  ],
  [
    'ipv6AddressFormat',
    ipv6AddressFormat,
    {
      within: [['2001:db8::/32'], ['fe80::/10'], ['192.0.2.0/24']],
      excluding: [['2001:db8::/32'], ['fe80::/10'], 'x'],
    },
  ],
  [
    'ipv4NetworkFormat',
    ipv4NetworkFormat,
    {
      minPrefix: [8, 24, 40, 'x'],
      maxPrefix: [16, 32, -1],
      within: [['192.0.2.0/24'], ['10.0.0.0/8'], ['192.0.2.1/24']],
      excluding: [['192.0.2.0/24'], ['10.0.0.0/8'], 'x'],
    },
  ],
  [
    'ipv6NetworkFormat',
    ipv6NetworkFormat,
    {
      minPrefix: [16, 64, 129],
      maxPrefix: [48, 128, 'x'],
      within: [['2001:db8::/32'], ['fe80::/10'], ['10.0.0.0/8']],
      excluding: [['2001:db8::/32'], ['fe80::/10'], 'x'],
    },
  ],
  ['euiFormat', euiFormat, { width: ['EUI_48', 'EUI_64', 'EUI_32'] }],
  ['hostNameFormat', hostNameFormat, { allowIdn: [true, false, 'yes'] }],
  ['hostFormat', hostFormat, {}],
  [
    'hostPortFormat',
    hostPortFormat,
    {
      allowIdn: [true, false, 1],
      allowNoPort: [true, false, 'no'],
      minPort: [1, 1024, 70_000],
      maxPort: [80, 65_535, -1],
    },
  ],
  [
    'mailboxFormat',
    mailboxFormat,
    {
      minLength: [1, 10, 1_000_000],
      maxLength: [100, 254, 1_000_000, 'x'],
      allowDotAtomDomain: [true, false, 0],
      allowInternationalized: [true, false, 'yes'],
    },
  ],
  [
    'iriFormat',
    iriFormat,
    {
      grammar: ['IRI', 'URI', 'URL'],
      minLength: [1, 10, 1_000_000],
      maxLength: [100, 8192, 1_000_000, 'x'],
      schemes: [['https'], ['http', 'https'], [], ['1x'], 'x'],
      allowRelative: [true, false, 'no'],
      allowFragment: [true, false, 1],
    },
  ],
  [
    'uriTemplateFormat',
    uriTemplateFormat,
    {
      minLength: [1, 10, 1_000_000],
      maxLength: [100, 8192, 1_000_000, 'x'],
      maxLevel: [1, 4, 9],
    },
  ],
];

/** What a factory made of `options`: the options it states, or the class and message it threw. */
function outcome(factory: Factory, options: object): unknown {
  try {
    return { options: factory(options).options };
  } catch (error) {
    return { thrown: (error as Error).constructor.name, message: (error as Error).message };
  }
}

/**
 * Options whose `name` is an inherited getter on a frozen object, answering `answers` in turn and
 * then the last again, with a count of its reads.
 */
function inTurn(
  name: string,
  answers: readonly unknown[],
  others: Readonly<Record<string, unknown>> = {},
): { readonly options: object; readonly reads: () => number } {
  let reads = 0;
  const prototype = Object.defineProperty({}, name, {
    get: () => answers[Math.min(reads++, answers.length - 1)],
  });
  const options = Object.create(prototype) as Record<string, unknown>;
  for (const [other, value] of Object.entries(others)) {
    if (other !== name) options[other] = value;
  }
  return { options: Object.freeze(options), reads: () => reads };
}

/** The other options each option is tried beside: a mailbox's length is set only beside one. */
const BESIDE: Readonly<Record<string, readonly Readonly<Record<string, unknown>>[]>> = {
  mailboxFormat: [{}, { allowDotAtomDomain: true }],
};

describe('a factory reads each option once', () => {
  for (const [label, factory, options] of FACTORIES) {
    for (const [name, values] of Object.entries(options)) {
      it(`${label}: ${name}, answering two values in turn, makes the first's format or refuses it`, () => {
        for (const others of BESIDE[label] ?? [{}]) {
          for (const first of values) {
            for (const second of values) {
              if (first === second) continue;
              const given = inTurn(name, [first, second], others);
              expect(outcome(factory, given.options)).toEqual(
                outcome(factory, { ...others, [name]: first }),
              );
              expect(given.reads()).toBe(1);
            }
          }
        }
      });
    }
  }

  it('never holds a bound past its upper bound', () => {
    for (const factory of [iriFormat, mailboxFormat, uriTemplateFormat] as Factory[]) {
      const { options } = inTurn('maxLength', [100, 1_000_000], { allowDotAtomDomain: true });
      expect(factory(options).options).toMatchObject({ maxLength: 100 });
    }
    expect(() => iriFormat(inTurn('maxLength', [1_000_000, 100]).options)).toThrow(RangeError);
  });

  it('never holds an empty list of schemes', () => {
    const format = iriFormat(inTurn('schemes', [['https'], []]).options);
    expect(format.options.schemes).toEqual(['https']);
    expect(format.isValid('https://example.com/')).toBe(true);
    expect(() => iriFormat(inTurn('schemes', [[], ['https']]).options)).toThrow(RangeError);
  });

  it('states the network it judges by', () => {
    const format = ipv4AddressFormat(inTurn('within', [['192.0.2.0/24'], ['10.0.0.0/8']]).options);
    expect(format.options.within).toEqual(['192.0.2.0/24']);
    expect(format.isValid('192.0.2.1')).toBe(true);
    expect(format.isValid('10.0.0.1')).toBe(false);
    const network = ipv4NetworkFormat(
      inTurn('excluding', [['10.0.0.0/8'], ['192.0.2.0/24']]).options,
    );
    expect(network.options.excluding).toEqual(['10.0.0.0/8']);
    expect(network.isValid('10.1.0.0/16')).toBe(false);
    expect(network.isValid('192.0.2.0/24')).toBe(true);
  });

  it("reads a list by index over one read of its length, and never through the caller's iterator", () => {
    let reads = 0;
    const within = Object.freeze(
      Object.defineProperty([] as string[], 0, {
        get: () => (reads++ === 0 ? '192.0.2.0/24' : '10.0.0.0/8'),
        enumerable: true,
      }),
    );
    const format = ipv4AddressFormat({ within } as never);
    expect(reads).toBe(1);
    expect(format.options.within).toEqual(['192.0.2.0/24']);
    expect(format.isValid('10.0.0.1')).toBe(false);

    const lying = ['192.0.2.0/24'];
    Object.defineProperty(lying, Symbol.iterator, {
      value: function* () {
        yield '198.51.100.0/24';
      },
    });
    const byIndex = ipv4AddressFormat({ within: lying } as never);
    expect(byIndex.options.within).toEqual(['192.0.2.0/24']);
    expect(byIndex.isValid('192.0.2.1')).toBe(true);
    expect(byIndex.isValid('198.51.100.1')).toBe(false);

    const schemes = ['https'];
    Object.defineProperty(schemes, Symbol.iterator, {
      value: function* () {
        yield '1 is no scheme';
      },
    });
    expect(iriFormat({ schemes }).options.schemes).toEqual(['https']);

    let lengths = 0;
    const counted = new Proxy(['192.0.2.0/24'], {
      get(target, key, receiver) {
        if (key === 'length') lengths++;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    ipv4NetworkFormat({ within: counted } as never);
    expect(lengths).toBe(1);
  });

  it("keeps nothing of the caller's options once made", () => {
    const within = ['192.0.2.0/24'];
    const schemes = ['https'];
    const address = ipv4AddressFormat({ within } as never);
    const reference = iriFormat({ schemes });
    within[0] = '10.0.0.0/8';
    schemes[0] = 'ftp';
    expect(address.options.within).toEqual(['192.0.2.0/24']);
    expect(address.isValid('10.0.0.1')).toBe(false);
    expect(reference.isValid('ftp://example.com/')).toBe(false);
    expect(Object.isFrozen(address.options.within)).toBe(true);
  });
});

/** A refusal of every method in `methods`, each answering an error that names `answer`. */
function refusalOf(methods: readonly string[], answer: string): Record<string, unknown> {
  const refusal: Record<string, unknown> = {};
  for (const method of methods) {
    refusal[method] = (): Error => new Error(answer);
  }
  return refusal;
}

/** Each factory, the methods of its read and its write refusal, and a text each refuses. */
const REFUSALS: readonly (readonly [string, Factory, readonly string[], readonly string[]])[] = [
  ['ipv4AddressFormat', ipv4AddressFormat, ['syntax', 'constraint'], ['syntax', 'constraint']],
  ['ipv6AddressFormat', ipv6AddressFormat, ['syntax', 'constraint'], ['syntax', 'constraint']],
  [
    'ipv4NetworkFormat',
    ipv4NetworkFormat,
    ['syntax', 'constraint', 'hostBits', 'bound'],
    ['syntax', 'constraint', 'hostBits', 'bound', 'unwritable'],
  ],
  [
    'ipv6NetworkFormat',
    ipv6NetworkFormat,
    ['syntax', 'constraint', 'hostBits', 'bound'],
    ['syntax', 'constraint', 'hostBits', 'bound', 'unwritable'],
  ],
  ['euiFormat', euiFormat, ['syntax'], ['syntax', 'unwritable']],
  ['hostNameFormat', hostNameFormat, ['syntax', 'constraint'], ['syntax', 'constraint']],
  ['hostFormat', hostFormat, ['syntax'], ['syntax']],
  [
    'hostPortFormat',
    hostPortFormat,
    ['syntax', 'constraint', 'bound'],
    ['syntax', 'constraint', 'bound', 'unwritable'],
  ],
  ['mailboxFormat', mailboxFormat, ['syntax', 'length'], ['syntax', 'length']],
  ['iriFormat', iriFormat, ['syntax', 'length', 'constraint'], ['syntax', 'length', 'constraint']],
  [
    'uriTemplateFormat',
    uriTemplateFormat,
    ['syntax', 'length', 'bound'],
    ['syntax', 'length', 'bound'],
  ],
];

/** What `act` threw, by its message. */
function thrownBy(act: () => unknown): string {
  try {
    act();
  } catch (error) {
    return (error as Error).message;
  }
  return 'nothing was thrown';
}

describe("a refusal's methods are read once, where the format is made", () => {
  for (const [label, factory, readMethods, writeMethods] of REFUSALS) {
    const refused = ' x';
    const cases = [
      ['readRefusal', readMethods, (format: ReturnType<Factory>) => format.read(refused)],
      ['writeRefusal', writeMethods, (format: ReturnType<Factory>) => format.writeString(refused)],
    ] as const;
    for (const [option, methods, act] of cases) {
      it(`${label}: ${option}'s methods, reassigned after the format is made, change nothing`, () => {
        const refusal = refusalOf(methods, 'first');
        const format = factory({ [option]: refusal });
        Object.assign(refusal, refusalOf(methods, 'second'));
        expect(thrownBy(() => act(format))).toBe('first');
      });

      it(`${label}: ${option}'s getter methods are read once each, and the first is kept`, () => {
        const reads: Record<string, number> = {};
        const refusal = {};
        for (const method of methods) {
          reads[method] = 0;
          Object.defineProperty(refusal, method, {
            get: () => {
              reads[method] = (reads[method] ?? 0) + 1;
              return reads[method] === 1
                ? (): Error => new Error('first')
                : (): Error => new Error('second');
            },
          });
        }
        const format = factory({ [option]: refusal });
        expect(Object.values(reads).every((count) => count === 1)).toBe(true);
        expect(thrownBy(() => act(format))).toBe('first');
        expect(thrownBy(() => act(format))).toBe('first');
        expect(Object.values(reads).every((count) => count === 1)).toBe(true);
      });

      it(`${label}: ${option}'s method is called with the caller's object as this`, () => {
        const seen: unknown[] = [];
        const refusal: Record<string, unknown> = {};
        for (const method of methods) {
          refusal[method] = function (this: unknown): Error {
            seen.push(this);
            return new Error('called');
          };
        }
        const format = factory({ [option]: refusal });
        expect(thrownBy(() => act(format))).toBe('called');
        expect(seen).toHaveLength(1);
        expect(seen[0]).toBe(refusal);
      });

      it(`${label}: ${option} with a method that is no function is refused when made`, () => {
        for (const method of methods) {
          const refusal = { ...refusalOf(methods, 'first'), [method]: 'no function' };
          expect(() => factory({ [option]: refusal })).toThrow(TypeError);
        }
      });
    }
  }
});
