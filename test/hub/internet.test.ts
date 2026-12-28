import { describe, expect, it } from 'vitest';

import {
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  IriConstraintError,
  PunycodeLimitError,
  PunycodeSyntaxError,
  UriTemplateExpansionError,
  type PunycodeLimit,
} from '../../src/index.js';
import * as PACKAGE from '../../src/index.js';
import { punycodeWriteRefusal } from '../../src/punycode.js';
import {
  CallerRefusal,
  COUNTS,
  type Handing,
  internetAdapter,
  PUNYCODE_FUNCTIONS,
} from './internet.js';
import {
  describeHubSuite,
  describeReaderProofs,
  type Hub,
  hubCases,
  type HubCase,
  judgeCase,
  openHub,
  plantedAdapter,
  type PortRefusal,
  withMember,
} from './suite.js';

/**
 * ltr8-internet's stated cases, judged by the shared reader through this port's adapter; the
 * reader's proofs over them; and the answers of this library planted wrong, each failing a case.
 */

describeHubSuite(internetAdapter());
describeHubSuite({ ...internetAdapter(), counts: { ...COUNTS, run: COUNTS.run - 1 } }, true);
describeReaderProofs(internetAdapter(), ['octets']);

const SUITE = hubCases('ltr8-internet');
const OPENED = 'directory' in SUITE ? openHub(internetAdapter(), SUITE.directory) : undefined;
const HUB: Hub | undefined = OPENED === undefined || 'faults' in OPENED ? undefined : OPENED;
const ALL: readonly HubCase[] = HUB?.suite.files.flatMap((file) => file.cases) ?? [];

/** The first case of the suite that `fits`, which the reader passes as the library answers. */
function first(fits: (c: HubCase) => boolean): HubCase {
  const found = ALL.find(fits);
  if (found === undefined || HUB === undefined) throw new Error('the suite holds no such case');
  expect(judgeCase(HUB, found), found.id).toEqual([]);
  return found;
}

type Member = (...args: unknown[]) => unknown;

/** What the reader finds in `c` where `member` of its formats answers as `planted`. */
function planted(
  c: HubCase,
  member: string,
  plant: (original: Member, caller: boolean) => Member,
): readonly string[] {
  if (HUB === undefined) return [];
  const adapter = plantedAdapter(HUB.adapter, c.format, (made, caller) =>
    withMember(made, member, (original) => plant(original, caller)),
  );
  return judgeCase({ ...HUB, adapter }, c);
}

/**
 * A member that throws `thrown` where the library refuses, and answers as it does elsewhere; of a
 * format with the reader's caller refusals, the library's own, but where `ofCaller` is set, when it
 * is only the format with the reader's that throws it.
 */
function refusing(
  thrown: (args: readonly unknown[]) => unknown,
  ofCaller = false,
): (original: Member, caller?: boolean) => Member {
  return (original, caller = false) =>
    (...args) => {
      if (caller !== ofCaller) return original(...args);
      try {
        return original(...args);
      } catch {
        throw thrown(args);
      }
    };
}

/** A member that answers `answer` in place of the library's. */
const answering = (answer: unknown) => (): Member => () => answer;

function callerRefusal(refusal: Omit<PortRefusal, 'caller'>): () => CallerRefusal {
  return () => new CallerRefusal({ ...refusal, caller: true });
}

/** Where the range a read was given begins: 0 of a whole text. */
function from(args: readonly unknown[]): number {
  const start = args[1];
  return typeof start === 'number' ? start : 0;
}

const LENGTHS: readonly string[] = ['min_length', 'max_length'];

const accepted = (c: HubCase) =>
  c.input !== undefined && c.refused === undefined && c.accepted !== undefined;

describe.skipIf(HUB === undefined)('the reader of ltr8-internet, given a wrong answer', () => {
  it('fails a read refused for another reason, at another index, or of another kind', () => {
    const c = first((o) => o.format === 'ipv4' && o.refused?.reason === 'LEADING_ZERO');
    const index = c.refused?.index ?? 0;
    // An index is into the text given, so of a range it counts from the larger text's start.
    const error = (reason: string, at: number) => (args: readonly unknown[]) =>
      new InternetAddressSyntaxError('IPV4', reason as never, at + from(args));
    expect(planted(c, 'read', refusing(error('LEADING_ZERO', index)))).toEqual([]);
    expect(planted(c, 'read', refusing(error('OCTET_COUNT', index)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error('LEADING_ZERO', index + 1)))).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing(() => new InternetAddressConstraintError('WITHIN')),
      ),
    ).not.toEqual([]);
    // A reason that names no position is held to have none.
    const name = first(
      (o) =>
        o.format === 'host-name' && o.input !== undefined && o.refused?.reason === 'NAME_TOO_LONG',
    );
    const named = (at: number | undefined) => () =>
      new HostSyntaxError('a host name', 'NAME_TOO_LONG', at, 'planted');
    expect(planted(name, 'read', refusing(named(undefined)))).toEqual([]);
    expect(planted(name, 'read', refusing(named(0)))).not.toEqual([]);
  });

  it('fails a refusal with no index where one is due, and a figure where none is due', () => {
    // An index is due: one moved onto another character of an ASCII text, and none at all.
    const c = first(
      (o) =>
        o.format === 'host-name' &&
        o.input !== undefined &&
        /^[\x20-\x7e]*$/u.test(o.input) &&
        o.refused?.index !== undefined &&
        o.refused.index + 1 < o.input.length,
    );
    const reason = c.refused?.reason as never;
    const index = c.refused?.index ?? 0;
    const syntax = (at: number | undefined) => (args: readonly unknown[]) =>
      new HostSyntaxError('a host name', reason, at === undefined ? at : at + from(args), 'x');
    expect(planted(c, 'read', refusing(syntax(index)))).toEqual([]);
    expect(planted(c, 'read', refusing(syntax(index + 1)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(syntax(undefined)))).not.toEqual([]);
    // No count is due of a constraint that holds none, nor of syntax.
    const within = first(
      (o) =>
        o.format === 'ipv4' &&
        o.input !== undefined &&
        o.refused?.constraint === 'within' &&
        o.refused.count === undefined,
    );
    const holding = (error: Error, figure: 'count', value: number) => () =>
      Object.defineProperty(error, figure, { value, enumerable: true });
    const constraint = () => new InternetAddressConstraintError('WITHIN');
    expect(planted(within, 'read', refusing(constraint))).toEqual([]);
    expect(
      planted(
        within,
        'read',
        refusing(() => holding(constraint(), 'count', 7)()),
      ),
    ).not.toEqual([]);
    const zero = first((o) => o.format === 'ipv4' && o.refused?.reason === 'LEADING_ZERO');
    const leading = (args: readonly unknown[]) =>
      new InternetAddressSyntaxError(
        'IPV4',
        'LEADING_ZERO',
        (zero.refused?.index ?? 0) + from(args),
      );
    expect(planted(zero, 'read', refusing(leading))).toEqual([]);
    expect(
      planted(
        zero,
        'read',
        refusing((args) => holding(leading(args), 'count', 7)()),
      ),
    ).not.toEqual([]);
  });

  it('fails a constraint refusal of the library that names an index', () => {
    const c = first(
      (o) =>
        o.format === 'ipv4' &&
        o.input !== undefined &&
        o.refused?.constraint === 'within' &&
        o.refused.count === undefined,
    );
    const indexed = () =>
      Object.defineProperty(new InternetAddressConstraintError('WITHIN'), 'index', {
        value: 0,
        enumerable: true,
      });
    expect(planted(c, 'read', refusing(indexed))).not.toEqual([]);
  });

  it('fails what a factory throws that is not its refusal of the options', () => {
    const c = first((o) => o.format === 'ipv4' && o.refused?.options === true);
    if (HUB === undefined) return;
    const formats = HUB.adapter.formats;
    const ipv4 = formats.ipv4;
    if (ipv4 === undefined) throw new Error('no ipv4');
    const throwing = (error: Error) => ({
      ...HUB.adapter,
      formats: {
        ...formats,
        ipv4: {
          ...ipv4,
          make: () => {
            throw error;
          },
        },
      },
    });
    expect(judgeCase({ ...HUB, adapter: throwing(new RangeError('x')) }, c)).toEqual([]);
    expect(judgeCase({ ...HUB, adapter: throwing(new TypeError('x')) }, c)).not.toEqual([]);
  });

  it('reads an IPv6 network of an option written in full, with no "::"', () => {
    const c = first(
      (o) =>
        o.format === 'ipv6' &&
        o.input !== undefined &&
        o.refused === undefined &&
        Array.isArray(o.options?.within) &&
        o.options.within.length === 1 &&
        o.options.within[0] === '2001:db8::/32',
    );
    if (HUB === undefined) return;
    const full = { ...c, options: { ...c.options, within: ['2001:db8:0:0:0:0:0:0/32'] } };
    expect(judgeCase(HUB, full)).toEqual([]);
  });

  it("fails a limit of another kind or bound, and Punycode's refusal as data of another", () => {
    const c = first(
      (o) => o.format === 'punycode' && o.input !== undefined && o.refused?.reason === 'TOO_LONG',
    );
    const limit = (bound: number) => () => new PunycodeLimitError('TOO_LONG', bound, 0);
    expect(planted(c, 'parsePunycode', refusing(limit(256)))).toEqual([]);
    expect(planted(c, 'parsePunycode', refusing(limit(255)))).not.toEqual([]);
    expect(
      planted(
        c,
        'parsePunycode',
        refusing(() => new PunycodeSyntaxError('TOO_LONG' as never, 0)),
      ),
    ).not.toEqual([]);
    const answer = (refusal: object) => answering(Object.freeze(refusal));
    expect(
      planted(c, 'punycodeRefusal', answer({ limit: 'TOO_LONG', bound: 256, index: 0 })),
    ).toEqual([]);
    expect(
      planted(c, 'punycodeRefusal', answer({ limit: 'TOO_LONG', bound: 256, index: 1 })),
    ).not.toEqual([]);
    expect(planted(c, 'punycodeRefusal', answer({ reason: 'TOO_LONG', index: 0 }))).not.toEqual([]);
    expect(
      planted(c, 'punycodeRefusal', answering({ limit: 'TOO_LONG', bound: 256, index: 0 })),
    ).not.toEqual([]);
  });

  it('fails a constraint of another name, count or bound, and a count where none is held', () => {
    const c = first(
      (o) =>
        o.format === 'uri-reference' &&
        o.input !== undefined &&
        o.refused?.constraint === 'max_length' &&
        typeof o.options?.max_length === 'number',
    );
    const count = c.refused?.count ?? 0;
    const bound = c.options?.max_length as number;
    const error = (b: number, n?: number) => () => new IriConstraintError('MAX_LENGTH', b, n);
    expect(planted(c, 'read', refusing(error(bound, count)))).toEqual([]);
    expect(planted(c, 'read', refusing(error(bound, count + 1)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound + 1, count)))).not.toEqual([]);
    expect(planted(c, 'read', refusing(error(bound)))).not.toEqual([]);
    expect(
      planted(
        c,
        'read',
        refusing(() => new IriConstraintError('MIN_LENGTH', bound, count)),
      ),
    ).not.toEqual([]);
    const schemes = first(
      (o) =>
        o.format === 'uri-reference' &&
        o.input !== undefined &&
        o.refused?.constraint === 'schemes',
    );
    const of = (more: Partial<PortRefusal>) =>
      refusing(callerRefusal({ kind: 'constraint', name: 'SCHEMES', ...more }), true);
    expect(planted(schemes, 'read', of({}))).toEqual([]);
    expect(planted(schemes, 'read', of({ count: 3 }))).not.toEqual([]);
    // A bound on the value: the port's bound, as the reader's caller refusal is handed it.
    const level = first(
      (o) =>
        o.format === 'uri-template' &&
        o.input !== undefined &&
        o.refused?.constraint === 'max_level' &&
        typeof o.options?.max_level === 'number',
    );
    const maxLevel = level.options?.max_level as number;
    const bounded = (bound: number) =>
      refusing(callerRefusal({ kind: 'constraint', name: 'MAX_LEVEL', bound }), true);
    expect(planted(level, 'read', bounded(maxLevel))).toEqual([]);
    expect(planted(level, 'read', bounded(maxLevel + 1))).not.toEqual([]);
  });

  it('fails a value read, a text written and a check, each of one entry point alone', () => {
    const c = first((o) => o.format === 'ipv4' && accepted(o) && o.written !== undefined);
    expect(planted(c, 'read', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(c, 'readValue', answering('0a000001'))).not.toEqual([]);
    expect(planted(c, 'readString', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(c, 'tryRead', answering(undefined))).not.toEqual([]);
    expect(planted(c, 'isValid', answering(false))).not.toEqual([]);
    expect(planted(c, 'write', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(c, 'writeParts', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(c, 'isWritable', answering(false))).not.toEqual([]);
    expect(
      planted(
        c,
        'writeString',
        (original) =>
          (...args) =>
            `${String(original(...args))}0`,
      ),
    ).not.toEqual([]);
    const reference = first((o) => o.format === 'iri-reference' && accepted(o));
    expect(planted(reference, 'read', answering('x:y'))).not.toEqual([]);
    const host = first(
      (o) => o.format === 'host' && accepted(o) && JSON.stringify(o.accepted).includes('ipv4'),
    );
    expect(planted(host, 'writeIpv4', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(host, 'isWritableIpv4', answering(false))).not.toEqual([]);
  });

  // Every value of these formats is written, so each check answers true of every case, and only
  // a check answering false can show it asked.
  it('fails each check of a format whose every value is written, answering false', () => {
    for (const format of ['eui48', 'eui64']) {
      const c = first((o) => o.format === format && accepted(o));
      expect(planted(c, 'isWritable', answering(false)), format).not.toEqual([]);
      expect(planted(c, 'isWritableParts', answering(false)), format).not.toEqual([]);
    }
    const kind = (k: string) => (o: HubCase) =>
      o.format === 'host' && accepted(o) && JSON.stringify(o.accepted).includes(`"${k}"`);
    expect(planted(first(kind('name')), 'isWritable', answering(false))).not.toEqual([]);
    expect(planted(first(kind('ipv4')), 'isWritableIpv4', answering(false))).not.toEqual([]);
    expect(planted(first(kind('ipv6')), 'isWritableIpv6', answering(false))).not.toEqual([]);
  });

  it('fails a value read handed whether the name is internationalized wrongly', () => {
    const c = first((o) => o.format === 'host-name' && accepted(o));
    // The value function follows the text, and whether the name is an IDN is its fourth argument.
    const flipped =
      (original: Member) =>
      (...args: unknown[]) => {
        const [text, fn, ...range] = args as [unknown, (...handed: unknown[]) => unknown];
        const handed = (...given: unknown[]) => fn(...given.map((g, n) => (n === 3 ? !g : g)));
        return original(text, handed, ...range);
      };
    expect(
      planted(
        c,
        'readValue',
        (original) =>
          (...args) =>
            original(...args),
      ),
    ).toEqual([]);
    expect(planted(c, 'readValue', flipped)).not.toEqual([]);
    expect(planted(c, 'tryReadValue', flipped)).not.toEqual([]);
  });

  it('fails a case where the library hands its refusal another text, range or format', () => {
    if (HUB === undefined) return;
    const hub = HUB;
    const handed = (handing: Handing, c: HubCase): boolean =>
      judgeCase({ ...hub, adapter: internetAdapter(PUNYCODE_FUNCTIONS, handing) }, c).some((line) =>
        line.includes('the refusal was handed'),
      );
    const reads: readonly Handing[] = ['range from 0', 'the whole text', 'another format'];
    const all: readonly Handing[] = [...reads, 'another written text'];
    const shapes: readonly [string, (o: HubCase) => boolean, readonly Handing[]][] = [
      [
        'a text refused for a reason',
        (o) => o.input !== undefined && o.refused?.reason !== undefined,
        all,
      ],
      [
        'a text refused for a constraint',
        (o) => o.input !== undefined && o.refused?.constraint !== undefined,
        all,
      ],
      [
        'a value refused for a constraint',
        (o) => o.value !== undefined && o.refused?.constraint !== undefined,
        ['another format', 'another written text'],
      ],
    ];
    const proved: string[] = [];
    for (const [name, fa] of Object.entries(hub.adapter.formats)) {
      if (fa.callerRefusals === false) continue;
      for (const [shape, fits, handings] of shapes) {
        const c = ALL.find((o) => o.format === name && fits(o));
        if (c === undefined) continue;
        expect(judgeCase(hub, c), c.id).toEqual([]);
        for (const handing of handings) {
          // A write of a length is handed no text, so another text cannot reach it.
          if (handing === 'another written text' && LENGTHS.includes(c.refused?.constraint ?? '')) {
            continue;
          }
          expect(handed(handing, c), `${c.id}: ${handing}`).toBe(true);
          proved.push(`${name} ${shape}`);
        }
      }
    }
    expect(new Set(proved).size).toBeGreaterThanOrEqual(26);
  });

  it('fails a write of a value refused for another constraint, or written', () => {
    const c = first(
      (o) => o.format === 'ipv4' && o.value !== undefined && o.refused?.constraint === 'within',
    );
    expect(
      planted(
        c,
        'write',
        refusing(() => new InternetAddressConstraintError('WITHIN')),
      ),
    ).toEqual([]);
    expect(
      planted(
        c,
        'write',
        refusing(() => new InternetAddressConstraintError('EXCLUDING')),
      ),
    ).not.toEqual([]);
    expect(planted(c, 'write', answering('10.0.0.1'))).not.toEqual([]);
    expect(planted(c, 'isWritable', answering(true))).not.toEqual([]);
    const expansion = first(
      (o) => o.format === 'uri-template-expansion' && o.refused?.reason === 'PREFIX_OF_COMPOSITE',
    );
    const expand = (reason: string) => () => new UriTemplateExpansionError(reason as never, 0);
    expect(
      planted(expansion, 'expandUriTemplate', refusing(expand('PREFIX_OF_COMPOSITE'))),
    ).toEqual([]);
    expect(planted(expansion, 'expandUriTemplate', refusing(expand('NOT_UNICODE')))).not.toEqual(
      [],
    );
  });

  it("fails Punycode's quiet write and its reason of another answer", () => {
    const written = first(
      (o) => o.format === 'punycode' && o.value !== undefined && o.written !== undefined,
    );
    const long = first(
      (o) => o.format === 'punycode' && o.value !== undefined && o.refused?.reason === 'TOO_LONG',
    );
    const surrogate = first(
      (o) => o.format === 'punycode' && o.value !== undefined && o.refused?.reason === 'CODE_POINT',
    );
    expect(planted(written, 'encodePunycode', answering(undefined))).not.toEqual([]);
    expect(planted(written, 'encodePunycode', answering('a-'))).not.toEqual([]);
    expect(planted(long, 'encodePunycode', answering('a-'))).not.toEqual([]);
    const reason = (name: string) => answering(Object.freeze({ reason: name }));
    expect(planted(written, 'punycodeWriteRefusal', reason('TOO_LONG'))).not.toEqual([]);
    expect(planted(long, 'punycodeWriteRefusal', reason('TOO_LONG'))).toEqual([]);
    expect(planted(long, 'punycodeWriteRefusal', reason('CODE_POINT'))).not.toEqual([]);
    expect(planted(surrogate, 'punycodeWriteRefusal', reason('TOO_LONG'))).not.toEqual([]);
    expect(planted(long, 'punycodeWriteRefusal', answering(undefined))).not.toEqual([]);
    expect(planted(long, 'punycodeWriteRefusal', answering({ reason: 'TOO_LONG' }))).not.toEqual(
      [],
    );
    // The adapter of another Punycode is the one asked.
    if (HUB === undefined) return;
    const wrong = internetAdapter({ ...PUNYCODE_FUNCTIONS, encodePunycode: () => undefined });
    expect(judgeCase({ ...HUB, adapter: wrong }, written)).not.toEqual([]);
  });
});

/** The limits of the library: a `Record`, so that a limit added is listed. */
const PUNYCODE_LIMITS: Readonly<Record<PunycodeLimit, true>> = { TOO_LONG: true };

describe.skipIf(HUB === undefined)("the README's list of limits", () => {
  it('is the limits of this port, each of Punycode', () => {
    const limits = HUB?.readme.limits ?? [];
    for (const { refusal, reads } of limits) {
      expect(reads, refusal).toEqual(['punycode']);
    }
    expect(limits.map((l) => l.refusal).sort()).toEqual(Object.keys(PUNYCODE_LIMITS).sort());
  });
});

describe("the adapter's plain functions", () => {
  it("are the package's own, and Punycode's write refusal the library's", () => {
    const formats = internetAdapter().formats;
    let held = 0;
    for (const name of ['cidr4', 'cidr6', 'punycode', 'uri-template-expansion']) {
      const made = formats[name]?.make(undefined, false) ?? {};
      for (const [key, member] of Object.entries(made)) {
        const own: unknown =
          key === 'punycodeWriteRefusal' ? punycodeWriteRefusal : Reflect.get(PACKAGE, key);
        expect(member, `${name}.${key}`).toBe(own);
        held += 1;
      }
    }
    // cidr4 and cidr6 of four each, Punycode of five, the expansion of one.
    expect(held).toBe(14);
  });
});

describe.skipIf(HUB === undefined)("the README's defaults and ceilings of max_length", () => {
  it("are each format's, the ceiling made and one past it refused; a width held", () => {
    const formats = internetAdapter().formats;
    const rows = HUB?.readme.lengthDefaults ?? [];
    const listed: string[] = [];
    for (const row of rows) {
      const given = Object.fromEntries(row.with.map((o) => [o, true]));
      for (const name of row.formats) {
        const fa = formats[name];
        if (fa === undefined) throw new Error(`no format ${name}`);
        listed.push(name);
        const options = (o: object): unknown =>
          Reflect.get(fa.make({ ...given, ...o }, false), 'options');
        expect(options({}), name).toMatchObject({ maxLength: row.default });
        if (row.with.length === 0) {
          expect(Reflect.get(fa.standard?.format ?? {}, 'options'), name).toMatchObject({
            maxLength: row.default,
          });
        }
        expect(options({ max_length: row.ceiling }), name).toMatchObject({
          maxLength: row.ceiling,
        });
        let thrown: unknown;
        try {
          fa.make({ ...given, max_length: row.ceiling + 1 }, false);
        } catch (e) {
          thrown = e;
        }
        expect(thrown, `${name} past its ceiling`).toBeDefined();
        expect(fa.refusesOptions(thrown), name).toBe(true);
      }
    }
    // Every format whose options hold a maximum length is of a row.
    const bounded = Object.entries(formats)
      .filter(([, fa]) => {
        const made: unknown = fa.make(undefined, false);
        return 'maxLength' in (Reflect.get(made as object, 'options') ?? {});
      })
      .map(([name]) => name);
    expect(listed.sort()).toEqual(bounded.sort());
    // An EUI format holds its width, the standard format the narrower.
    expect(Reflect.get(formats.eui48?.make(undefined, false) ?? {}, 'options')).toEqual({
      width: 'EUI_48',
    });
    expect(Reflect.get(formats.eui64?.make(undefined, false) ?? {}, 'options')).toEqual({
      width: 'EUI_64',
    });
    expect(PACKAGE.STANDARD_EUI_FORMAT.options).toEqual({ width: 'EUI_48' });
  });
});
