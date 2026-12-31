import { codePointName, quote } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  CidrConstraintError,
  CidrSyntaxError,
  HostPortConstraintError,
  HostPortSyntaxError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  IriConstraintError,
  IriSyntaxError,
  MacAddressSyntaxError,
  MailboxConstraintError,
  MailboxSyntaxError,
  PunycodeLimitError,
  PunycodeSyntaxError,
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
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  UriTemplateSyntaxError,
  expandUriTemplate,
  hostNameFormat,
  hostPortFormat,
  idnaBidiViolation,
  idnaCharacterViolation,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  ipv6AddressFormat,
  ipv6NetworkFormat,
  iriFormat,
  mailboxFormat,
  parseIpv4Network,
  parseIpv6Network,
  parsePunycode,
  punycodeRefusal,
  uriTemplateFormat,
} from '../src/index.js';
import { EUI_64_FORMAT, refusalOf, uriFormat } from './support.js';

/**
 * A refusal holds nothing of the input: no character of it, quoted, named `U+XXXX` or otherwise,
 * no field of the text or of a value read from it, and no host's error as its cause. What it says
 * is its reason, its index and a bound, and a caller that would show the input has it.
 */

/** Letters and digits together, which no word of a message holds three of in a row. */
const SECRET = 'Zq7Wv3KxPm9';
/** Hexadecimal digits that no word of a message holds three of in a row. */
const HEX = 'c0ffee5';

/** Every error of the library, and so every cause a refusal may keep. */
const LIBRARY = [
  CidrConstraintError,
  CidrSyntaxError,
  HostPortConstraintError,
  HostPortSyntaxError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  IriConstraintError,
  IriSyntaxError,
  MacAddressSyntaxError,
  MailboxConstraintError,
  MailboxSyntaxError,
  PunycodeLimitError,
  PunycodeSyntaxError,
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  UriTemplateSyntaxError,
] as const;

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
    throw caught;
  }
  throw new Error('nothing thrown');
}

/** Every string a value says, those of the objects within it too. */
function said(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return [String(value)];
  return Object.values(value).flatMap(said);
}

/** The pieces of three characters of each secret in `text`, and of `text` where it holds none. */
function piecesOf(text: string, secrets: readonly string[]): string[] {
  const held = secrets.filter((secret) => text.includes(secret));
  return (held.length === 0 ? [text] : held).flatMap((secret) =>
    Array.from({ length: Math.max(0, secret.length - 2) }, (_, i) => secret.slice(i, i + 3)),
  );
}

/**
 * Holds everything `strings` say to nothing of `text`: no piece of a secret it holds, or of the
 * text where it holds none, no `U+XXXX` name of a character of it, and no quotation of the
 * character at the refusal's index.
 */
function expectNothingOf(text: string, strings: readonly string[], index?: number): void {
  const pieces = piecesOf(text, [SECRET, HEX]);
  // Each unit's code point, the trailing half of a pair named alone too.
  const names = Array.from({ length: text.length }, (_, i) =>
    codePointName(text.codePointAt(i) ?? 0),
  );
  const refused =
    index === undefined || index >= text.length
      ? []
      : [quote(String.fromCodePoint(text.codePointAt(index) ?? 0))];
  for (const one of strings) {
    for (const piece of pieces) expect(one, JSON.stringify(text)).not.toContain(piece);
    for (const name of names) expect(one, JSON.stringify(text)).not.toContain(name);
    for (const quoted of refused) expect(one, JSON.stringify(text)).not.toContain(quoted);
  }
}

/** Holds a thrown error, its fields and its causes to nothing of `text`, and its causes ours. */
function expectErrorHoldsNothing(error: Error, text: string): void {
  const index = 'index' in error && typeof error.index === 'number' ? error.index : undefined;
  expectNothingOf(text, [error.message, ...said(Object.fromEntries(Object.entries(error)))], index);
  for (let cause: unknown = error.cause; cause !== undefined;) {
    expect(
      LIBRARY.some((type) => cause instanceof type),
      `${JSON.stringify(text)}: a cause of the library's own`,
    ).toBe(true);
    const nested = cause as Error;
    expectNothingOf(text, [nested.message, ...said(Object.fromEntries(Object.entries(nested)))]);
    cause = nested.cause;
  }
}

/** The constraints other than a length whose option is a whole number, which a bound states. */
const FIGURED = ['MIN_PORT', 'MAX_PORT', 'MIN_PREFIX', 'MAX_PREFIX', 'MAX_LEVEL'];

/**
 * The keys a refusal as data has: its reason, its index where it names one, and what else it holds;
 * a constraint, its bound where the option's figure is a whole number, and of a length its count;
 * or a limit, its bound and its index.
 */
function expectedKeys(refusal: object, also: readonly string[]): string[] {
  if ('constraint' in refusal) {
    const constraint = String(refusal.constraint);
    if (constraint === 'MIN_LENGTH' || constraint === 'MAX_LENGTH') {
      return ['bound', 'constraint', 'count'];
    }
    return FIGURED.includes(constraint) ? ['bound', 'constraint'] : ['constraint'];
  }
  if ('limit' in refusal) return ['bound', 'index', 'limit'];
  return [
    'reason',
    ...('index' in refusal ? ['index'] : []),
    ...also.filter((key) => key in refusal),
  ].sort();
}

/** One read of a format: its raising read, its refusal as data, and what else a refusal holds. */
interface Read {
  readonly read: (text: string) => unknown;
  readonly refusal?: (text: string) => object | undefined;
  /** The keys a refusal may hold beside its reason and index. */
  readonly also?: readonly string[];
  /** Every reason and constraint the texts are refused for, each once at least. */
  readonly refusedFor: readonly string[];
  readonly texts: readonly string[];
}

/** The reads of `format`, and its refusal as data. */
function of(format: {
  readonly read: (text: string, from?: number, to?: number) => unknown;
}): Pick<Read, 'read' | 'refusal'> {
  return { read: (text) => format.read(text), refusal: (text) => refusalOf(format, text) };
}

const S = SECRET;
const LONG_NAME = `${`${S}.`.repeat(22)}a`;
const RTL = '\u05E9\u05DC\u05D5\u05DD';

const IPV4_TEXTS = [
  `1.2.3.${S}`,
  S,
  `1.2.3.4${S}`,
  '1.2.3.',
  `1.2.3.04${S}`,
  `1.2.3.256${S}`,
  `1.2.3.4.${S}`,
];
const IPV6_TEXTS = [
  `1::${S}`,
  '1:2:',
  `::1.2.3.04${S}`,
  `::1.2.3.256${S}`,
  `::1.2.3.4.${S}`,
  `1::${HEX}`,
  `1:2:3:4:5:6:7:8:${S}`,
  `1::2::${S}`,
];
const ADDRESS_REASONS = [
  'UNEXPECTED_CHARACTER',
  'UNEXPECTED_END',
  'LEADING_ZERO',
  'OCTET_ABOVE_255',
  'OCTET_COUNT',
];
const NETWORK_TEXTS = [`1.2.3.4${S}`, `1.2.3.4/8/${S}`, `1.2.3.4/${S}`, `${S}/33`, `1.2.${S}/8`];
const NETWORK_REASONS = ['SLASH', 'PREFIX_LENGTH', 'PREFIX_ABOVE_WIDTH', 'ADDRESS'];
const HOST_NAME_TEXTS = [
  '',
  `${S}%41.example`,
  `${S}.example.`,
  `${S}..example`,
  `xn--${S}-.example`,
  `${S}_x.example`,
  `${S}-.example`,
  `ab--${S}.example`,
  `${S}u\u0308.example`,
  `\u0308${S}.example`,
  `${S}\u00DC.example`,
  S.repeat(6),
  `${S}.9${S}`,
  `1${S}.${RTL}`,
  LONG_NAME,
];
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
/** The reasons of IDNA's rules, which a label `refuseIdn` refuses is not judged by. */
const IDNA_REASONS = [
  'NOT_AN_A_LABEL',
  'NOT_NFC',
  'LEADING_COMBINING_MARK',
  'CHARACTER_NOT_PERMITTED',
  'BIDI_RULE',
];
const REFERENCE_TEXTS = [
  `http://${S}^${S}/`,
  `http://${S}/%4${S}`,
  `http://[::1${S}/`,
  `http://[::1]${S}/`,
  `http://[1::${S}]/`,
  `http://[v1.${S}^]/`,
  `http://${S}:8${S}/`,
  `1${S}:${S}`,
  `https://user:${S}@h^/`,
  `https://${S}:${S}@h:x/`,
  `https://u:${S}@[::1/`,
];
const REFERENCE_REASONS = [
  'CHARACTER',
  'PERCENT_ENCODING',
  'UNCLOSED_IP_LITERAL',
  'AFTER_IP_LITERAL',
  'IPV6_ADDRESS',
  'IP_FUTURE',
  'PORT',
  'COLON_IN_FIRST_SEGMENT',
];
const URI_TEXTS = [...REFERENCE_TEXTS, `http://${S}/\u00E9${S}`, `https://${S}:${S}@h/\u00E9`];
const IRI_TEXTS = [...REFERENCE_TEXTS, `http://${S}/\uE000${S}`, `http://${S}/\uFDD0${S}`];
const MAILBOX_TEXTS = [
  S,
  `${S}@a@${S}`,
  `@${S}`,
  `${S}@`,
  `${S}..x@${S}`,
  `${S} x@${S}`,
  `${S.repeat(6)}@x`,
  `${S}@${S}..example`,
  `${S}@${LONG_NAME}`,
];
const MAILBOX_REASONS = [
  'MISSING_AT',
  'SECOND_AT',
  'EMPTY_LOCAL_PART',
  'EMPTY_DOMAIN',
  'EMPTY_ATOM',
  'CHARACTER',
  'LOCAL_PART_TOO_LONG',
  'DOMAIN',
  'DOMAIN_TOO_LONG',
];
const HOST_PORT_TEXTS = [
  `[::1${S}`,
  `[::1]${S}`,
  `${S}:1:2`,
  `${S}_x:80`,
  `${LONG_NAME}:80`,
  `${S}.example:8${S}`,
  `${S}.example:65536`,
];
const HOST_PORT_REASONS = [
  'UNCLOSED_IP_LITERAL',
  'AFTER_IP_LITERAL',
  'UNBRACKETED_IPV6',
  'HOST',
  'HOST_TOO_LONG',
  'PORT',
  'PORT_RANGE',
];
const TEMPLATE_TEXTS = [
  `${S} ${S}`,
  `${S}\uFDD0${S}`,
  `${S}%4${S}`,
  `${S}{${S}`,
  `${S}{=${S}}`,
  `{${S}..x}`,
  `{${S}:0}`,
];
const TEMPLATE_REASONS = [
  'LITERAL',
  'NOT_UCSCHAR',
  'PERCENT_ENCODING',
  'UNCLOSED_EXPRESSION',
  'RESERVED_OPERATOR',
  'VARIABLE_NAME',
  'MODIFIER',
];

const HOST_DATA = ['detail', 'idnaViolation'];

const READS: Readonly<Record<string, Read>> = {
  parseIpv4Address: {
    ...of(STANDARD_IPV4_ADDRESS_FORMAT),
    refusedFor: ADDRESS_REASONS,
    texts: IPV4_TEXTS,
  },
  'ipv4AddressFormat, within and excluding': {
    ...of(
      ipv4AddressFormat({
        within: [parseIpv4Network('10.0.0.0/8')],
        excluding: [parseIpv4Network('10.1.0.0/16')],
      }),
    ),
    refusedFor: [...ADDRESS_REASONS, 'WITHIN', 'EXCLUDING'],
    texts: [...IPV4_TEXTS, '203.0.113.77', '10.1.234.56'],
  },
  parseIpv6Address: {
    ...of(STANDARD_IPV6_ADDRESS_FORMAT),
    refusedFor: [...ADDRESS_REASONS, 'GROUP_TOO_LONG', 'GROUP_COUNT', 'SECOND_COMPRESSION'],
    texts: IPV6_TEXTS,
  },
  'ipv6AddressFormat, within': {
    ...of(ipv6AddressFormat({ within: [parseIpv6Network('2001:db8::/32')] })),
    refusedFor: [
      ...ADDRESS_REASONS,
      'GROUP_TOO_LONG',
      'GROUP_COUNT',
      'SECOND_COMPRESSION',
      'WITHIN',
    ],
    texts: [...IPV6_TEXTS, `2001:db9:${HEX.slice(0, 4)}::1`],
  },
  parseIpv4Network: {
    ...of(STANDARD_IPV4_NETWORK_FORMAT),
    also: ['cause'],
    refusedFor: NETWORK_REASONS,
    texts: NETWORK_TEXTS,
  },
  'ipv4NetworkFormat, every option': {
    ...of(
      ipv4NetworkFormat({
        minPrefix: 16,
        maxPrefix: 24,
        within: [parseIpv4Network('10.0.0.0/8')],
        excluding: [parseIpv4Network('10.1.0.0/16')],
      }),
    ),
    also: ['cause'],
    refusedFor: [
      ...NETWORK_REASONS,
      'ZERO_HOST_BITS',
      'MIN_PREFIX',
      'MAX_PREFIX',
      'WITHIN',
      'EXCLUDING',
    ],
    texts: [
      ...NETWORK_TEXTS,
      '10.234.0.0/8',
      '10.0.0.0/8',
      '10.234.56.78/32',
      '192.168.234.0/24',
      '10.1.234.0/24',
    ],
  },
  parseIpv6Network: {
    ...of(STANDARD_IPV6_NETWORK_FORMAT),
    also: ['cause'],
    refusedFor: NETWORK_REASONS,
    texts: [`1::${S}`, `1::/64/${S}`, `1::/${S}`, `${S}/129`, `1::${S}/64`],
  },
  'ipv6NetworkFormat, the rule of host bits': {
    ...of(ipv6NetworkFormat()),
    also: ['cause'],
    refusedFor: ['ZERO_HOST_BITS'],
    texts: [`2001:db8:${HEX.slice(0, 4)}::/32`],
  },
  parseEui48: {
    ...of(STANDARD_EUI_FORMAT),
    refusedFor: ['DIGIT', 'SEPARATOR', 'LENGTH'],
    texts: [S, `00-1B-${S}`, `00${S}`, `00-1B-63-84-45-E6${S}`],
  },
  parseEui64: {
    ...of(EUI_64_FORMAT),
    refusedFor: ['DIGIT', 'SEPARATOR', 'LENGTH'],
    texts: [S, `00-1B-${S}`, `00${S}`, `00-1B-63-84-45-E6-00-01${S}`],
  },
  parsePunycode: {
    read: parsePunycode,
    refusal: punycodeRefusal,
    refusedFor: ['TOO_LONG', 'NOT_BASIC', 'DIGIT', 'TRUNCATED', 'OVERFLOW', 'CODE_POINT'],
    texts: [
      S.repeat(30),
      `${S}\u00E9-a`,
      `${S}-!`,
      `${S}-bcher-kv`,
      `${S}-99999999999999`,
      `${S}-m4518y`,
    ],
  },
  parseHostName: {
    ...of(STANDARD_HOST_NAME_FORMAT),
    also: HOST_DATA,
    refusedFor: HOST_NAME_REASONS,
    texts: HOST_NAME_TEXTS,
  },
  // A label beyond ASCII, or an A-label, is refused before IDNA's rules would judge it.
  'hostNameFormat, refuseIdn': {
    ...of(hostNameFormat({ refuseIdn: true })),
    also: HOST_DATA,
    refusedFor: [
      ...HOST_NAME_REASONS.filter((reason) => !IDNA_REASONS.includes(reason)),
      'INTERNATIONALIZED_LABEL',
    ],
    texts: [...HOST_NAME_TEXTS, `${S}.b\u00FCcher.example`],
  },
  parseHost: {
    ...of(STANDARD_HOST_FORMAT),
    also: HOST_DATA,
    refusedFor: [...HOST_NAME_REASONS, 'ZONE_IDENTIFIER', 'NOT_IPV6', 'NOT_IPV4'],
    texts: [...HOST_NAME_TEXTS, `fe80::1%${S}`, `[::1]${S}`, '1.2.3.4.5'],
  },
  parseHostPort: {
    ...of(STANDARD_HOST_PORT_FORMAT),
    also: ['cause'],
    refusedFor: HOST_PORT_REASONS,
    texts: HOST_PORT_TEXTS,
  },
  'hostPortFormat, every option': {
    ...of(hostPortFormat({ refuseIdn: true, refuseNoPort: true, minPort: 10, maxPort: 100 })),
    also: ['cause'],
    refusedFor: [...HOST_PORT_REASONS, 'MISSING_PORT', 'MIN_PORT', 'MAX_PORT'],
    texts: [
      ...HOST_PORT_TEXTS,
      `${S}.b\u00FCcher.example:80`,
      `${S}.example`,
      `${S}.example:5`,
      `${S}.example:500`,
    ],
  },
  parseMailbox: {
    ...of(STANDARD_MAILBOX_FORMAT),
    also: ['cause'],
    refusedFor: MAILBOX_REASONS,
    texts: MAILBOX_TEXTS,
  },
  'mailboxFormat, dot-atom domain, internationalized and lengths': {
    ...of(
      mailboxFormat({
        allowDotAtomDomain: true,
        allowInternationalized: true,
        minLength: 20,
        maxLength: 40,
      }),
    ),
    refusedFor: ['MISSING_AT', 'SECOND_AT', 'EMPTY_ATOM', 'CHARACTER', 'MIN_LENGTH', 'MAX_LENGTH'],
    texts: [
      `${S}${S}`,
      `${S}@a@${S}`,
      `${S}..x@${S}`,
      `${S} x@${S}`,
      `${S}\uD800@${S}`,
      S,
      `${S}@${S}.${S}.${S}`,
    ],
  },
  parseUri: {
    ...of(STANDARD_URI_FORMAT),
    also: ['detail'],
    refusedFor: [...REFERENCE_REASONS, 'NON_ASCII'],
    texts: URI_TEXTS,
  },
  'uriFormat, schemes, no fragment and lengths': {
    ...of(uriFormat({ schemes: ['https'], refuseFragment: true, minLength: 12, maxLength: 60 })),
    also: ['detail'],
    refusedFor: [
      ...REFERENCE_REASONS,
      'NON_ASCII',
      'SCHEMES',
      'FRAGMENT',
      'MIN_LENGTH',
      'MAX_LENGTH',
    ],
    texts: [
      ...URI_TEXTS,
      `http://u:${S}@h/`,
      `https://${S}/#${S}`,
      S,
      `https://${S}/${S.repeat(6)}`,
    ],
  },
  parseIri: {
    ...of(STANDARD_IRI_FORMAT),
    also: ['detail'],
    refusedFor: [...REFERENCE_REASONS, 'PRIVATE_USE', 'NOT_UCSCHAR'],
    texts: IRI_TEXTS,
  },
  // A reference with no scheme is refused before any of it is judged, as a first segment is.
  'iriFormat, no relative reference': {
    ...of(iriFormat({ refuseRelative: true })),
    also: ['detail'],
    refusedFor: [
      ...REFERENCE_REASONS.filter((reason) => reason !== 'COLON_IN_FIRST_SEGMENT'),
      'PRIVATE_USE',
      'NOT_UCSCHAR',
      'MISSING_SCHEME',
    ],
    texts: [...IRI_TEXTS, `${S}/${S}`],
  },
  parseUriTemplate: {
    ...of(STANDARD_URI_TEMPLATE_FORMAT),
    refusedFor: TEMPLATE_REASONS,
    texts: TEMPLATE_TEXTS,
  },
  'uriTemplateFormat, level and lengths': {
    ...of(uriTemplateFormat({ maxLevel: 1, minLength: 12, maxLength: 60 })),
    refusedFor: [...TEMPLATE_REASONS, 'MAX_LEVEL', 'MIN_LENGTH', 'MAX_LENGTH'],
    texts: [...TEMPLATE_TEXTS, `${S}{+${S}}`, S, S.repeat(6)],
  },
};

describe('a refusal holds nothing of the input', () => {
  it.each(Object.entries(READS))('of %s', (_name, read) => {
    const refusedFor = new Set<string>();
    for (const text of read.texts) {
      const error = thrown(() => read.read(text));
      expect(
        LIBRARY.some((type) => error instanceof type),
        `${JSON.stringify(text)}: ${error.name}`,
      ).toBe(true);
      expectErrorHoldsNothing(error, text);
      refusedFor.add(
        String(
          'constraint' in error
            ? error.constraint
            : 'limit' in error
              ? error.limit
              : Reflect.get(error, 'reason'),
        ),
      );

      const data = read.refusal?.(text);
      if (read.refusal === undefined) continue;
      expect(data, JSON.stringify(text)).toBeDefined();
      const answered = data ?? {};
      expect(Object.keys(answered).sort(), JSON.stringify(text)).toEqual(
        expectedKeys(answered, read.also ?? []),
      );
      expectNothingOf(text, said(answered));
      if ('cause' in answered && typeof answered.cause === 'object' && answered.cause !== null) {
        expect(Object.keys(answered.cause).sort()).toEqual(expectedKeys(answered.cause, HOST_DATA));
      }
      // The error states the refusal's fields and no other but its name.
      expect(Object.keys(error).sort()).toEqual(
        [...Object.keys(answered).filter((key) => key !== 'cause'), 'name'].sort(),
      );
    }
    expect([...refusedFor].sort()).toEqual([...read.refusedFor].sort());
  });

  it('of an expansion, whose variable is named by its index alone', () => {
    const composite = thrown(() =>
      expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read(`{${S}:3}`), { [S]: [S] }),
    );
    const unicode = thrown(() =>
      expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read(`${S}{${S}}`), { [S]: `${S}\uD800${S}` }),
    );
    for (const [error, reason] of [
      [composite, 'PREFIX_OF_COMPOSITE'],
      [unicode, 'NOT_UNICODE'],
    ] as const) {
      expect(error).toBeInstanceOf(UriTemplateExpansionError);
      expect(error).toMatchObject({ reason });
      expect(Object.keys(error).sort()).toEqual(['index', 'name', 'reason']);
      expectErrorHoldsNothing(error, `${S}\uD800`);
    }
  });

  it('of an IDNA check of a label, which names the character by its index', () => {
    const label = S.toLowerCase();
    for (const violation of [
      idnaCharacterViolation(`${label}\u00DC`),
      idnaCharacterViolation(`${label}\u0378`),
      idnaCharacterViolation(`${label}\u200D`),
      idnaCharacterViolation(S),
      idnaBidiViolation(`${RTL}${label}`),
      idnaBidiViolation(`1${label}`),
      idnaBidiViolation(`${label}-`),
      idnaBidiViolation(`${label}${RTL}`),
    ]) {
      expect(violation).toBeDefined();
      expect(Object.keys(violation ?? {}).sort()).toEqual(['index', 'message', 'rule']);
      expectNothingOf(`${S}\u00DC\u0378\u200D${RTL}`, said(violation));
    }
  });

  it('of a URI or IRI reference holds no userinfo, a password among it', () => {
    for (const text of [
      `https://user:${S}@h^/`,
      `https://${S}:pw@h/^`,
      `https://u:${S}@[::1/`,
      `//u:${S}@h:x`,
      `http://u:${S}@\u00E9^/`,
    ]) {
      for (const parse of [
        STANDARD_URI_FORMAT.read,
        STANDARD_IRI_FORMAT.read,
        uriFormat({ schemes: ['ftp'] }).read,
      ]) {
        expectErrorHoldsNothing(
          thrown(() => parse(text)),
          text,
        );
      }
      for (const refusal of [
        refusalOf(STANDARD_URI_FORMAT, text),
        refusalOf(STANDARD_IRI_FORMAT, text),
      ]) {
        expectNothingOf(text, said(refusal));
      }
    }
    expectErrorHoldsNothing(
      thrown(() => uriFormat({ schemes: ['ftp'] }).read(`https://u:${S}@h/`)),
      S,
    );
  });
});
