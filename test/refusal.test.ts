import { describe, expect, it } from 'vitest';
import {
  CidrConstraintError,
  CidrSyntaxError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  IriConstraintError,
  IriSyntaxError,
  MacAddressSyntaxError,
  MailboxSyntaxError,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_EUI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  hostNameFormat,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  ipv6AddressFormat,
  ipv6NetworkFormat,
  iriFormat,
  mailboxFormat,
  parseIpv4Network,
  parseIpv6Network,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_NETWORK_FORMAT,
} from '../src/index.js';
import { EUI_64_FORMAT, refusalOf, uriFormat } from './support.js';

/**
 * A refusal answered as data is the refusal thrown: every field the error states and no other,
 * an index present exactly where the error has one, and nothing of the text.
 */

// ── what was thrown, as the data a refusal function answers ─────────────────────────────────

/** An error of the library as the data its refusal is, or the error thrown on if it is none. */
function asData(e: unknown): object {
  if (e instanceof InternetAddressSyntaxError || e instanceof MacAddressSyntaxError) {
    return { reason: e.reason, index: e.index };
  }
  if (e instanceof CidrSyntaxError) {
    return {
      reason: e.reason,
      index: e.index,
      ...(e.cause === undefined ? {} : { cause: asData(e.cause) }),
    };
  }
  if (e instanceof HostSyntaxError) {
    return {
      reason: e.reason,
      ...('index' in e ? { index: e.index } : {}),
      detail: e.detail,
      ...('idnaViolation' in e ? { idnaViolation: e.idnaViolation } : {}),
    };
  }
  if (e instanceof IriSyntaxError) {
    return { reason: e.reason, index: e.index, detail: e.detail };
  }
  if (e instanceof MailboxSyntaxError) {
    return {
      reason: e.reason,
      ...('index' in e ? { index: e.index } : {}),
      ...(e.cause === undefined ? {} : { cause: asData(e.cause) }),
    };
  }
  if (e instanceof CidrConstraintError) {
    return { constraint: e.constraint, ...(e.bound === undefined ? {} : { bound: e.bound }) };
  }
  if (e instanceof InternetAddressConstraintError || e instanceof IriConstraintError) {
    return { constraint: e.constraint };
  }
  throw e;
}

/** What a raising read threw, as data, or `undefined` if it read. */
function thrownBy(read: () => unknown): object | undefined {
  try {
    read();
  } catch (e) {
    return asData(e);
  }
  return undefined;
}

/** What is no text, of several kinds. */
const NO_TEXT: readonly unknown[] = [undefined, null, 42, {}, ['a']];

/** Whether `value` and every object within it is frozen. */
function frozenThrough(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return true;
  return Object.isFrozen(value) && Object.values(value).every(frozenThrough);
}

// ── texts, the same on every run ────────────────────────────────────────────────────────────

/** A source of numbers in [0, 1) that gives the same ones for the same seed on every host. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function below(random: () => number, bound: number): number {
  return Math.floor(random() * bound);
}

/**
 * Characters no form here is made of alone: beyond ASCII in one unit and in two, the halves of a
 * pair on their own, a combining mark, a digit of another script, a private-use character and a
 * noncharacter.
 */
const BEYOND: readonly string[] = [
  '\u00e9',
  '\u00dc',
  '\u0301',
  '\u0661',
  '\u0627',
  '\u05d0',
  '\u200d',
  '\ue000',
  '\ufffe',
  '\uff11',
  '\u{1f600}',
  '\u{10000}',
  '\ud83d',
  '\ude00',
];

function pool(ascii: string): readonly string[] {
  return [...Array.from(ascii), ...Array.from(ascii), ...BEYOND];
}

/** A text with each character outside printable ASCII shown as its escape, to name a failure. */
function shown(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    out +=
      unit >= 0x20 && unit < 0x7f ? text.charAt(i) : `\\u${unit.toString(16).padStart(4, '0')}`;
  }
  return out;
}

/**
 * `count` texts near `seeds`: each seed as it stands, then seeds changed in up to three places,
 * a character of `characters` put in, put over another or taken out, the text cut short, or
 * another seed joined on.
 */
function texts(
  seed: number,
  count: number,
  seeds: readonly string[],
  characters: readonly string[],
): string[] {
  const random = seeded(seed);
  const out = [...seeds];
  while (out.length < count) {
    const text = Array.from(seeds[below(random, seeds.length)] ?? '');
    for (let changes = below(random, 4); changes > 0; changes--) {
      const at = below(random, text.length + 1);
      const drawn = characters[below(random, characters.length)] ?? '';
      switch (below(random, 5)) {
        case 0:
          text.splice(at, 0, drawn);
          break;
        case 1:
          text.splice(at, 1, drawn);
          break;
        case 2:
          text.splice(at, 1);
          break;
        case 3:
          text.length = at;
          break;
        default:
          text.push(...Array.from(seeds[below(random, seeds.length)] ?? ''));
      }
    }
    out.push(text.join(''));
  }
  return out;
}

const IPV4_SEEDS = [
  '192.0.2.1',
  '0.0.0.0',
  '255.255.255.255',
  '10.1.2.3',
  '1.2.3',
  '1.2.3.4.5',
  '01.2.3.4',
  '256.1.1.1',
  '1..2.3',
  '1.2.3.',
  '',
];
const IPV6_SEEDS = [
  '::',
  '::1',
  '2001:db8::1',
  '1:2:3:4:5:6:7:8',
  '::ffff:192.0.2.1',
  '1:2:3:4:5:6:1.2.3.4',
  '2001:DB8:0:0:8:800:200C:417A',
  '1::2::3',
  '12345::',
  '1:2:3:4:5:6:7:8:9',
  '1:2:3:4:5:6:7',
  '::01.2.3.4',
  '::256.2.3.4',
  '1:2:3:4:5:1.2.3.4',
  'fe80::1%eth0',
  ':',
];
const IPV4_NETWORK_SEEDS = [
  '10.0.0.0/8',
  '10.1.0.0/8',
  '10.1.2.0/24',
  '192.168.1.0/24',
  '192.0.2.1/32',
  '0.0.0.0/0',
  '1.2.3.4/33',
  '1.2.3.4/032',
  '1.2.3.4/',
  '1.2.3.4',
  '1.2.3.4/8/9',
  '1.2.3/8',
  '1.2.3/99',
];
const IPV6_NETWORK_SEEDS = [
  '2001:db8::/32',
  '2001:db8:1::/48',
  '2001:db8::1/64',
  '2001:db8:0:1::/64',
  '::/0',
  '::1/128',
  '::/129',
  '::/0128',
  '1::2::3/64',
  '2001:db8::',
];
const EUI48_SEEDS = [
  '00-00-5E-00-53-01',
  'aa:bb:cc:dd:ee:ff',
  'AA-BB:CC-DD-EE-FF',
  '00-00-5E-00-53',
  '00-00-5E-00-53-01-02',
  '0000.5e00.5301',
  '',
];
const EUI64_SEEDS = [
  '02-00-5E-10-00-00-00-01',
  '02:00:5e:10:00:00:00:01',
  '02-00-5E-10-00-00-00',
  '02-00-5E-10-00-00-00-01-02',
  ...EUI48_SEEDS,
];
const LONG_LABEL = 'a'.repeat(64);
const LONG_NAME = Array.from({ length: 5 }, () => 'a'.repeat(50)).join('.') + '.example';
const HOST_NAME_SEEDS = [
  'example.com',
  'Example.COM',
  'www.example.com',
  'a-b.example',
  'b\u00fccher.example',
  'xn--bcher-kva.example',
  'B\u00dcCHER.example',
  '\u0645\u062b\u0627\u0644.example',
  '\u06271\u0661.example',
  'abc.\u0645\u062b\u0627\u0644',
  '1abc.\u0645\u062b\u0627\u0644',
  'a..b',
  '.a',
  'a.',
  'a%20b',
  '',
  '-a.example',
  'a-.example',
  'ab--c.example',
  'xn--a.example',
  'xn--bcher-kvaa.example',
  'a_b.example',
  'example.1com',
  '1.2.3.4',
  'e\u0301.example',
  '\u0301a.example',
  'a\u200db.example',
  `${LONG_LABEL}.example`,
  LONG_NAME,
];
const HOST_SEEDS = [
  ...HOST_NAME_SEEDS,
  ...IPV4_SEEDS,
  ...IPV6_SEEDS,
  '[::1]',
  '[2001:db8::1]',
  '[::1',
  '[::1]x',
  '[1::2::3]',
  '[fe80::1%25eth0]',
  '999.1.1.1',
];
const REFERENCE_SEEDS = [
  'http://example.com/a?b#c',
  'https://user:pw@example.com:8080/a/b?q=1#frag',
  'a:b',
  '//host:80/p',
  '/p',
  'p/q',
  '',
  '#',
  '?',
  'mailto:a@b',
  'a b',
  'http://[::1]:80/',
  'http://[v1.a]/',
  'http://[::1',
  'http://[vx]/',
  'http://[1::2::3]/',
  'http://[::1]x/',
  'http://a:8x/',
  'http://192.0.2.1/',
  'a:b%zz',
  '%',
  '%4',
  '%41',
  './a:b',
  'a:b/c:d',
  'a/b:c',
  'a:b:c',
  'http://\u00e9.example/\u00e9',
  'http://a/\ue000',
  'http://a/?\ue000',
  'http://a/\ufffe',
  'http://a/\ud83d',
  'http://a/^',
  'HTTP://A/#',
];
const MAILBOX_SEEDS = [
  'ada@example.com',
  'ada.lovelace@example.com',
  "a!#$%&'*+-/=?^_`{|}~b@example.com",
  '.a@b.c',
  'a..b@c.d',
  'a.@b.c',
  '@b.c',
  'a@',
  'a',
  'a.',
  'a@b@c',
  'a b@c.d',
  'a@b..c',
  'a@-b.c',
  'a@b.c.',
  'a@b',
  'a@b_c',
  'a@1.2.3.4',
  'a@[1.2.3.4]',
  '\u00fc@example.com',
  'a@b\u00fccher.example',
  'a@xn--bcher-kva.example',
  'a@B\u00dcCHER.example',
  '\ud83d@example.com',
  `${'x'.repeat(65)}@example.com`,
  `${'\u00fc'.repeat(33)}@example.com`,
  `a@${LONG_NAME}`,
  `a@${LONG_LABEL}.example`,
];

const ADDRESS_POOL = pool('0123456789abcdefABCDEF.:/%[]- gx');
const NAME_POOL = pool('abcxyzABC0123456789.-_%:[]@ xn--');
const REFERENCE_POOL = pool('abcxyzAZ019:/?#[]@!$&\'()*+,;=-._~% ^<>"\\{}|`v');
const MAILBOX_POOL = pool('abcxyzAZ019.@!#$%&\'*+-/=?^_`{|}~ ()<>[]:;,\\"');

const IPV4_TEXTS = texts(1, 12000, IPV4_SEEDS, ADDRESS_POOL);
const IPV6_TEXTS = texts(2, 12000, IPV6_SEEDS, ADDRESS_POOL);
const IPV4_NETWORK_TEXTS = texts(3, 12000, IPV4_NETWORK_SEEDS, ADDRESS_POOL);
const IPV6_NETWORK_TEXTS = texts(4, 12000, IPV6_NETWORK_SEEDS, ADDRESS_POOL);
const EUI48_TEXTS = texts(5, 8000, EUI48_SEEDS, ADDRESS_POOL);
const EUI64_TEXTS = texts(6, 8000, EUI64_SEEDS, ADDRESS_POOL);
const HOST_NAME_TEXTS = texts(7, 6000, HOST_NAME_SEEDS, NAME_POOL);
const HOST_TEXTS = texts(8, 6000, HOST_SEEDS, NAME_POOL);
const REFERENCE_TEXTS = texts(9, 8000, REFERENCE_SEEDS, REFERENCE_POOL);
const MAILBOX_TEXTS = texts(10, 6000, MAILBOX_SEEDS, MAILBOX_POOL);

// ── the question asked of each form ─────────────────────────────────────────────────────────

/** The ways one format reads a text, its refusal answered as data by `refusalOf`. */
interface Form {
  readonly read: (text: string, from?: number, to?: number) => unknown;
  readonly tryRead: (text: string) => unknown;
  readonly isValid: (text: string) => boolean;
}

/** The reasons, or the constraints, `form` refused `texts` for, each answer held to the read. */
function held(form: Form, given: readonly string[], named = ''): Set<string> {
  const seen = new Set<string>();
  for (const text of given) {
    const name = `${named}${shown(text)}`;
    const answered = refusalOf(form, text);
    expect(answered, name).toStrictEqual(thrownBy(() => form.read(text)));
    expect(answered === undefined, name).toBe(form.isValid(text));
    expect(answered === undefined, name).toBe(form.tryRead(text) !== undefined);
    if (answered !== undefined) {
      expect(frozenThrough(answered), name).toBe(true);
      const record = answered as { readonly reason?: string; readonly constraint?: string };
      seen.add(record.reason ?? record.constraint ?? '');
    }
  }
  return seen;
}

/** Every format that reads a text with no option, by its name. */
const FORMS: Readonly<Record<string, Form>> = {
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_NETWORK_FORMAT,
  STANDARD_EUI_FORMAT,
  EUI_64_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_URI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
};

function form(name: string): Form {
  const found = FORMS[name];
  if (found === undefined) throw new Error(`no form is ${name}`);
  return found;
}

const ADDRESS_REASONS = [
  'UNEXPECTED_CHARACTER',
  'UNEXPECTED_END',
  'LEADING_ZERO',
  'OCTET_ABOVE_255',
  'OCTET_COUNT',
];
const NETWORK_REASONS = ['SLASH', 'PREFIX_LENGTH', 'PREFIX_ABOVE_WIDTH', 'ADDRESS'];
const HOST_NAME_REASONS = [
  'EMPTY',
  'PERCENT_ENCODED',
  'TRAILING_DOT',
  'EMPTY_LABEL',
  'NOT_AN_A_LABEL',
  'LABEL_CHARACTER',
  'LABEL_HYPHEN',
  'RESERVED_HYPHENS',
  'NOT_NFC',
  'LEADING_COMBINING_MARK',
  'CHARACTER_NOT_PERMITTED',
  'LABEL_TOO_LONG',
  'LAST_LABEL_DIGIT',
  'BIDI_RULE',
  'NAME_TOO_LONG',
];

describe('a refusal answered as data, of a text read with no option', () => {
  it('of an IPv4 address answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_IPV4_ADDRESS_FORMAT'), IPV4_TEXTS);
    expect([...seen].sort()).toEqual([...ADDRESS_REASONS].sort());
  });

  it('of an IPv6 address answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_IPV6_ADDRESS_FORMAT'), IPV6_TEXTS);
    expect([...seen].sort()).toEqual(
      [...ADDRESS_REASONS, 'GROUP_TOO_LONG', 'GROUP_COUNT', 'SECOND_COMPRESSION'].sort(),
    );
  });

  it('of an IPv4 network answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_IPV4_NETWORK_FORMAT'), IPV4_NETWORK_TEXTS);
    expect([...seen].sort()).toEqual([...NETWORK_REASONS, 'ZERO_HOST_BITS'].sort());
  });

  it('of an IPv6 network answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_IPV6_NETWORK_FORMAT'), IPV6_NETWORK_TEXTS);
    expect([...seen].sort()).toEqual([...NETWORK_REASONS, 'ZERO_HOST_BITS'].sort());
  });

  it('of an EUI-48 and an EUI-64 answers what read throws', () => {
    const reasons = ['DIGIT', 'LENGTH', 'SEPARATOR'];
    expect([...held(form('STANDARD_EUI_FORMAT'), EUI48_TEXTS)].sort()).toEqual(reasons);
    expect([...held(form('EUI_64_FORMAT'), EUI64_TEXTS)].sort()).toEqual(reasons);
    // A text of one width is refused as the other, by the other's function.
    expect([...held(form('STANDARD_EUI_FORMAT'), EUI64_TEXTS)].sort()).toEqual(reasons);
  });

  it('of a host name answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_HOST_NAME_FORMAT'), HOST_NAME_TEXTS);
    expect([...seen].sort()).toEqual([...HOST_NAME_REASONS].sort());
  });

  it('of a host answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_HOST_FORMAT'), HOST_TEXTS);
    expect([...seen].sort()).toEqual(
      [...HOST_NAME_REASONS, 'ZONE_IDENTIFIER', 'NOT_IPV6', 'NOT_IPV4'].sort(),
    );
  });

  it('of a URI reference answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_URI_FORMAT'), REFERENCE_TEXTS);
    expect([...seen].sort()).toEqual(
      [
        'NON_ASCII',
        'CHARACTER',
        'PERCENT_ENCODING',
        'UNCLOSED_IP_LITERAL',
        'AFTER_IP_LITERAL',
        'IPV6_ADDRESS',
        'IP_FUTURE',
        'PORT',
        'COLON_IN_FIRST_SEGMENT',
      ].sort(),
    );
  });

  it('of an IRI reference answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_IRI_FORMAT'), REFERENCE_TEXTS);
    expect([...seen].sort()).toEqual(
      [
        'CHARACTER',
        'PERCENT_ENCODING',
        'PRIVATE_USE',
        'NOT_UCSCHAR',
        'UNCLOSED_IP_LITERAL',
        'AFTER_IP_LITERAL',
        'IPV6_ADDRESS',
        'IP_FUTURE',
        'PORT',
        'COLON_IN_FIRST_SEGMENT',
      ].sort(),
    );
  });

  it('of a mailbox answers what read throws, and nothing where it reads', () => {
    const seen = held(form('STANDARD_MAILBOX_FORMAT'), MAILBOX_TEXTS);
    expect([...seen].sort()).toEqual(
      [
        'MISSING_AT',
        'SECOND_AT',
        'EMPTY_LOCAL_PART',
        'EMPTY_DOMAIN',
        'EMPTY_ATOM',
        'CHARACTER',
        'LOCAL_PART_TOO_LONG',
        'DOMAIN',
        'DOMAIN_TOO_LONG',
      ].sort(),
    );
  });

  it('answers a text of another form as its own form judges it', () => {
    const others = [...IPV4_SEEDS, ...IPV6_NETWORK_SEEDS, ...MAILBOX_SEEDS, ...REFERENCE_SEEDS];
    for (const [name, asked] of Object.entries(FORMS)) {
      held(asked, others, `${name} `);
    }
  });

  it('throws a TypeError for what is no text, as each parse does', () => {
    for (const [name, asked] of Object.entries(FORMS)) {
      for (const given of NO_TEXT) {
        expect(() => refusalOf(asked, given as string), name).toThrow(TypeError);
        expect(() => asked.read(given as string), name).toThrow(TypeError);
      }
    }
  });
});

describe('what a refusal holds', () => {
  it('has an index only where the reason names a position', () => {
    const tooLong = refusalOf(STANDARD_HOST_NAME_FORMAT, LONG_NAME);
    expect(tooLong?.reason).toBe('NAME_TOO_LONG');
    expect(tooLong !== undefined && 'index' in tooLong).toBe(false);
    expect(refusalOf(STANDARD_HOST_FORMAT, LONG_NAME)).toStrictEqual(tooLong);

    const localPart = refusalOf(STANDARD_MAILBOX_FORMAT, `${'x'.repeat(65)}@example.com`);
    expect(localPart).toStrictEqual({ reason: 'LOCAL_PART_TOO_LONG' });
    expect(localPart !== undefined && 'index' in localPart).toBe(false);

    const domain = refusalOf(STANDARD_MAILBOX_FORMAT, `a@${LONG_NAME}`);
    expect(domain?.reason).toBe('DOMAIN_TOO_LONG');
    expect(domain !== undefined && 'index' in domain).toBe(false);
    expect(domain?.cause).toStrictEqual(tooLong);

    const beside = refusalOf(STANDARD_HOST_PORT_FORMAT, `${LONG_NAME}:80`);
    expect(beside).toStrictEqual({ reason: 'HOST_TOO_LONG', cause: tooLong });
    expect(beside !== undefined && 'index' in beside).toBe(false);

    // The errors have no such property either, of a name, of one beside a port and in a mailbox.
    for (const parse of [
      () => STANDARD_HOST_NAME_FORMAT.read(LONG_NAME),
      () => STANDARD_HOST_FORMAT.read(LONG_NAME),
      () => STANDARD_HOST_PORT_FORMAT.read(`${LONG_NAME}:80`),
      () => STANDARD_MAILBOX_FORMAT.read(`a@${LONG_NAME}`),
    ]) {
      let thrown: unknown;
      try {
        parse();
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(SyntaxError);
      expect('index' in (thrown as SyntaxError)).toBe(false);
    }

    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, 'a..b')).toMatchObject({
      reason: 'EMPTY_LABEL',
      index: 2,
    });
    expect(refusalOf(STANDARD_MAILBOX_FORMAT, 'a..b@c.d')).toStrictEqual({
      reason: 'EMPTY_ATOM',
      index: 2,
    });
  });

  it('holds the IDNA violation, which has an index only where its rule names a character', () => {
    const character = refusalOf(STANDARD_HOST_NAME_FORMAT, 'B\u00dcCHER.example');
    expect(character).toMatchObject({
      reason: 'CHARACTER_NOT_PERMITTED',
      index: 1,
      idnaViolation: { rule: 'DISALLOWED_CHARACTER', index: 1 },
    });
    expect(character?.idnaViolation !== undefined && 'codePoint' in character.idnaViolation).toBe(
      false,
    );

    // RFC 5893 rule 4 is about the label whole: European and Arabic-Indic digits together.
    const mixed = refusalOf(STANDARD_HOST_NAME_FORMAT, '\u06271\u0661.example');
    expect(mixed).toMatchObject({ reason: 'BIDI_RULE', index: 0 });
    const violation = mixed?.idnaViolation;
    expect(violation?.rule).toBe('BIDI_RULE_4');
    expect(violation !== undefined && 'index' in violation).toBe(false);
    expect(Object.isFrozen(violation)).toBe(true);

    const plain = refusalOf(STANDARD_HOST_NAME_FORMAT, 'a_b.example');
    expect(plain !== undefined && 'idnaViolation' in plain).toBe(false);
  });

  it("holds an address's own refusal as a network's cause, as data", () => {
    const refused = refusalOf(STANDARD_IPV4_NETWORK_FORMAT, '1.2.3/8');
    expect(refused).toStrictEqual({
      reason: 'ADDRESS',
      index: 5,
      cause: { reason: 'UNEXPECTED_END', index: 5 },
    });
    expect(refused?.cause).toStrictEqual(refusalOf(STANDARD_IPV4_ADDRESS_FORMAT, '1.2.3'));
    expect(refused?.cause).not.toBeInstanceOf(Error);
    expect(Object.isFrozen(refused?.cause)).toBe(true);

    expect(refusalOf(STANDARD_IPV6_NETWORK_FORMAT, '1::2::3/64')?.cause).toStrictEqual(
      refusalOf(STANDARD_IPV6_ADDRESS_FORMAT, '1::2::3'),
    );
    const slash = refusalOf(STANDARD_IPV4_NETWORK_FORMAT, '1.2.3.4');
    expect(slash).toStrictEqual({ reason: 'SLASH', index: 7 });
    expect(slash !== undefined && 'cause' in slash).toBe(false);
  });

  it("holds a host name's own refusal as a mailbox's cause, as data", () => {
    const refused = refusalOf(STANDARD_MAILBOX_FORMAT, 'ada@b..c');
    const cause = refusalOf(STANDARD_HOST_NAME_FORMAT, 'b..c');
    expect(cause).toStrictEqual({
      reason: 'EMPTY_LABEL',
      index: 2,
      detail: 'has an empty label -- two dots together, or a leading dot',
    });
    // The mailbox's index is counted from its own start, and the cause's from the domain's.
    expect(refused).toStrictEqual({ reason: 'DOMAIN', index: 6, cause });
    expect(refused?.cause).not.toBeInstanceOf(Error);
    expect(Object.isFrozen(refused?.cause)).toBe(true);

    const local = refusalOf(STANDARD_MAILBOX_FORMAT, 'a b@c.d');
    expect(local).toStrictEqual({ reason: 'CHARACTER', index: 1 });
    expect(local !== undefined && 'cause' in local).toBe(false);
  });

  it('holds the detail of a host and of a reference, and not the text', () => {
    expect(refusalOf(STANDARD_HOST_FORMAT, 'fe80::1%eth0')).toStrictEqual({
      reason: 'ZONE_IDENTIFIER',
      index: 7,
      detail: 'carries a zone identifier, which is local to one machine and not part of a host',
    });
    expect(refusalOf(STANDARD_URI_FORMAT, 'http://a/^')).toStrictEqual({
      reason: 'CHARACTER',
      index: 9,
      detail: 'has a character at index 9 that a URI may not hold in the path',
    });
    expect(refusalOf(STANDARD_IRI_FORMAT, 'http://a/^')).toStrictEqual({
      reason: 'CHARACTER',
      index: 9,
      detail: 'has a character at index 9 that an IRI may not hold in the path',
    });
  });

  it('counts an index in UTF-16 units, as the error does', () => {
    // The character before the fault is beyond the Basic Multilingual Plane: two units.
    expect(refusalOf(STANDARD_IRI_FORMAT, 'a/\u{10000}^')).toMatchObject({
      reason: 'CHARACTER',
      index: 4,
    });
    expect(
      refusalOf(mailboxFormat({ allowInternationalized: true }), '\u{1f600} @example.com'),
    ).toStrictEqual({ reason: 'CHARACTER', index: 2 });
  });
});

// ── a parser's refusal ──────────────────────────────────────────────────────────────────────

/** The `i`th of `formats`, which is there. */
function nth<T>(formats: readonly T[], i: number): T {
  const found = formats[i];
  if (found === undefined) throw new Error(`no format is at ${String(i)}`);
  return found;
}

describe("a parser's refusal", () => {
  const v4 = (...networks: string[]) => networks.map(parseIpv4Network);
  const v6 = (...networks: string[]) => networks.map(parseIpv6Network);

  it('of an address answers what parse throws, a syntax refusal or a constraint', () => {
    const parsers4 = [
      ipv4AddressFormat(),
      ipv4AddressFormat({ within: v4('10.0.0.0/8', '192.168.0.0/16') }),
      ipv4AddressFormat({ excluding: v4('10.1.0.0/16', '0.0.0.0/8') }),
      ipv4AddressFormat({ within: v4('10.0.0.0/8'), excluding: v4('10.1.0.0/16') }),
    ];
    const parsers6 = [
      ipv6AddressFormat(),
      ipv6AddressFormat({ within: v6('2001:db8::/32', '::/8') }),
      ipv6AddressFormat({ excluding: v6('::/127', '1::/16') }),
      ipv6AddressFormat({ within: v6('::/1'), excluding: v6('::ffff:0:0/96') }),
    ];
    const seen = new Set<string>();
    parsers4.forEach((parser, i) => {
      for (const one of held(parser, IPV4_TEXTS.slice(0, 3000), `v4 ${String(i)} `)) {
        seen.add(one);
      }
    });
    parsers6.forEach((parser, i) => {
      for (const one of held(parser, IPV6_TEXTS.slice(0, 3000), `v6 ${String(i)} `)) {
        seen.add(one);
      }
    });
    expect(seen.has('WITHIN') && seen.has('EXCLUDING') && seen.has('LEADING_ZERO')).toBe(true);

    const refused = refusalOf(nth(parsers4, 3), '10.1.2.3');
    expect(refused).toStrictEqual({ constraint: 'EXCLUDING' });
    expect(Object.isFrozen(refused)).toBe(true);
    // A constraint refusal holds no address: the constraint alone.
    expect(refusalOf(nth(parsers6, 1), '2001:DB9:0:0:0:0:0:1')).toStrictEqual({
      constraint: 'WITHIN',
    });
    expect(refusalOf(nth(parsers4, 3), '10.01.2.3')).toStrictEqual({
      reason: 'LEADING_ZERO',
      index: 4,
    });
  });

  it('of a network answers what parse throws, its host bits among the constraints', () => {
    const parsers4 = [
      ipv4NetworkFormat(),
      ipv4NetworkFormat({ minPrefix: 16, maxPrefix: 24 }),
      ipv4NetworkFormat({ within: v4('10.0.0.0/8'), excluding: v4('10.1.0.0/16') }),
    ];
    const parsers6 = [
      ipv6NetworkFormat(),
      ipv6NetworkFormat({ minPrefix: 32, maxPrefix: 64 }),
      ipv6NetworkFormat({ within: v6('2001:db8::/32'), excluding: v6('2001:db8:1::/48') }),
    ];
    const seen = new Set<string>();
    parsers4.forEach((parser, i) => {
      const given = IPV4_NETWORK_TEXTS.slice(0, 4000);
      for (const one of held(parser, given, `v4 ${String(i)} `)) seen.add(one);
    });
    parsers6.forEach((parser, i) => {
      const given = IPV6_NETWORK_TEXTS.slice(0, 4000);
      for (const one of held(parser, given, `v6 ${String(i)} `)) seen.add(one);
    });
    for (const constraint of [
      'ZERO_HOST_BITS',
      'MIN_PREFIX',
      'MAX_PREFIX',
      'WITHIN',
      'EXCLUDING',
    ]) {
      expect(seen.has(constraint), constraint).toBe(true);
    }

    expect(refusalOf(nth(parsers4, 0), '10.1.0.0/8')).toStrictEqual({
      constraint: 'ZERO_HOST_BITS',
    });
    expect(refusalOf(nth(parsers4, 0), '1.2.3/8')).toStrictEqual({
      reason: 'ADDRESS',
      index: 5,
      cause: { reason: 'UNEXPECTED_END', index: 5 },
    });
  });

  it('of a host name answers what parse throws, a syntax refusal', () => {
    const ascii = hostNameFormat({ refuseIdn: true });
    held(hostNameFormat(), HOST_NAME_TEXTS.slice(0, 2000), 'any ');
    const seen = held(ascii, HOST_NAME_TEXTS.slice(0, 2000), 'ascii ');
    expect(seen.has('INTERNATIONALIZED_LABEL') && seen.has('EMPTY_LABEL')).toBe(true);

    expect(refusalOf(ascii, 'XN--Bcher-kva.example')).toMatchObject({
      reason: 'INTERNATIONALIZED_LABEL',
      index: 0,
    });
    expect(refusalOf(ascii, 'a..b')).toStrictEqual(refusalOf(STANDARD_HOST_NAME_FORMAT, 'a..b'));
    expect(refusalOf(ascii, 'example.com')).toBeUndefined();
  });

  it('of a reference answers what parse throws, a syntax refusal or a constraint', () => {
    const options = [
      {},
      { refuseRelative: true },
      { schemes: ['http', 'HTTPS'] },
      { refuseFragment: true },
      { schemes: ['a'], refuseRelative: true, refuseFragment: true },
    ];
    const seen = new Set<string>();
    options.forEach((given, i) => {
      const some = REFERENCE_TEXTS.slice(0, 1500);
      for (const one of held(uriFormat(given), some, `uri ${String(i)} `)) {
        seen.add(one);
      }
      for (const one of held(iriFormat(given), some, `iri ${String(i)} `)) {
        seen.add(one);
      }
    });
    for (const constraint of [
      'MISSING_SCHEME',
      'SCHEMES',
      'FRAGMENT',
      'NON_ASCII',
      'PRIVATE_USE',
    ]) {
      expect(seen.has(constraint), constraint).toBe(true);
    }

    const web = uriFormat({ schemes: ['https'], refuseFragment: true });
    expect(refusalOf(web, 'http://example.com/#a')).toMatchObject({
      reason: 'FRAGMENT',
      index: 19,
    });
    expect(refusalOf(web, 'http://example.com/')).toStrictEqual({ constraint: 'SCHEMES' });
    expect(refusalOf(web, 'https://example.com/#a')).toMatchObject({
      reason: 'FRAGMENT',
      index: 20,
    });
    expect(refusalOf(web, 'https://example.com/^')).toStrictEqual(
      refusalOf(STANDARD_URI_FORMAT, 'https://example.com/^'),
    );
  });

  it('of a mailbox answers what parse throws under its options, never a constraint', () => {
    const options = [
      {},
      { allowDotAtomDomain: true },
      { allowInternationalized: true },
      { allowDotAtomDomain: true, allowInternationalized: true },
    ];
    options.forEach((given, i) => {
      const seen = held(mailboxFormat(given), MAILBOX_TEXTS, `${String(i)} `);
      expect(seen.has('CHARACTER') && seen.has('EMPTY_ATOM'), String(i)).toBe(true);
      // Under `allowDotAtomDomain` no domain is judged as a host name, and no length.
      expect(seen.has('DOMAIN'), String(i)).toBe(given.allowDotAtomDomain !== true);
      expect(seen.has('LOCAL_PART_TOO_LONG'), String(i)).toBe(given.allowDotAtomDomain !== true);
    });
    expect(refusalOf(mailboxFormat(), 'ada@b..c')).toStrictEqual(
      refusalOf(STANDARD_MAILBOX_FORMAT, 'ada@b..c'),
    );
    expect(refusalOf(mailboxFormat({ allowDotAtomDomain: true }), 'ada@b..c')).toStrictEqual({
      reason: 'EMPTY_ATOM',
      index: 6,
    });
  });

  it('throws a TypeError for what is no text', () => {
    const parsers: readonly Form[] = [
      ipv4AddressFormat(),
      ipv6AddressFormat(),
      ipv4NetworkFormat(),
      ipv6NetworkFormat(),
      hostNameFormat(),
      uriFormat(),
      iriFormat(),
      mailboxFormat(),
    ];
    for (const parser of parsers) {
      for (const given of NO_TEXT) {
        expect(() => refusalOf(parser, given as string)).toThrow(TypeError);
      }
    }
  });
});
