import { describe, expect, it } from 'vitest';
import { codePointLength } from '@ltr8/unicode-units';
import type { AddressFormat } from '../../src/addressFormat.js';
import type { NetworkFormat } from '../../src/networkFormat.js';
import {
  CidrConstraintError,
  CidrSyntaxError,
  decodePunycode,
  encodePunycode,
  expandUriTemplate,
  HostNameConstraintError,
  hostFormat,
  hostKind,
  hostNameAscii,
  hostNameFormat,
  hostPort,
  HostPortConstraintError,
  hostPortFormat,
  hostPortHost,
  hostPortOptionViolations,
  hostPortPort,
  HostPortSyntaxError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  ipv4AddressFormat,
  ipv4AddressFromBytes,
  ipv4AddressOptionViolations,
  ipv4AddressToBytes,
  ipv4Network,
  ipv4NetworkFormat,
  ipv4NetworkOptionViolations,
  ipv6AddressFormat,
  ipv6AddressFromBytes,
  ipv6AddressOptionViolations,
  ipv6AddressToBytes,
  ipv6Network,
  ipv6NetworkFormat,
  ipv6NetworkOptionViolations,
  IriConstraintError,
  iriComponents,
  iriFormat,
  iriOptionViolations,
  IriSyntaxError,
  isIdnHostName,
  isRelativeIri,
  isValidIpv4Network,
  isValidIpv6Network,
  euiFormat,
  MacAddressSyntaxError,
  MailboxConstraintError,
  mailboxDomain,
  mailboxFormat,
  mailboxLocalPart,
  MailboxSyntaxError,
  networkHostBitsAreZero,
  networkPrefix,
  networkPrefixLength,
  parseIpv4Network,
  parseIpv6Network,
  parsePunycode,
  punycodeRefusal,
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
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  tryParseIpv4Network,
  tryParseIpv6Network,
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  uriTemplateFormat,
  uriTemplateOptionViolations,
  UriTemplateSyntaxError,
  type CidrNetwork,
  type Host,
  type HostFormat,
  type HostName,
  type HostNameFormat,
  type HostPort,
  type HostPortFormat,
  type HostPortFormatOptions,
  type HostPortValue,
  type HostValue,
  type InternetAddress,
  type Ipv4Address,
  type Ipv4AddressFormatOptions,
  type Ipv4Network,
  type Ipv4NetworkFormatOptions,
  type Ipv6Address,
  type Ipv6AddressFormatOptions,
  type Ipv6Network,
  type Ipv6NetworkFormatOptions,
  type Iri,
  type IriFormat,
  type IriFormatOptions,
  type IriValue,
  type EuiFormat,
  type Mailbox,
  type MailboxFormat,
  type MailboxFormatOptions,
  type MailboxValue,
  type PunycodeRefusal,
  type UriTemplate,
  type UriTemplateFormat,
  type UriTemplateValue,
  type UriTemplateValueFunction,
} from '../../src/index.js';
import {
  base16,
  type CaseRefusal,
  codePointIndex,
  type Counts,
  type Declarations,
  describeHubSuite,
  describeThrown,
  type Fault,
  type Format,
  hubCases,
  type HubCase,
  type Json,
  jsonDiffers,
  judgeRead,
  judgeWrite,
  type ListedLimit,
  namesConstraint,
  octetsOf,
  outcomeOf,
  type OwnCapabilities,
  refusalText,
  suiteLimits,
  type SyntaxRefusal,
} from './suite.js';

/**
 * ltr8-internet's stated cases, each asked of every entry point `src/` gives its format: of the
 * format made with the case's options, and of the standard format beside it where the case sets
 * none, the read of the text to the value, `readString` and `readValue`, each with its quiet form
 * and the check; the same of a range of a larger text; `writeString` and `isWritableString` of the
 * text; the parts the value function is handed; the write of the value read and of its parts; the
 * write and the check of a value the options refuse; a format whose refusals are a caller's of a
 * plain class, handed the text, the range and the format; and the judges of the options beside
 * each factory. The plain network reads, which admit host bits, are asked of `cidr4` and `cidr6`,
 * and the network format beside them. This port declares that it lacks one capability, `octets`
 * ({@link LACKS}). It lacks no other: a network of the other family is written in an option by a
 * type assertion, and the factory refuses it.
 */

// ── the formats, as the hub's README lists them ─────────────────────────────────────────────

/** `reasons`, each naming a position but for those in `unplaced`. */
function reasons(
  names: readonly string[],
  unplaced: readonly string[] = [],
): Readonly<Record<string, boolean>> {
  return Object.fromEntries(names.map((name) => [name, !unplaced.includes(name)]));
}

const IPV4_REASONS = [
  'UNEXPECTED_CHARACTER',
  'UNEXPECTED_END',
  'LEADING_ZERO',
  'OCTET_ABOVE_255',
  'OCTET_COUNT',
];
const IPV6_REASONS = [...IPV4_REASONS, 'GROUP_TOO_LONG', 'GROUP_COUNT', 'SECOND_COMPRESSION'];
const CIDR_REASONS = reasons(['SLASH', 'PREFIX_LENGTH', 'PREFIX_ABOVE_WIDTH', 'ADDRESS']);
const EUI_REASONS = reasons(['DIGIT', 'SEPARATOR', 'LENGTH']);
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
const REFERENCE_REASONS = reasons([
  'NON_ASCII',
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
]);

const HOST_PORT_OPTIONS = ['allow_idn', 'allow_no_port', 'min_port', 'max_port'];

const ADDRESS_OPTIONS = ['within', 'excluding'];
const NETWORK_OPTIONS = ['min_prefix', 'max_prefix', 'within', 'excluding'];
const LENGTHS = ['min_length', 'max_length'];
const REFERENCE_OPTIONS = [...LENGTHS, 'allow_relative', 'schemes', 'allow_fragment'];

const ADDRESS = (names: readonly string[]): Format => ({
  options: ADDRESS_OPTIONS,
  reasons: reasons(names),
  constraints: ADDRESS_OPTIONS,
  writes: true,
});
const CIDR: Format = { options: [], reasons: CIDR_REASONS, constraints: [], writes: true };
/** The network parser's constraints: its options, and the rule it holds every network to. */
const CIDR_NETWORK: Format = {
  options: NETWORK_OPTIONS,
  reasons: CIDR_REASONS,
  constraints: ['zero_host_bits', ...NETWORK_OPTIONS],
  writes: true,
};
const EUI: Format = { options: [], reasons: EUI_REASONS, constraints: [], writes: true };
const REFERENCE: Format = {
  options: REFERENCE_OPTIONS,
  reasons: REFERENCE_REASONS,
  constraints: REFERENCE_OPTIONS,
  textConstraints: LENGTHS,
  writes: false,
};

const FORMATS: Readonly<Record<string, Format>> = {
  ipv4: ADDRESS(IPV4_REASONS),
  ipv6: ADDRESS(IPV6_REASONS),
  cidr4: CIDR,
  cidr6: CIDR,
  'cidr4-network': CIDR_NETWORK,
  'cidr6-network': CIDR_NETWORK,
  eui48: EUI,
  eui64: EUI,
  'host-name': {
    options: ['allow_idn'],
    reasons: reasons(HOST_NAME_REASONS, ['NAME_TOO_LONG']),
    constraints: ['allow_idn'],
    writes: true,
  },
  host: {
    options: [],
    reasons: reasons(
      [...HOST_NAME_REASONS, 'ZONE_IDENTIFIER', 'NOT_IPV6', 'NOT_IPV4'],
      ['NAME_TOO_LONG'],
    ),
    constraints: [],
    writes: true,
  },
  mailbox: {
    options: [...LENGTHS, 'allow_dot_atom_domain', 'allow_internationalized'],
    reasons: reasons(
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
      ],
      ['LOCAL_PART_TOO_LONG', 'DOMAIN_TOO_LONG'],
    ),
    constraints: LENGTHS,
    textConstraints: LENGTHS,
    writes: false,
  },
  'uri-reference': REFERENCE,
  'iri-reference': REFERENCE,
  punycode: {
    options: [],
    // `TOO_LONG` is a case's reason, and the README lists it as a limit, which this port refuses
    // by its limit kind (`limitAs`).
    reasons: reasons(['TOO_LONG', 'NOT_BASIC', 'DIGIT', 'TRUNCATED', 'OVERFLOW', 'CODE_POINT']),
    constraints: [],
    writes: true,
    writerReasons: ['TOO_LONG'],
  },
  'uri-template': {
    options: [...LENGTHS, 'max_level'],
    reasons: reasons([
      'LITERAL',
      'NOT_UCSCHAR',
      'PERCENT_ENCODING',
      'UNCLOSED_EXPRESSION',
      'RESERVED_OPERATOR',
      'VARIABLE_NAME',
      'MODIFIER',
    ]),
    constraints: [...LENGTHS, 'max_level'],
    textConstraints: LENGTHS,
    writes: false,
  },
  'uri-template-expansion': {
    options: [],
    reasons: {},
    constraints: [],
    writes: true,
    writerReasons: ['PREFIX_OF_COMPOSITE', 'NOT_UNICODE'],
  },
  'host-port': {
    options: HOST_PORT_OPTIONS,
    reasons: reasons(
      [
        'UNCLOSED_IP_LITERAL',
        'AFTER_IP_LITERAL',
        'UNBRACKETED_IPV6',
        'HOST',
        'HOST_TOO_LONG',
        'PORT',
        'PORT_RANGE',
      ],
      ['HOST_TOO_LONG'],
    ),
    constraints: HOST_PORT_OPTIONS,
    writes: true,
  },
};

/**
 * The constraint a case states that the library's `named` names, in the library's casing, or
 * `undefined` where it names none the format lists.
 */
function stated(format: string, named: string): string | undefined {
  return FORMATS[format]?.constraints.find((constraint) => namesConstraint(named, constraint));
}

/**
 * The hub's own capability, as its README states what marks it: a `within` or `excluding` that
 * names a network of the other family than the format's. This port asks every such case.
 */
const OWN: OwnCapabilities = {
  other_family_network: (c) => {
    const ipv4 = c.format === 'ipv4' || c.format === 'cidr4-network';
    const ipv6 = c.format === 'ipv6' || c.format === 'cidr6-network';
    if (!ipv4 && !ipv6) return false;
    return ['within', 'excluding'].some((name) => {
      const listed = c.options?.[name];
      return (
        Array.isArray(listed) &&
        listed.some((text) => typeof text === 'string' && text.includes(':') === ipv4)
      );
    });
  },
};

// ── reading a case's options ────────────────────────────────────────────────────────────────

function option<T extends 'boolean' | 'number'>(
  c: HubCase,
  name: string,
  type: T,
): (T extends 'boolean' ? boolean : number) | undefined {
  const value = c.options?.[name];
  if (value !== undefined && typeof value !== type) {
    throw new TypeError(`the option ${name} is no ${type}`);
  }
  return value as (T extends 'boolean' ? boolean : number) | undefined;
}

function strings(c: HubCase, name: string): readonly string[] | undefined {
  const value = c.options?.[name];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.every((member) => typeof member === 'string')) {
    throw new TypeError(`the option ${name} is no array of strings`);
  }
  return value;
}

/**
 * The networks an option lists: one holding a `:` is IPv6's, as the README says, and any other
 * IPv4's. A network of the other family is given to the factory as it stands, which refuses it.
 */
function networks(c: HubCase, name: string): readonly CidrNetwork[] | undefined {
  return strings(c, name)?.map((text) =>
    text.includes(':') ? parseIpv6Network(text) : parseIpv4Network(text),
  );
}

/** The lists of an address parser's options, of whichever family the case writes them in. */
interface Listed {
  readonly within?: readonly CidrNetwork[];
  readonly excluding?: readonly CidrNetwork[];
}

/** A network parser's options, its lists of whichever family the case writes them in. */
interface NetworkOptions extends Listed {
  readonly minPrefix?: number;
  readonly maxPrefix?: number;
}

function listed(c: HubCase): Listed {
  const within = networks(c, 'within');
  const excluding = networks(c, 'excluding');
  return {
    ...(within === undefined ? {} : { within }),
    ...(excluding === undefined ? {} : { excluding }),
  };
}

function networkOptions(c: HubCase): NetworkOptions {
  const minPrefix = option(c, 'min_prefix', 'number');
  const maxPrefix = option(c, 'max_prefix', 'number');
  return {
    ...(minPrefix === undefined ? {} : { minPrefix }),
    ...(maxPrefix === undefined ? {} : { maxPrefix }),
    ...listed(c),
  };
}

/** The lengths of a text a case gives a parser. */
function lengths(c: HubCase): { readonly minLength?: number; readonly maxLength?: number } {
  const minLength = option(c, 'min_length', 'number');
  const maxLength = option(c, 'max_length', 'number');
  return {
    ...(minLength === undefined ? {} : { minLength }),
    ...(maxLength === undefined ? {} : { maxLength }),
  };
}

function referenceOptions(c: HubCase): IriFormatOptions {
  const schemes = strings(c, 'schemes');
  const allowRelative = option(c, 'allow_relative', 'boolean');
  const allowFragment = option(c, 'allow_fragment', 'boolean');
  return {
    ...lengths(c),
    ...(schemes === undefined ? {} : { schemes }),
    ...(allowRelative === undefined ? {} : { allowRelative }),
    ...(allowFragment === undefined ? {} : { allowFragment }),
  };
}

// ── the limits, as the hub's README lists them ──────────────────────────────────────────────

/**
 * The README's list of limits, read by the shared reader, or `undefined` where the hub is not
 * found, whose cases are then not judged. A fault of the README leaves the list empty here, and
 * fails the test of the list below.
 */
const README_LIMITS = ((): readonly ListedLimit[] | Fault | undefined => {
  const where = hubCases('ltr8-internet');
  return 'missing' in where ? undefined : suiteLimits(where.directory);
})();
const LIMITS: readonly ListedLimit[] = Array.isArray(README_LIMITS) ? README_LIMITS : [];

/**
 * The figure of each limit of this port, by the refusal a case states it with. The README states
 * it in words, `256 code points`, which its shared reader does not read, so it is restated here and
 * the limit kind is held to it.
 */
const BOUNDS: Readonly<Record<string, number>> = { TOO_LONG: 256 };

/** Whether the README lists a refusal for `name` of a case of `format` as a limit. */
function isListedLimit(format: string, name: string): boolean {
  return LIMITS.some((limit) => limit.refusal === name && limit.reads.includes(format));
}

/**
 * A limit refusal of the library as a case states one: its limit as the reason, where the README
 * lists it for the format and its bound is this port's figure, and otherwise a reason no case
 * states.
 */
function limitAs(
  c: HubCase,
  text: string,
  limit: string,
  bound: number,
  index: number,
): SyntaxRefusal {
  return {
    reason:
      isListedLimit(c.format, limit) && BOUNDS[limit] === bound
        ? limit
        : `the limit ${limit} of bound ${String(bound)}, which the README does not list so`,
    index: codePointIndex(text, placed(index, text)),
  };
}

/** `index`, held to name a place in `text`: one outside it is never read as naming none. */
function placed(index: number, text: string): number {
  if (!Number.isInteger(index) || index < 0 || index > text.length) {
    throw new RangeError(`the index ${String(index)} is outside the text`);
  }
  return index;
}

describe.runIf(README_LIMITS !== undefined)("ltr8-internet's limits", () => {
  it("are this port's limit kinds, as the README lists them", () => {
    expect(README_LIMITS).toEqual([{ refusal: 'TOO_LONG', reads: ['punycode'] }]);
    expect(Object.keys(BOUNDS)).toEqual(LIMITS.map((limit) => limit.refusal));
    const thrown = outcomeOf(() => parsePunycode('a'.repeat(257)));
    expect('thrown' in thrown && thrown.thrown).toBeInstanceOf(PunycodeLimitError);
    expect(punycodeRefusal('a'.repeat(257))).toEqual({ limit: 'TOO_LONG', bound: 256, index: 0 });
  });
});

// ── a refusal, as a case states one ─────────────────────────────────────────────────────────

/** What a writer that answers `undefined` for a value it refuses throws, for the reader. */
class WriterRefused extends Error {}

/** What stands before a range a read is given: a character beyond U+FFFF, then a range's own. */
const BEFORE = '\u{1F600}z';
/** What stands after it, which a read past its end would take. */
const AFTER = 'z';

/** The library's syntax errors, of every format. */
const SYNTAX_ERRORS = [
  InternetAddressSyntaxError,
  CidrSyntaxError,
  MacAddressSyntaxError,
  HostSyntaxError,
  MailboxSyntaxError,
  IriSyntaxError,
  PunycodeSyntaxError,
  HostPortSyntaxError,
  UriTemplateSyntaxError,
] as const;

/** The library's constraint errors, of every format. */
const CONSTRAINT_ERRORS = [
  InternetAddressConstraintError,
  CidrConstraintError,
  HostNameConstraintError,
  IriConstraintError,
  MailboxConstraintError,
  HostPortConstraintError,
  UriTemplateConstraintError,
] as const;

/**
 * What a caller's refusal of a plain class answers: the method called and all it was handed. A
 * read throws it as it would throw the library's error.
 */
class Recorded {
  constructor(
    readonly method: string,
    readonly handed: readonly unknown[],
  ) {}
}

/** A caller's read refusal, of a plain class: each method on its prototype records its call. */
class ReadRecorder {
  syntax(...handed: unknown[]): Recorded {
    return new Recorded('syntax', handed);
  }
  constraint(...handed: unknown[]): Recorded {
    return new Recorded('constraint', handed);
  }
  length(...handed: unknown[]): Recorded {
    return new Recorded('length', handed);
  }
  bound(...handed: unknown[]): Recorded {
    return new Recorded('bound', handed);
  }
  hostBits(...handed: unknown[]): Recorded {
    return new Recorded('hostBits', handed);
  }
}

/** A caller's write refusal, of a plain class, as {@link ReadRecorder}. */
class WriteRecorder extends ReadRecorder {
  unwritable(...handed: unknown[]): Recorded {
    return new Recorded('unwritable', handed);
  }
}

/**
 * The refusal options of a format that records every refusal. They are typed as none, since a
 * recorder's methods answer what it records and not the library's error.
 */
function recording(): { readonly readRefusal: never; readonly writeRefusal: never } {
  return { readRefusal: new ReadRecorder() as never, writeRefusal: new WriteRecorder() as never };
}

/** An index of `larger` that a refusal names, restated as the case's: in code points from `from`. */
function restated(larger: string, from: number, index: number): number {
  return codePointIndex(larger, placed(index, larger)) - codePointIndex(larger, from);
}

/**
 * The refusal in what a read of `[from, to)` of `larger` threw, as `c` states one: the library's
 * syntax or limit error, or the syntax a caller's read refusal was handed. A caller's refusal that
 * was handed another text, range or format than the read's is no refusal the case states.
 */
function syntaxAt(
  c: HubCase,
  larger: string,
  from: number,
  to: number,
  format?: unknown,
): (thrown: unknown) => SyntaxRefusal | undefined {
  return (thrown) => {
    if (thrown instanceof PunycodeLimitError) {
      return limitAs(c, larger, thrown.limit, thrown.bound, thrown.index);
    }
    if (SYNTAX_ERRORS.some((type) => thrown instanceof type)) {
      const { reason, index } = thrown as { reason: string; index?: number };
      return reasonAs(c, reason, index === undefined ? undefined : restated(larger, from, index));
    }
    if (thrown instanceof Recorded && thrown.method === 'syntax') {
      const [text, start, end, handed, reason, index] = thrown.handed;
      if (text !== larger || start !== from || end !== to || handed !== format) {
        return { reason: 'a syntax refusal handed another text, range or format', index: 0 };
      }
      return reasonAs(
        c,
        String(reason),
        index === undefined ? undefined : restated(larger, from, index as number),
      );
    }
    return undefined;
  };
}

/** A syntax refusal's reason as a case states it, but where the README lists it as a limit. */
function reasonAs(c: HubCase, reason: string, index: number | undefined): SyntaxRefusal {
  return {
    reason: isListedLimit(c.format, reason)
      ? `${reason} as syntax, which the README lists as a limit`
      : reason,
    index,
  };
}

/** The constraint a recorded read refusal names, by the method called and what it was handed. */
function recordedConstraint(recorded: Recorded, at: number): string | undefined {
  switch (recorded.method) {
    case 'hostBits':
      return 'ZERO_HOST_BITS';
    case 'constraint':
    case 'length':
    case 'bound':
      return String(recorded.handed[at]);
    default:
      return undefined;
  }
}

/**
 * The constraint the refusal in what a read of `[from, to)` of `larger` threw names, as `c`
 * states it: the library's error, or a caller's read refusal handed the read's text, range and
 * format.
 */
function constraintAt(
  c: HubCase,
  larger: string,
  from: number,
  to: number,
  format?: unknown,
): (thrown: unknown) => string | undefined {
  return (thrown) => {
    if (CONSTRAINT_ERRORS.some((type) => thrown instanceof type)) {
      const { constraint } = thrown as { constraint: string };
      return stated(c.format, constraint) ?? `unlisted ${constraint}`;
    }
    if (thrown instanceof Recorded) {
      const [text, start, end, handed] = thrown.handed;
      const named = recordedConstraint(thrown, 4);
      if (named === undefined) return undefined;
      if (text !== larger || start !== from || end !== to || handed !== format) {
        return 'a constraint refusal handed another text, range or format';
      }
      if (thrown.method === 'length') {
        // A length is handed the range's count in code points and the bound the format holds.
        const [count, bound] = thrown.handed.slice(5);
        const options = (format as { options: { minLength: number; maxLength: number } }).options;
        const held = named === 'MIN_LENGTH' ? options.minLength : options.maxLength;
        const counted = codePointLength(larger.slice(from, to));
        if (count !== counted || bound !== held) {
          return `a length refusal handed the count ${String(count)} and the bound ${String(bound)}, expected ${String(counted)} and ${String(held)}`;
        }
      }
      return stated(c.format, named) ?? `unlisted ${named}`;
    }
    return undefined;
  };
}

/**
 * The refusal in what a write of `text` threw, as `c` states one: the library's error, or what a
 * caller's write refusal was handed, `(text, format, reason, index)` or `(text, format,
 * constraint, ...)`, the text the write was given.
 */
function writeSyntaxOf(
  c: HubCase,
  text: string,
  format?: unknown,
): (thrown: unknown) => SyntaxRefusal | undefined {
  return (thrown) => {
    if (thrown instanceof Recorded && thrown.method === 'syntax') {
      const [given, handed, reason, index] = thrown.handed;
      if (given !== text || handed !== format) {
        return { reason: 'a syntax refusal of a write handed another text or format', index: 0 };
      }
      return reasonAs(
        c,
        String(reason),
        index === undefined ? undefined : restated(text, 0, index as number),
      );
    }
    return syntaxAt(c, text, 0, text.length)(thrown);
  };
}

/** The constraint a write of `text` was refused for, as {@link writeSyntaxOf}. */
function writeConstraintOf(
  c: HubCase,
  text: string,
  format?: unknown,
): (thrown: unknown) => string | undefined {
  return (thrown) => {
    if (thrown instanceof Recorded) {
      // A write's `length` is handed the format first; the others the text, then the format.
      const lengthOf = thrown.method === 'length';
      const named = recordedConstraint(thrown, lengthOf ? 1 : 2);
      if (named === undefined) return undefined;
      const handed = lengthOf ? thrown.handed[0] : thrown.handed[1];
      if ((!lengthOf && thrown.handed[0] !== text) || handed !== format) {
        return 'a constraint refusal of a write handed another text or format';
      }
      return stated(c.format, named) ?? `unlisted ${named}`;
    }
    return constraintAt(c, text, 0, text.length)(thrown);
  };
}

// ── the questions asked of a format ─────────────────────────────────────────────────────────

/** What every format reads and writes, of a value of type `V`. */
interface Reading<V> {
  readonly read: (text: string, from?: number, to?: number) => V;
  readonly tryRead: (text: string, from?: number, to?: number) => V | undefined;
  readonly readString: (text: string, from?: number, to?: number) => string;
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  readonly write: (value: V) => string;
  readonly writeString: (text: string) => string;
  readonly isWritable: (value: V) => boolean;
  readonly isWritableString: (text: string) => boolean;
}

/** How the questions of one format are asked: what its value functions are, and its values. */
interface Spec<V, F extends Reading<V>> {
  /** `readValue` of `[from, to)`, its value function making the value again of what it is handed. */
  readonly readValue: (format: F, text: string, from: number, to: number) => V;
  /** `tryReadValue`, as {@link readValue}. */
  readonly tryReadValue: (format: F, text: string, from: number, to: number) => V | undefined;
  /**
   * What `readValue` of `[from, to)` hands its value function, as the case states the value read,
   * or a text that says what differs where it was handed a range other than the read's.
   */
  readonly handed: (format: F, text: string, from: number, to: number) => Json;
  /** What differs between the value read and the case's `accepted`, or `undefined`. */
  readonly differs: (value: V, accepted: Json) => string | undefined;
  /** What each write of the value's parts writes of `value`, by the name a difference states. */
  readonly partsWritten?: (format: F, value: V) => Readonly<Record<string, () => string>>;
  /** The format of the case's options and a caller's refusals that record each call. */
  readonly recorded?: F;
  /**
   * The value of the text read without the options that name a constraint on a value, where the
   * case is refused for one: a refusal holds nothing of the input, and so no value read from it.
   */
  readonly reread?: () => V;
  /** The value of the text read without the options on its length, where it is refused for one. */
  readonly unbounded?: () => V;
}

/**
 * Holds a format, and the standard format beside it where the case sets no option, to a case that
 * states a text: each read of the text and of a range of a larger one, the value function's
 * parts, the write of the value read and of its parts, and the write and the check of the value
 * where the case's options refuse it.
 */
function judgeFormat<V, F extends Reading<V>>(
  c: HubCase,
  text: string,
  standard: readonly [string, F] | undefined,
  format: F,
  spec: Spec<V, F>,
): string[] {
  const out: string[] = [];
  const formats: (readonly [string, F])[] =
    c.options === undefined && standard !== undefined
      ? [standard, ['format', format]]
      : [['format', format]];
  const larger = `${BEFORE}${text}${AFTER}`;
  const from = BEFORE.length;
  const to = from + text.length;
  const { written: _written, ...unwritten } = c;
  for (const [name, each] of formats) {
    out.push(
      ...judgeRead<V>(c, {
        raising: {
          [`${name}.read`]: () => each.read(text),
          [`${name}.readValue`]: () => spec.readValue(each, text, 0, text.length),
          [`${name}.readString`]: () => each.read(each.readString(text)),
        },
        optional: {
          [`${name}.tryRead`]: () => each.tryRead(text),
          [`${name}.tryReadValue`]: () => spec.tryReadValue(each, text, 0, text.length),
          [`${name}.tryReadString`]: () => {
            const read = each.tryReadString(text);
            return read === undefined ? undefined : each.read(read);
          },
        },
        boolean: {
          [`${name}.isValid`]: () => each.isValid(text),
          [`${name}.isWritableString`]: () => each.isWritableString(text),
        },
        syntax: syntaxAt(c, text, 0, text.length),
        constraint: constraintAt(c, text, 0, text.length),
        differs: spec.differs,
        write: (value) => each.write(value),
      }),
      // A write of a text is refused as the read refuses it, with the same reason and index.
      ...judgeRead<V>(unwritten, {
        raising: { [`${name}.writeString`]: () => each.read(each.writeString(text)) },
        syntax: syntaxAt(c, text, 0, text.length),
        constraint: constraintAt(c, text, 0, text.length),
        differs: spec.differs,
      }),
      // The same of a range of a larger text: an index counts from the larger text's start.
      ...judgeRead<V>(unwritten, {
        raising: {
          [`${name}.read of a range`]: () => each.read(larger, from, to),
          [`${name}.readValue of a range`]: () => spec.readValue(each, larger, from, to),
          [`${name}.readString of a range`]: () => each.read(each.readString(larger, from, to)),
        },
        optional: {
          [`${name}.tryRead of a range`]: () => each.tryRead(larger, from, to),
          [`${name}.tryReadValue of a range`]: () => spec.tryReadValue(each, larger, from, to),
          [`${name}.tryReadString of a range`]: () => {
            const read = each.tryReadString(larger, from, to);
            return read === undefined ? undefined : each.read(read);
          },
        },
        boolean: { [`${name}.isValid of a range`]: () => each.isValid(larger, from, to) },
        syntax: syntaxAt(c, larger, from, to),
        constraint: constraintAt(c, larger, from, to),
        differs: spec.differs,
      }),
    );
  }

  // A caller's refusals, of a plain class, are handed the read's text, its range and the format,
  // and what each is handed is the refusal the case states.
  const recorded = spec.recorded;
  if (recorded !== undefined) {
    out.push(
      ...judgeRead<V>(unwritten, {
        raising: { 'recording.read': () => recorded.read(text) },
        syntax: syntaxAt(c, text, 0, text.length, recorded),
        constraint: constraintAt(c, text, 0, text.length, recorded),
        differs: spec.differs,
      }),
      ...judgeRead<V>(unwritten, {
        raising: { 'recording.read of a range': () => recorded.read(larger, from, to) },
        syntax: syntaxAt(c, larger, from, to, recorded),
        constraint: constraintAt(c, larger, from, to, recorded),
        differs: spec.differs,
      }),
      ...judgeRead<V>(unwritten, {
        raising: { 'recording.writeString': () => recorded.read(recorded.writeString(text)) },
        syntax: writeSyntaxOf(c, text, recorded),
        constraint: writeConstraintOf(c, text, recorded),
        differs: spec.differs,
      }),
    );
  }

  if (c.accepted !== undefined) {
    // The value function is handed the parts of the value the case states, of the text and of a
    // range of a larger one.
    for (const [where, given, start, end] of [
      ['', text, 0, text.length],
      [' of a range', larger, from, to],
    ] as const) {
      const handed = outcomeOf(() => spec.handed(format, given, start, end));
      if ('thrown' in handed) {
        out.push(`readValue${where} threw ${describeThrown(handed.thrown)}`);
        continue;
      }
      const differs = jsonDiffers(handed.value, c.accepted);
      if (differs !== undefined) out.push(`readValue${where} handed ${differs}`);
    }
    // What a format writes, its read gives back as the same value, by every write of it.
    const value = format.read(text);
    if (!format.isWritable(value)) out.push('isWritable answered false of the value read');
    const writes: Readonly<Record<string, () => string>> = {
      write: () => format.write(value),
      ...spec.partsWritten?.(format, value),
    };
    for (const [name, write] of Object.entries(writes)) {
      const written = outcomeOf(write);
      if ('thrown' in written) {
        out.push(`${name} threw ${describeThrown(written.thrown)} of the value read`);
        continue;
      }
      const again = outcomeOf(() => format.read(written.value));
      const differs =
        'value' in again
          ? spec.differs(again.value, c.accepted)
          : `nothing, its read threw ${describeThrown(again.thrown)}`;
      if (differs !== undefined) {
        out.push(`${name} wrote ${JSON.stringify(written.value)}, which reads to ${differs}`);
      }
      if (c.written !== undefined && written.value !== c.written) {
        out.push(
          `${name} wrote ${JSON.stringify(written.value)}, expected ${JSON.stringify(c.written)}`,
        );
      }
    }
  } else if (c.refused?.constraint !== undefined) {
    // The value the options refuse is refused by the write and by the check, for the same
    // constraint, and a length with the same figures.
    const onText = FORMATS[c.format]?.textConstraints?.includes(c.refused.constraint) === true;
    const again = onText ? spec.unbounded : spec.reread;
    const read = again === undefined ? undefined : outcomeOf(again);
    // A length is judged before the grammar, so a text refused for one may be of no value at all.
    if (read !== undefined && 'thrown' in read && onText) {
      // Nothing to write.
    } else if (read !== undefined && 'thrown' in read) {
      out.push(
        `the read without the refusing options threw ${describeThrown(read.thrown)}, and only an option refuses the text`,
      );
    } else if (read !== undefined) {
      const checked = outcomeOf(() => format.isWritable(read.value));
      if (!('value' in checked) || checked.value) {
        out.push(
          `isWritable answered ${'value' in checked ? 'true' : describeThrown(checked.thrown)} of the value the options refuse`,
        );
      }
      const written = outcomeOf(() => format.write(read.value));
      const named =
        'thrown' in written ? constraintAt(c, text, 0, text.length)(written.thrown) : undefined;
      if (named !== c.refused.constraint) {
        out.push(
          `the write of the value the options refuse answered ${'value' in written ? JSON.stringify(written.value) : describeThrown(written.thrown)}, expected ${refusalText(c.refused)}`,
        );
      } else if (onText && 'thrown' in written) {
        // The error holds the bound the read's does and the count of the text written in code
        // points, and a caller's write refusal is handed `(format, constraint, count, bound)`.
        const { bound, constraint, count } = written.thrown as {
          bound?: unknown;
          constraint?: unknown;
          count?: unknown;
        };
        const read2 = outcomeOf(() => format.read(text));
        const boundRead = 'thrown' in read2 ? (read2.thrown as { bound?: unknown }).bound : 'none';
        if (bound !== boundRead || count !== codePointLength(text)) {
          out.push(
            `the write was refused with the bound ${String(bound)} and the count ${String(count)}, expected ${String(boundRead)} and ${String(codePointLength(text))}`,
          );
        }
        const recorder = spec.recorded;
        const handed =
          recorder === undefined ? undefined : outcomeOf(() => recorder.write(read.value));
        const expected = [recorder, constraint, codePointLength(text), boundRead];
        if (
          handed !== undefined &&
          !(
            'thrown' in handed &&
            handed.thrown instanceof Recorded &&
            handed.thrown.method === 'length' &&
            handed.thrown.handed.length === 4 &&
            handed.thrown.handed.every((given, i) => given === expected[i])
          )
        ) {
          out.push(
            `the recording write of the value the options refuse was not handed (format, ${String(constraint)}, ${String(codePointLength(text))}, ${String(boundRead)})`,
          );
        }
      }
    }
  }
  return out;
}

/** Holds the factory and the judge of its options to a case that refuses its options. */
function judgeOptions(violations: () => readonly unknown[], build: () => unknown): string[] {
  const out: string[] = [];
  const found = outcomeOf(violations);
  if ('thrown' in found) {
    out.push(`the judge of the options threw ${describeThrown(found.thrown)}`);
  } else if (found.value.length === 0) {
    out.push('the judge of the options found none, expected a refusal of the options');
  }
  return [...out, ...judgeFactory(build)];
}

/** Holds a factory to a case that refuses its options. */
function judgeFactory(build: () => unknown): string[] {
  const out: string[] = [];
  const built = outcomeOf(build);
  if ('value' in built) {
    out.push('the factory made a format, expected a refusal of the options');
  } else if (!(built.thrown instanceof RangeError)) {
    out.push(`the factory threw ${describeThrown(built.thrown)}, expected a RangeError`);
  }
  return out;
}

/** What a case that makes a format says where the judge of its options finds a violation. */
function noViolations(violations: readonly unknown[]): string[] {
  return violations.length === 0
    ? []
    : ['the judge of the options found a violation, and the case makes a format'];
}

/** A text that says where a value function was handed another text or range than the read's. */
function handedElsewhere(
  text: string,
  from: number,
  to: number,
  given: string,
  start: number,
  end: number,
): string | undefined {
  return given === text && start === from && end === to
    ? undefined
    : `the range [${String(start)}, ${String(end)}) of another text, the read's [${String(from)}, ${String(to)})`;
}

// ── each format ─────────────────────────────────────────────────────────────────────────────

function octetsDiffer(octets: Uint8Array, accepted: Json): string | undefined {
  return base16(octets) === accepted
    ? undefined
    : `${base16(octets)}, expected ${JSON.stringify(accepted)}`;
}

/** The octets of `bits`, the address of an unsigned integer `width` octets wide. */
function bitsOctets(bits: number | bigint, width: number): Uint8Array {
  const out = new Uint8Array(width);
  let rest = BigInt(bits);
  for (let i = width - 1; i >= 0; i--) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

/** The unsigned integer of `octets`, as a family's bits. */
function octetsBits(octets: Uint8Array): bigint {
  let bits = 0n;
  for (const octet of octets) bits = (bits << 8n) | BigInt(octet);
  return bits;
}

/** An address family's formats and functions, the two families alike but for their types. */
interface Family<A extends InternetAddress, N extends CidrNetwork, P extends number | bigint> {
  readonly name: string;
  readonly width: number;
  readonly bits: (octets: Uint8Array) => P;
  readonly toBytes: (address: A) => Uint8Array;
  readonly fromBytes: (octets: Uint8Array) => A;
  readonly standardAddress: AddressFormat<A, N, P>;
  readonly addressFormat: (options: Listed) => AddressFormat<A, N, P>;
  readonly addressOptionViolations: (options: Listed) => readonly unknown[];
  readonly plainNetwork: {
    readonly parse: (text: string) => N;
    readonly tryParse: (text: string) => N | undefined;
    readonly isValid: (text: string) => boolean;
  };
  readonly networkOf: (prefix: A, prefixLength: number) => N;
  readonly prefix: (network: N) => A;
  readonly standardNetwork: NetworkFormat<N, P>;
  readonly networkFormat: (options: NetworkOptions) => NetworkFormat<N, P>;
  readonly networkOptionViolations: (options: NetworkOptions) => readonly unknown[];
}

/*
 * Each family's adapter asserts a case's options to be its family's: the type is the family's by
 * assertion alone, since a case that refuses its options may list a network of the other family,
 * and it is the factory and the judge of its options that must refuse it, not the compiler.
 */
const IPV4: Family<Ipv4Address, Ipv4Network, number> = {
  name: 'IPV4',
  width: 4,
  bits: (octets) => Number(octetsBits(octets)),
  toBytes: ipv4AddressToBytes,
  fromBytes: ipv4AddressFromBytes,
  standardAddress: STANDARD_IPV4_ADDRESS_FORMAT,
  addressFormat: (options) => ipv4AddressFormat(options as Ipv4AddressFormatOptions),
  addressOptionViolations: (options) =>
    ipv4AddressOptionViolations(options as Ipv4AddressFormatOptions),
  plainNetwork: {
    parse: parseIpv4Network,
    tryParse: tryParseIpv4Network,
    isValid: isValidIpv4Network,
  },
  networkOf: ipv4Network,
  prefix: (network) => networkPrefix(network),
  standardNetwork: STANDARD_IPV4_NETWORK_FORMAT,
  networkFormat: (options) => ipv4NetworkFormat(options as Ipv4NetworkFormatOptions),
  networkOptionViolations: (options) =>
    ipv4NetworkOptionViolations(options as Ipv4NetworkFormatOptions),
};

const IPV6: Family<Ipv6Address, Ipv6Network, bigint> = {
  name: 'IPV6',
  width: 16,
  bits: octetsBits,
  toBytes: ipv6AddressToBytes,
  fromBytes: ipv6AddressFromBytes,
  standardAddress: STANDARD_IPV6_ADDRESS_FORMAT,
  addressFormat: (options) => ipv6AddressFormat(options as Ipv6AddressFormatOptions),
  addressOptionViolations: (options) =>
    ipv6AddressOptionViolations(options as Ipv6AddressFormatOptions),
  plainNetwork: {
    parse: parseIpv6Network,
    tryParse: tryParseIpv6Network,
    isValid: isValidIpv6Network,
  },
  networkOf: ipv6Network,
  prefix: (network) => networkPrefix(network),
  standardNetwork: STANDARD_IPV6_NETWORK_FORMAT,
  networkFormat: (options) => ipv6NetworkFormat(options as Ipv6NetworkFormatOptions),
  networkOptionViolations: (options) =>
    ipv6NetworkOptionViolations(options as Ipv6NetworkFormatOptions),
};

function judgeAddress<A extends InternetAddress, N extends CidrNetwork, P extends number | bigint>(
  c: HubCase,
  family: Family<A, N, P>,
): string[] {
  const standard = family.standardAddress;
  if (c.value !== undefined) {
    const value = c.value;
    if (typeof value !== 'string') return ['the value is no string of base16 digits'];
    const octets = octetsOf(value);
    return [
      ...judgeWrite(c, () => standard.write(family.fromBytes(octets))),
      ...judgeWrite(c, () => standard.writeParts(family.bits(octets))).map(
        (said) => `writeParts: ${said}`,
      ),
    ];
  }
  const options = outcomeOf(() => listed(c));
  if ('thrown' in options) return [`the options threw ${describeThrown(options.thrown)}`];
  if (c.refused?.options === true) {
    return judgeOptions(
      () => family.addressOptionViolations(options.value),
      () => family.addressFormat(options.value),
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = family.addressFormat(options.value);
  const rebuilt = (bits: P): A => standard.read(standard.writeParts(bits));
  return [
    ...noViolations(family.addressOptionViolations(options.value)),
    ...judgeFormat<A, AddressFormat<A, N, P>>(
      c,
      text,
      [`STANDARD_${family.name}_ADDRESS_FORMAT`, standard],
      format,
      {
        readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
        tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
        handed: (f, t, start, end) =>
          f.readValue(t, (bits) => base16(bitsOctets(bits, family.width)), start, end),
        differs: (value, accepted) =>
          octetsDiffer(family.toBytes(value), accepted) ??
          // The value is its text, and its octets name it again.
          (family.fromBytes(family.toBytes(value)) === value
            ? undefined
            : `${value}, which its own octets write as ${family.fromBytes(family.toBytes(value))}`),
        partsWritten: (f, value) => ({
          writeParts: () => f.writeParts(family.bits(family.toBytes(value))),
        }),
        recorded: family.addressFormat({ ...options.value, ...recording() }),
        // Each option names a constraint on the address.
        reread: () => standard.read(text),
      },
    ),
  ];
}

function networkValue<A extends InternetAddress, N extends CidrNetwork, P extends number | bigint>(
  family: Family<A, N, P>,
  network: N,
): Json {
  return {
    address: base16(family.toBytes(family.prefix(network))),
    prefix_length: networkPrefixLength(network),
  };
}

/**
 * A network of the plain reads, which admit host bits: `cidr4` and `cidr6`. The format is asked
 * beside them, and refuses for `ZERO_HOST_BITS` exactly the networks with host bits.
 */
function judgePlainNetwork<
  A extends InternetAddress,
  N extends CidrNetwork,
  P extends number | bigint,
>(c: HubCase, family: Family<A, N, P>): string[] {
  const differs = (value: N, accepted: Json): string | undefined =>
    jsonDiffers(networkValue(family, value), accepted);
  const standard = family.standardNetwork;
  if (c.value !== undefined) {
    if (typeof c.value !== 'object' || Array.isArray(c.value)) return ['the value is no object'];
    const value = c.value as Readonly<Record<string, Json>>;
    const address = value.address;
    const prefixLength = value.prefix_length;
    if (typeof address !== 'string' || typeof prefixLength !== 'number') {
      return ['the value holds no address of base16 digits and prefix length'];
    }
    const octets = octetsOf(address);
    const network = family.networkOf(family.fromBytes(octets), prefixLength);
    const out = judgeWrite(c, () => network);
    // The format writes a network with no host bits, and refuses one with them.
    const parts = outcomeOf(() => standard.writeParts(family.bits(octets), prefixLength));
    if (networkHostBitsAreZero(network)) {
      if (!('value' in parts) || parts.value !== c.written) {
        out.push(
          `writeParts answered ${'value' in parts ? JSON.stringify(parts.value) : describeThrown(parts.thrown)}, expected ${JSON.stringify(c.written)}`,
        );
      }
    } else if (!('thrown' in parts) || !(parts.thrown instanceof CidrConstraintError)) {
      out.push(
        `writeParts of a network with host bits answered ${'value' in parts ? JSON.stringify(parts.value) : describeThrown(parts.thrown)}, expected ZERO_HOST_BITS`,
      );
    } else if (parts.thrown.constraint !== 'ZERO_HOST_BITS') {
      out.push(`writeParts refused for ${parts.thrown.constraint}, expected ZERO_HOST_BITS`);
    }
    return out;
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const plain = family.plainNetwork;
  const lower = family.name === 'IPV4' ? 'Ipv4' : 'Ipv6';
  const out = judgeRead<N>(c, {
    raising: { [`parse${lower}Network`]: () => plain.parse(text) },
    optional: { [`tryParse${lower}Network`]: () => plain.tryParse(text) },
    boolean: { [`isValid${lower}Network`]: () => plain.isValid(text) },
    syntax: syntaxAt(c, text, 0, text.length),
    differs,
    write: (value) => value,
  });
  const read = outcomeOf(() => standard.read(text));
  const network = plain.tryParse(text);
  if (network === undefined) {
    const syntax = 'thrown' in read ? syntaxAt(c, text, 0, text.length)(read.thrown) : undefined;
    if (syntax?.reason !== c.refused?.reason || syntax?.index !== c.refused?.index) {
      out.push(
        `the format answered ${'value' in read ? read.value : describeThrown(read.thrown)}, expected ${refusalText(c.refused ?? {})}`,
      );
    }
  } else if (networkHostBitsAreZero(network)) {
    if (!('value' in read) || read.value !== network) {
      out.push(`the format did not read ${network}, which has no host bits`);
    }
  } else if (!('thrown' in read) || !(read.thrown instanceof CidrConstraintError)) {
    out.push(`the format read ${network}, which has host bits`);
  }
  return out;
}

function judgeNetwork<A extends InternetAddress, N extends CidrNetwork, P extends number | bigint>(
  c: HubCase,
  family: Family<A, N, P>,
): string[] {
  const options = outcomeOf(() => networkOptions(c));
  if ('thrown' in options) return [`the options threw ${describeThrown(options.thrown)}`];
  if (c.refused?.options === true) {
    return judgeOptions(
      () => family.networkOptionViolations(options.value),
      () => family.networkFormat(options.value),
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const standard = family.standardNetwork;
  const format = family.networkFormat(options.value);
  const rebuilt = (bits: P, prefixLength: number): N =>
    standard.read(standard.writeParts(bits, prefixLength));
  return [
    ...noViolations(family.networkOptionViolations(options.value)),
    ...judgeFormat<N, NetworkFormat<N, P>>(
      c,
      text,
      [`STANDARD_${family.name}_NETWORK_FORMAT`, standard],
      format,
      {
        readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
        tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
        handed: (f, t, start, end) =>
          f.readValue(
            t,
            (bits, prefixLength) => ({
              address: base16(bitsOctets(bits, family.width)),
              prefix_length: prefixLength,
            }),
            start,
            end,
          ),
        differs: (value, accepted) => jsonDiffers(networkValue(family, value), accepted),
        partsWritten: (f, value) => ({
          writeParts: () =>
            f.writeParts(
              family.bits(family.toBytes(family.prefix(value))),
              networkPrefixLength(value),
            ),
        }),
        recorded: family.networkFormat({ ...options.value, ...recording() }),
        // Each option and the rule of host bits name a constraint on the network: the plain read
        // admits host bits.
        reread: () => family.plainNetwork.parse(text),
      },
    ),
  ];
}

function judgeEui(c: HubCase, width: 'EUI_48' | 'EUI_64'): string[] {
  const octets = width === 'EUI_48' ? 6 : 8;
  const [standardName, standard] =
    width === 'EUI_48'
      ? (['STANDARD_EUI_FORMAT', STANDARD_EUI_FORMAT] as const)
      : ([`euiFormat({ width: 'EUI_64' })`, euiFormat({ width })] as const);
  if (c.value !== undefined) {
    const value = c.value;
    if (typeof value !== 'string') return ['the value is no string of base16 digits'];
    const given = octetsOf(value);
    return [
      ...judgeWrite(c, () => standard.write(given)),
      ...judgeWrite(c, () => standard.writeParts(octetsBits(given))).map(
        (said) => `writeParts: ${said}`,
      ),
    ];
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = euiFormat({ width });
  const rebuilt = (address: bigint): Uint8Array => bitsOctets(address, octets);
  return judgeFormat<Uint8Array, EuiFormat>(c, text, [standardName, standard], format, {
    readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
    tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
    handed: (f, t, start, end) =>
      f.readValue(t, (address) => base16(bitsOctets(address, octets)), start, end),
    differs: octetsDiffer,
    partsWritten: (f, value) => ({ writeParts: () => f.writeParts(octetsBits(value)) }),
    recorded: euiFormat({ width, ...recording() }),
  });
}

function nameValue(name: HostName): { readonly ascii: string; readonly unicode: string } {
  return { ascii: hostNameAscii(name), unicode: name };
}

/** A name's parts as a value function is handed them, as the case states the name. */
function nameHanded(name: HostName, idn: boolean): Json {
  return idn === isIdnHostName(name)
    ? nameValue(name)
    : `a name handed idn ${String(idn)}, and isIdnHostName answers ${String(!idn)}`;
}

function judgeHostName(c: HubCase): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const allowIdn = option(c, 'allow_idn', 'boolean');
  const options = allowIdn === undefined ? {} : { allowIdn };
  const format = hostNameFormat(options);
  const standard = STANDARD_HOST_NAME_FORMAT;
  return judgeFormat<HostName, HostNameFormat>(
    c,
    text,
    ['STANDARD_HOST_NAME_FORMAT', standard],
    format,
    {
      readValue: (f, t, start, end) =>
        f.readValue(t, (given, a, b) => standard.read(given, a, b), start, end),
      tryReadValue: (f, t, start, end) =>
        f.tryReadValue(t, (given, a, b) => standard.read(given, a, b), start, end),
      handed: (f, t, start, end) =>
        f.readValue(
          t,
          (given, a, b, idn) =>
            handedElsewhere(t, start, end, given, a, b) ??
            nameHanded(standard.read(given, a, b), idn),
          start,
          end,
        ),
      differs: (value, accepted) => jsonDiffers(nameValue(value), accepted),
      recorded: hostNameFormat({ ...options, ...recording() }),
      reread: () => standard.read(text),
    },
  );
}

function hostValue(host: Host): Json {
  switch (hostKind(host)) {
    case 'IPV4':
      return { kind: 'ipv4', octets: base16(ipv4AddressToBytes(host as Ipv4Address)) };
    case 'IPV6':
      return { kind: 'ipv6', octets: base16(ipv6AddressToBytes(host as Ipv6Address)) };
    case 'HOST_NAME':
      return { kind: 'name', ...nameValue(host as HostName) };
  }
}

/** The parts of a host as a value function is handed them, as the case states the host. */
function hostHanded(t: string, start: number, end: number): HostValue<Json> {
  return {
    name: (given, a, b, idn) =>
      handedElsewhere(t, start, end, given, a, b) ?? {
        kind: 'name',
        ...(nameHanded(STANDARD_HOST_NAME_FORMAT.read(given, a, b), idn) as object),
      },
    ipv4: (address) => ({ kind: 'ipv4', octets: base16(bitsOctets(address, 4)) }),
    ipv6: (address) => ({ kind: 'ipv6', octets: base16(bitsOctets(address, 16)) }),
  };
}

/** A host made again of what a value function is handed. */
const HOST_REBUILT: HostValue<Host> = {
  name: (given, a, b) => STANDARD_HOST_FORMAT.read(given, a, b),
  ipv4: (address) => STANDARD_HOST_FORMAT.read(STANDARD_HOST_FORMAT.writeIpv4(address)),
  ipv6: (address) => STANDARD_HOST_FORMAT.read(STANDARD_HOST_FORMAT.writeIpv6(address)),
};

/** The writes of a host's address parts, where it is an address. */
function hostParts(
  host: Host,
  writeIpv4: () => string,
  writeIpv6: () => string,
): Record<string, () => string> {
  switch (hostKind(host)) {
    case 'IPV4':
      return { writeIpv4 };
    case 'IPV6':
      return { writeIpv6 };
    case 'HOST_NAME':
      return {};
  }
}

function judgeHost(c: HubCase): string[] {
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  return judgeFormat<Host, HostFormat>(
    c,
    text,
    ['STANDARD_HOST_FORMAT', STANDARD_HOST_FORMAT],
    hostFormat(),
    {
      readValue: (f, t, start, end) => f.readValue(t, HOST_REBUILT, start, end),
      tryReadValue: (f, t, start, end) => f.tryReadValue(t, HOST_REBUILT, start, end),
      handed: (f, t, start, end) => f.readValue(t, hostHanded(t, start, end), start, end),
      differs: (value, accepted) => jsonDiffers(hostValue(value), accepted),
      partsWritten: (f, value) =>
        hostParts(
          value,
          () => f.writeIpv4(Number(octetsBits(ipv4AddressToBytes(value as Ipv4Address)))),
          () => f.writeIpv6(octetsBits(ipv6AddressToBytes(value as Ipv6Address))),
        ),
      recorded: hostFormat(recording()),
    },
  );
}

function mailboxValue(mailbox: Mailbox): Json {
  return { domain: mailboxDomain(mailbox), local_part: mailboxLocalPart(mailbox) };
}

function judgeMailbox(c: HubCase): string[] {
  const allowDotAtomDomain = option(c, 'allow_dot_atom_domain', 'boolean');
  const allowInternationalized = option(c, 'allow_internationalized', 'boolean');
  const flags = {
    ...(allowDotAtomDomain === undefined ? {} : { allowDotAtomDomain }),
    ...(allowInternationalized === undefined ? {} : { allowInternationalized }),
  };
  const options: MailboxFormatOptions = { ...lengths(c), ...flags };
  if (c.refused?.options === true) {
    return judgeFactory(() => mailboxFormat(options));
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = mailboxFormat(options);
  const rebuilt: MailboxValue<Mailbox> = (given, a, b) => given.slice(a, b) as Mailbox;
  return judgeFormat<Mailbox, MailboxFormat>(
    c,
    text,
    ['STANDARD_MAILBOX_FORMAT', STANDARD_MAILBOX_FORMAT],
    format,
    {
      readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
      tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
      handed: (f, t, start, end) =>
        f.readValue(
          t,
          (given, a, b, at) =>
            handedElsewhere(t, start, end, given, a, b) ?? {
              domain: given.slice(at + 1, b),
              local_part: given.slice(a, at),
            },
          start,
          end,
        ),
      differs: (value, accepted) =>
        jsonDiffers(mailboxValue(value), accepted) ??
        // A mailbox is its text as written.
        (value === text ? undefined : `${value}, and a mailbox is its text as written`),
      recorded: mailboxFormat({ ...options, ...recording() }),
      unbounded: () =>
        mailboxFormat({
          ...flags,
          ...(allowDotAtomDomain === true ? { maxLength: 8192 } : {}),
        }).read(text),
    },
  );
}

const HOST_KINDS = {
  REG_NAME: 'reg-name',
  IPV4: 'ipv4',
  IPV6: 'ipv6',
  IP_FUTURE: 'ip-future',
} as const;

function referenceValue(iri: Iri): Json {
  const { scheme, authority, path, query, fragment } = iriComponents(iri);
  return {
    ...(scheme === undefined ? {} : { scheme }),
    ...(authority?.userinfo === undefined ? {} : { userinfo: authority.userinfo }),
    ...(authority === undefined
      ? {}
      : { host: authority.host.text, host_kind: HOST_KINDS[authority.host.kind] }),
    ...(authority?.port === undefined ? {} : { port: authority.port }),
    path,
    ...(query === undefined ? {} : { query }),
    ...(fragment === undefined ? {} : { fragment }),
    relative: isRelativeIri(iri),
  };
}

/** The parts of a reference as its value function is handed them, as the case states them. */
function referenceHanded(t: string, start: number, end: number): IriValue<Json> {
  return (
    given,
    a,
    b,
    schemeEnd,
    userinfoEnd,
    hostFrom,
    hostTo,
    kind,
    portAt,
    pathFrom,
    queryAt,
    fragmentAt,
  ) => {
    const elsewhere = handedElsewhere(t, start, end, given, a, b);
    if (elsewhere !== undefined) return elsewhere;
    // A part the reference lacks has no position: `undefined`, and never -1.
    const positions = [schemeEnd, userinfoEnd, hostFrom, hostTo, portAt, queryAt, fragmentAt];
    if (positions.some((at) => at !== undefined && (!Number.isInteger(at) || at < 0))) {
      return `a position was handed that is no index: ${JSON.stringify(positions)}`;
    }
    const pathTo = queryAt ?? fragmentAt ?? b;
    const authorityFrom = (schemeEnd === undefined ? a : schemeEnd + 1) + 2;
    return {
      ...(schemeEnd === undefined ? {} : { scheme: given.slice(a, schemeEnd) }),
      ...(userinfoEnd === undefined ? {} : { userinfo: given.slice(authorityFrom, userinfoEnd) }),
      ...(hostFrom !== undefined && kind !== undefined
        ? { host: given.slice(hostFrom, hostTo), host_kind: HOST_KINDS[kind] }
        : {}),
      ...(portAt === undefined ? {} : { port: given.slice(portAt + 1, pathFrom) }),
      path: given.slice(pathFrom, pathTo),
      ...(queryAt === undefined ? {} : { query: given.slice(queryAt + 1, fragmentAt ?? b) }),
      ...(fragmentAt === undefined ? {} : { fragment: given.slice(fragmentAt + 1, b) }),
      relative: schemeEnd === undefined,
    };
  };
}

function judgeReference(c: HubCase, uri: boolean): string[] {
  const given = outcomeOf(() => referenceOptions(c));
  if ('thrown' in given) return [`the options threw ${describeThrown(given.thrown)}`];
  const options: IriFormatOptions = { ...given.value, ...(uri ? { grammar: 'URI' } : {}) };
  if (c.refused?.options === true) {
    return judgeOptions(
      () => iriOptionViolations(options),
      () => iriFormat(options),
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = iriFormat(options);
  const standard = uri ? STANDARD_URI_FORMAT : STANDARD_IRI_FORMAT;
  const rebuilt: IriValue<Iri> = (t, a, b) => t.slice(a, b) as Iri;
  const grammar = uri ? { grammar: 'URI' as const } : {};
  const { minLength, maxLength } = given.value;
  const bounds = {
    ...(minLength === undefined ? {} : { minLength }),
    ...(maxLength === undefined ? {} : { maxLength }),
  };
  return [
    ...noViolations(iriOptionViolations(options)),
    ...judgeFormat<Iri, IriFormat>(
      c,
      text,
      [uri ? 'STANDARD_URI_FORMAT' : 'STANDARD_IRI_FORMAT', standard],
      format,
      {
        readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
        tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
        handed: (f, t, start, end) => f.readValue(t, referenceHanded(t, start, end), start, end),
        differs: (value, accepted) =>
          jsonDiffers(referenceValue(value), accepted) ??
          // A reference is its text as written.
          (value === text ? undefined : `${value}, and a reference is its text as written`),
        recorded: iriFormat({ ...options, ...recording() }),
        // The lengths name a constraint on the text, and stay; the rest on the reference.
        reread: () => iriFormat({ ...grammar, ...bounds }).read(text),
        unbounded: () => iriFormat({ ...grammar, maxLength: 65_536 }).read(text),
      },
    ),
  ];
}

function hostPortOptions(c: HubCase): HostPortFormatOptions {
  const allowIdn = option(c, 'allow_idn', 'boolean');
  const allowNoPort = option(c, 'allow_no_port', 'boolean');
  const minPort = option(c, 'min_port', 'number');
  const maxPort = option(c, 'max_port', 'number');
  return {
    ...(allowIdn === undefined ? {} : { allowIdn }),
    ...(allowNoPort === undefined ? {} : { allowNoPort }),
    ...(minPort === undefined ? {} : { minPort }),
    ...(maxPort === undefined ? {} : { maxPort }),
  };
}

function hostPortValue(value: HostPort): Json {
  const port = hostPortPort(value);
  return { host: hostValue(hostPortHost(value)), ...(port === undefined ? {} : { port }) };
}

/** A host and port made again of what a value function is handed. */
const HOST_PORT_REBUILT: HostPortValue<HostPort> = {
  name: (given, a, b, _idn, port) => hostPort(STANDARD_HOST_FORMAT.read(given, a, b), port),
  ipv4: (address, port) =>
    STANDARD_HOST_PORT_FORMAT.read(STANDARD_HOST_PORT_FORMAT.writeIpv4(address, port)),
  ipv6: (address, port) =>
    STANDARD_HOST_PORT_FORMAT.read(STANDARD_HOST_PORT_FORMAT.writeIpv6(address, port)),
};

/**
 * The parts of a host and port as a value function is handed them, as the case states them. A
 * name is handed its own range, which lies within the read's.
 */
function hostPortHanded(t: string, start: number, end: number): HostPortValue<Json> {
  const withPort = (host: Json, port: number | undefined): Json => ({
    host,
    ...(port === undefined ? {} : { port }),
  });
  return {
    name: (given, a, b, idn, port) =>
      given !== t || a < start || b > end
        ? `a name handed [${String(a)}, ${String(b)}), outside the read's [${String(start)}, ${String(end)})`
        : withPort(
            {
              kind: 'name',
              ...(nameHanded(STANDARD_HOST_NAME_FORMAT.read(given, a, b), idn) as object),
            },
            port,
          ),
    ipv4: (address, port) =>
      withPort({ kind: 'ipv4', octets: base16(bitsOctets(address, 4)) }, port),
    ipv6: (address, port) =>
      withPort({ kind: 'ipv6', octets: base16(bitsOctets(address, 16)) }, port),
  };
}

function judgeHostPort(c: HubCase): string[] {
  const options = outcomeOf(() => hostPortOptions(c));
  if ('thrown' in options) return [`the options threw ${describeThrown(options.thrown)}`];
  if (c.refused?.options === true) {
    return judgeOptions(
      () => hostPortOptionViolations(options.value),
      () => hostPortFormat(options.value),
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = hostPortFormat(options.value);
  return [
    ...noViolations(hostPortOptionViolations(options.value)),
    ...judgeFormat<HostPort, HostPortFormat>(
      c,
      text,
      ['STANDARD_HOST_PORT_FORMAT', STANDARD_HOST_PORT_FORMAT],
      format,
      {
        readValue: (f, t, start, end) => f.readValue(t, HOST_PORT_REBUILT, start, end),
        tryReadValue: (f, t, start, end) => f.tryReadValue(t, HOST_PORT_REBUILT, start, end),
        handed: (f, t, start, end) => f.readValue(t, hostPortHanded(t, start, end), start, end),
        differs: (value, accepted) => jsonDiffers(hostPortValue(value), accepted),
        partsWritten: (f, value) => {
          const host = hostPortHost(value);
          const port = hostPortPort(value);
          return hostParts(
            host,
            () => f.writeIpv4(Number(octetsBits(ipv4AddressToBytes(host as Ipv4Address))), port),
            () => f.writeIpv6(octetsBits(ipv6AddressToBytes(host as Ipv6Address)), port),
          );
        },
        recorded: hostPortFormat({ ...options.value, ...recording() }),
        // Each option names a constraint on the value.
        reread: () => STANDARD_HOST_PORT_FORMAT.read(text),
      },
    ),
  ];
}

function judgeUriTemplate(c: HubCase): string[] {
  const maxLevel = outcomeOf(() => option(c, 'max_level', 'number'));
  if ('thrown' in maxLevel) return [`the options threw ${describeThrown(maxLevel.thrown)}`];
  const options = {
    ...lengths(c),
    ...(maxLevel.value === undefined ? {} : { maxLevel: maxLevel.value }),
  };
  if (c.refused?.options === true) {
    return judgeOptions(
      () => uriTemplateOptionViolations(options),
      () => uriTemplateFormat(options),
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  const format = uriTemplateFormat(options);
  const standard = STANDARD_URI_TEMPLATE_FORMAT;
  const rebuilt: UriTemplateValueFunction<UriTemplate> = (given, a, b) =>
    uriTemplateFormat({ maxLength: 65_536 }).read(given, a, b);
  return [
    ...noViolations(uriTemplateOptionViolations(options)),
    ...judgeFormat<UriTemplate, UriTemplateFormat>(
      c,
      text,
      ['STANDARD_URI_TEMPLATE_FORMAT', standard],
      format,
      {
        readValue: (f, t, start, end) => f.readValue(t, rebuilt, start, end),
        tryReadValue: (f, t, start, end) => f.tryReadValue(t, rebuilt, start, end),
        handed: (f, t, start, end) =>
          f.readValue(
            t,
            (given, a, b, level) =>
              handedElsewhere(t, start, end, given, a, b) ?? {
                level,
                variables: [...rebuilt(given, a, b, level).variables],
              },
            start,
            end,
          ),
        differs: (value, accepted) =>
          jsonDiffers({ level: value.level, variables: [...value.variables] }, accepted) ??
          // A template is its text as written, and frozen.
          (value.text !== text
            ? `${value.text}, and a template is its text as written`
            : Object.isFrozen(value) && Object.isFrozen(value.variables)
              ? undefined
              : 'a template that is not frozen'),
        recorded: uriTemplateFormat({ ...options, ...recording() }),
        // The lengths name a constraint on the text, and stay; the level on the template.
        reread: () => uriTemplateFormat(lengths(c)).read(text),
        unbounded: () => uriTemplateFormat({ maxLength: 65_536 }).read(text),
      },
    ),
  ];
}

/** A Punycode refusal answered as data, as a case states one: the limit or the reason. */
function punycodeRefusedAs(
  c: HubCase,
  text: string,
): (answer: PunycodeRefusal) => CaseRefusal | undefined {
  return (answer) =>
    'limit' in answer
      ? limitAs(c, text, answer.limit, answer.bound, answer.index)
      : reasonAs(c, answer.reason, codePointIndex(text, placed(answer.index, text)));
}

/**
 * The library's Punycode writer, which answers `undefined` for a text it refuses: for its size, or
 * for a lone surrogate.
 */
function writePunycode(text: string): string {
  const written = encodePunycode(text);
  if (written === undefined) throw new WriterRefused('encodePunycode answered nothing');
  return written;
}

function judgePunycode(c: HubCase): string[] {
  if (c.value !== undefined) {
    const value = c.value;
    if (typeof value !== 'string') return ['the value is no text'];
    return judgeWrite(
      c,
      () => writePunycode(value),
      (thrown) => thrown instanceof WriterRefused,
    );
  }
  const text = c.input;
  if (text === undefined) return ['the case holds no input'];
  return judgeRead<string, PunycodeRefusal>(c, {
    raising: { parsePunycode: () => parsePunycode(text) },
    optional: { decodePunycode: () => decodePunycode(text) },
    syntax: syntaxAt(c, text, 0, text.length),
    differs: (value, accepted) =>
      value === accepted
        ? undefined
        : `${JSON.stringify(value)}, expected ${JSON.stringify(accepted)}`,
    write: writePunycode,
    refusal: { punycodeRefusal: () => punycodeRefusal(text) },
    refused: punycodeRefusedAs(c, text),
  });
}

/**
 * A variable's value as the README writes one: a text, an array of texts for a list, or an
 * array of pairs of texts for a map, in the order it expands in. `[]` is undefined either way,
 * and is given as an empty list.
 */
function variableValue(raw: Json): UriTemplateValue | string {
  if (typeof raw === 'string') return raw;
  if (!Array.isArray(raw)) return 'is neither a text nor an array';
  const members = raw as readonly Json[];
  if (members.every((member) => typeof member === 'string')) return members;
  const pairs: [string, string][] = [];
  for (const member of members) {
    if (
      !Array.isArray(member) ||
      member.length !== 2 ||
      typeof member[0] !== 'string' ||
      typeof member[1] !== 'string'
    ) {
      return 'is neither a list of texts nor a map of pairs of texts';
    }
    pairs.push([member[0], member[1]]);
  }
  return new Map(pairs);
}

function judgeExpansion(c: HubCase): string[] {
  const value = c.value;
  if (typeof value !== 'object' || Array.isArray(value)) {
    return ['the value is no object'];
  }
  const { template, variables } = value as Readonly<Record<string, Json>>;
  if (typeof template !== 'string') return ['the value holds no template'];
  if (typeof variables !== 'object' || Array.isArray(variables)) {
    return ['the value holds no object of variables'];
  }
  const read = new Map<string, UriTemplateValue>();
  for (const [name, raw] of Object.entries(variables)) {
    const given = variableValue(raw);
    if (typeof given === 'string' && typeof raw !== 'string') {
      return [`the variable ${name} ${given}`];
    }
    read.set(name, given);
  }
  const parsed = outcomeOf(() => STANDARD_URI_TEMPLATE_FORMAT.read(template));
  if ('thrown' in parsed) {
    return [`the template threw ${describeThrown(parsed.thrown)}, and the case reads it`];
  }
  const out = judgeWrite(
    c,
    () => expandUriTemplate(parsed.value, read),
    (thrown) => thrown instanceof UriTemplateExpansionError,
  );
  // The README lets a reader hold a refusal's reason too, which this port carries.
  const reason = c.refused?.reason;
  if (reason !== undefined && out.length === 0) {
    const thrown = outcomeOf(() => expandUriTemplate(parsed.value, read));
    if ('thrown' in thrown && (thrown.thrown as UriTemplateExpansionError).reason !== reason) {
      out.push(
        `the expansion was refused as ${(thrown.thrown as UriTemplateExpansionError).reason}, ` +
          `expected ${reason}`,
      );
    }
  }
  return out;
}

function judge(c: HubCase): string[] {
  switch (c.format) {
    case 'ipv4':
      return judgeAddress(c, IPV4);
    case 'ipv6':
      return judgeAddress(c, IPV6);
    case 'cidr4':
      return judgePlainNetwork(c, IPV4);
    case 'cidr6':
      return judgePlainNetwork(c, IPV6);
    case 'cidr4-network':
      return judgeNetwork(c, IPV4);
    case 'cidr6-network':
      return judgeNetwork(c, IPV6);
    case 'eui48':
      return judgeEui(c, 'EUI_48');
    case 'eui64':
      return judgeEui(c, 'EUI_64');
    case 'host-name':
      return judgeHostName(c);
    case 'host':
      return judgeHost(c);
    case 'mailbox':
      return judgeMailbox(c);
    case 'uri-reference':
      return judgeReference(c, true);
    case 'iri-reference':
      return judgeReference(c, false);
    case 'punycode':
      return judgePunycode(c);
    case 'host-port':
      return judgeHostPort(c);
    case 'uri-template':
      return judgeUriTemplate(c);
    case 'uri-template-expansion':
      return judgeExpansion(c);
    default:
      return [`no format of the library is ${c.format}`];
  }
}

/** The capabilities this port lacks, as the hub's `docs/differences.md` states them. */
const LACKS: Declarations = {
  octets: 'every read takes a string, and none takes octets',
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
const COUNTS: Counts = { run: 7121, skipped: { octets: 1541 } };

describeHubSuite('ltr8-internet', FORMATS, judge, COUNTS, {}, LACKS, OWN);
