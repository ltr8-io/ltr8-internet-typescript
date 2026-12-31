import {
  CidrConstraintError,
  CidrSyntaxError,
  decodePunycode,
  encodePunycode,
  euiFormat,
  expandUriTemplate,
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
  InternetTextError,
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
  MacAddressSyntaxError,
  MailboxConstraintError,
  mailboxDomain,
  mailboxFormat,
  mailboxLocalPart,
  MailboxSyntaxError,
  networkPrefix,
  networkPrefixLength,
  parseIpv4Network,
  parseIpv6Network,
  parsePunycode,
  punycodeRefusal,
  writePunycode,
  PunycodeLimitError,
  PunycodeSyntaxError,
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
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  tryParseIpv4Network,
  tryParseIpv6Network,
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  uriTemplateFormat,
  uriTemplateOptionViolations,
  UriTemplateSyntaxError,
  type CidrNetwork,
  type EuiReadRefusal,
  type EuiWriteRefusal,
  type Host,
  type HostName,
  type HostNameReadRefusal,
  type HostNameWriteRefusal,
  type HostPort,
  type HostPortReadRefusal,
  type HostPortValue,
  type HostPortWriteRefusal,
  type HostReadRefusal,
  type HostValue,
  type HostWriteRefusal,
  type Ipv4Address,
  type Ipv4AddressReadRefusal,
  type Ipv4AddressWriteRefusal,
  type Ipv4NetworkReadRefusal,
  type Ipv4NetworkWriteRefusal,
  type Ipv6Address,
  type Iri,
  type IriFormatOptions,
  type IriReadRefusal,
  type IriValue,
  type IriWriteRefusal,
  type Mailbox,
  type MailboxReadRefusal,
  type MailboxWriteRefusal,
  type PunycodeRefusal,
  type UriTemplate,
  type UriTemplateReadRefusal,
  type UriTemplateValue,
  type UriTemplateWriteRefusal,
} from '../../src/index.js';
import * as PACKAGE from '../../src/index.js';
import {
  type Adapter,
  base16,
  type Counts,
  type FormatAdapter,
  type HubCase,
  isFields,
  type Json,
  type PackageExports,
  type Listing,
  octetsOf,
  recorded,
  refusalFigures,
  type Options,
  type PortRefusal,
  type ReadEntry,
  type RefusalKind,
  type WriteEntry,
} from './suite.js';

/**
 * ltr8-internet's adapter for the shared reader of `suite.ts`: what the hub's README lists of each
 * of its seventeen formats, how this port makes each from a case's options, with its own refusals
 * and with the reader's caller refusals where it takes them, and what each of its reads and writes
 * answers as a case states it.
 *
 * Fourteen formats are this port's formats, each made by its factory. Three are functions of the
 * library with no format: the plain reads of a network, `cidr4` and `cidr6`, which keep host bits
 * and whose write is the value itself, made by `ipv4Network` and `ipv6Network`; Punycode, whose
 * write `encodePunycode` answers `undefined` where it refuses and `writePunycode` throws why; and
 * the expansion of a template, `expandUriTemplate`. Each is asked as an object of those functions, by their names, and takes no
 * caller refusal.
 *
 * Every read takes a string and none takes octets, so the port declares `octets` lacking.
 */

type Fields = Readonly<Record<string, Json>>;

// ── what the README lists of each format ────────────────────────────────────────────────────

/** `names` as reasons, each naming a position but for those in `unplaced`. */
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
  'INTERNATIONALIZED_LABEL',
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
  'MISSING_SCHEME',
  'FRAGMENT',
]);

const LENGTHS = ['min_length', 'max_length'];
const ADDRESS_OPTIONS = ['within', 'excluding'];
const NETWORK_OPTIONS = ['min_prefix', 'max_prefix', 'within', 'excluding'];
const HOST_PORT_BOUNDS = ['min_port', 'max_port'];
const HOST_PORT_OPTIONS = ['refuse_idn', 'refuse_no_port', ...HOST_PORT_BOUNDS];
const REFERENCE_OPTIONS = [...LENGTHS, 'refuse_relative', 'schemes', 'refuse_fragment'];

const ADDRESS_LISTING = (names: readonly string[]): Listing => ({
  options: ADDRESS_OPTIONS,
  reasons: reasons(names),
  constraints: ADDRESS_OPTIONS,
  writes: true,
  writesValue: true,
});
const CIDR_LISTING: Listing = {
  options: [],
  reasons: CIDR_REASONS,
  constraints: [],
  writes: true,
  writesValue: true,
};
/** The network format's constraints: the rule it holds every network to, then its options. */
const NETWORK_LISTING: Listing = {
  options: NETWORK_OPTIONS,
  reasons: CIDR_REASONS,
  constraints: ['zero_host_bits', ...NETWORK_OPTIONS],
  writes: true,
  writesValue: true,
};
const EUI_LISTING: Listing = {
  options: [],
  reasons: EUI_REASONS,
  constraints: [],
  writes: true,
  writesValue: true,
};
const REFERENCE_LISTING: Listing = {
  options: REFERENCE_OPTIONS,
  reasons: REFERENCE_REASONS,
  constraints: [...LENGTHS, 'schemes'],
  textConstraints: LENGTHS,
  writes: false,
  writesValue: false,
  writesByText: true,
};

// ── the reader's caller refusals ────────────────────────────────────────────────────────────

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

/** What the library handed a caller's refusal of a read: the text, the range and the format. */
interface Handed {
  readonly text: unknown;
  readonly from: number;
  readonly to: number;
  readonly format: unknown;
}

/** A refusal of the reader's caller refusal of a read, holding what the library handed it. */
function read(
  handed: Handed,
  kind: RefusalKind,
  name: string,
  more: Partial<PortRefusal> = {},
): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'read', handed });
}

/** A syntax refusal of a read at `index`, or at none where the library hands none. */
function readSyntax(handed: Handed, reason: string, index: number | undefined): CallerRefusal {
  return read(handed, 'syntax', reason, index === undefined ? {} : { index });
}

/**
 * A refusal of the reader's caller refusal of a write, holding the format the library handed it,
 * where it hands one.
 */
function write(
  format: unknown,
  kind: RefusalKind,
  name: string,
  more: Partial<PortRefusal> = {},
): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: 'write', handed: { format } });
}

/** A syntax refusal of a write at `index`, or at none where the library hands none. */
function writeSyntax(format: unknown, reason: string, index: number | undefined): CallerRefusal {
  return write(format, 'syntax', reason, index === undefined ? {} : { index });
}

/**
 * The reader's read refusals of each format: each answers the refusal it is handed, once
 * {@link callerMade} has held the text, the range and the format it is handed.
 */
const READ: {
  readonly address: Ipv4AddressReadRefusal;
  readonly network: Ipv4NetworkReadRefusal;
  readonly eui: EuiReadRefusal;
  readonly hostName: HostNameReadRefusal;
  readonly host: HostReadRefusal;
  readonly hostPort: HostPortReadRefusal;
  readonly mailbox: MailboxReadRefusal;
  readonly iri: IriReadRefusal;
  readonly uriTemplate: UriTemplateReadRefusal;
} = {
  address: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    constraint: (text, from, to, format, constraint) =>
      read({ text, from, to, format }, 'constraint', constraint),
  },
  network: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    constraint: (text, from, to, format, constraint) =>
      read({ text, from, to, format }, 'constraint', constraint),
    hostBits: (text, from, to, format) =>
      read({ text, from, to, format }, 'constraint', 'ZERO_HOST_BITS'),
    bound: (text, from, to, format, constraint, _prefixLength, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { bound }),
  },
  eui: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
  },
  hostName: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
  },
  host: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
  },
  hostPort: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    bound: (text, from, to, format, constraint, _port, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { bound }),
  },
  mailbox: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    length: (text, from, to, format, constraint, count, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { count, bound }),
  },
  iri: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    length: (text, from, to, format, constraint, count, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { count, bound }),
    constraint: (text, from, to, format, constraint) =>
      read({ text, from, to, format }, 'constraint', constraint),
  },
  uriTemplate: {
    syntax: (text, from, to, format, reason, index) =>
      readSyntax({ text, from, to, format }, reason, index),
    length: (text, from, to, format, constraint, count, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { count, bound }),
    bound: (text, from, to, format, constraint, _level, bound) =>
      read({ text, from, to, format }, 'constraint', constraint, { bound }),
  },
};

/**
 * The reader's write refusals of each format: each answers the refusal it is handed, once
 * {@link callerMade} has held the text and the format it is handed.
 */
const WRITE: {
  readonly address: Ipv4AddressWriteRefusal;
  readonly network: Ipv4NetworkWriteRefusal;
  readonly eui: EuiWriteRefusal;
  readonly hostName: HostNameWriteRefusal;
  readonly host: HostWriteRefusal;
  readonly hostPort: HostPortWriteRefusal;
  readonly mailbox: MailboxWriteRefusal;
  readonly iri: IriWriteRefusal;
  readonly uriTemplate: UriTemplateWriteRefusal;
} = {
  address: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    constraint: (_text, format, constraint) => write(format, 'constraint', constraint),
  },
  network: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    constraint: (_text, format, constraint) => write(format, 'constraint', constraint),
    hostBits: (_text, format) => write(format, 'constraint', 'ZERO_HOST_BITS'),
    bound: (_text, format, constraint, _prefixLength, bound) =>
      write(format, 'constraint', constraint, { bound }),
    unwritable: (format, reason) => write(format, 'unwritable', reason),
  },
  eui: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    unwritable: (format, reason) => write(format, 'unwritable', reason),
  },
  hostName: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
  },
  host: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
  },
  hostPort: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    bound: (_text, format, constraint, _port, bound) =>
      write(format, 'constraint', constraint, { bound }),
    unwritable: (format, reason) => write(format, 'unwritable', reason),
  },
  mailbox: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    length: (format, constraint, count, bound) =>
      write(format, 'constraint', constraint, { count, bound }),
  },
  iri: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    length: (format, constraint, count, bound) =>
      write(format, 'constraint', constraint, { count, bound }),
    constraint: (_text, format, constraint) => write(format, 'constraint', constraint),
  },
  uriTemplate: {
    syntax: (_text, format, reason, index) => writeSyntax(format, reason, index),
    length: (format, constraint, count, bound) =>
      write(format, 'constraint', constraint, { count, bound }),
    bound: (_text, format, constraint, _level, bound) =>
      write(format, 'constraint', constraint, { bound }),
  },
};

/**
 * A way the library could hand its refusal other than what it was given, which the adapter is made
 * with to show that the reader fails it: the text of a range from 0 in place of the text and its
 * range, the whole text in place of its range, another format, or another text to a write's.
 */
export type Handing = 'range from 0' | 'the whole text' | 'another format' | 'another written text';

/** The handing of the formats being made, which {@link internetAdapter} sets while it makes one. */
let HANDING: Handing | undefined;

/** The write refusals handed no text: a length's and what no text can spell. */
const FORMAT_FIRST: readonly string[] = ['length', 'unwritable'];

type Refusing = (...given: never[]) => CallerRefusal;

/**
 * The format `build` makes, with the reader's caller refusals where `asCaller` is set.
 *
 * - A read's refusal states what it is handed, `handed`, which the shared reader holds to the
 *   very text, the range and the format the read was given.
 * - A write's refusal states the format it is handed, which the reader holds the same way; a
 *   write of a text's states the text too, which the reader holds to the text `writeString` was
 *   given. A write of a value's refusal is handed the value's text, which the reader does not
 *   hold: this holds it to the write of the same value by `standard`, or, where that refuses it,
 *   the value's own text, which every value of this library is held as. One handed another
 *   answers a refusal no case states, which fails the case.
 *
 * Each member of the format records what it is given, for the text a write's refusal is held to,
 * and calls the library's own, which the library's format is handed as itself. {@link HANDING}
 * alters what the refusals are handed, as a library at fault would.
 */
function callerMade(
  asCaller: boolean,
  read: object,
  write: object,
  standard: object,
  build: (refusals: { readRefusal?: never; writeRefusal?: never }) => object,
): object {
  if (!asCaller) return build({});
  const wrongly = HANDING;
  const made: { library?: object; format?: object; member?: string; args?: readonly unknown[] } =
    {};
  // The library hands its own format, which the reader knows as the format made here.
  const asMade = (format: unknown): unknown => (format === made.library ? made.format : format);
  const written = (): string | undefined => {
    const member: unknown = Reflect.get(standard, made.member ?? '');
    if (typeof member !== 'function') return undefined;
    try {
      return Reflect.apply(member, standard, made.args ?? []) as string;
    } catch {
      // A value the standard format refuses, as a network of host bits: every value of this
      // library is held as its text, which is the text its write is handed.
      const value = made.args?.[0];
      return made.member === 'write' && typeof value === 'string' ? value : undefined;
    }
  };
  const readRefusal: Record<string, Refusing> = {};
  for (const [key, answer] of Object.entries(read) as [string, Refusing][]) {
    readRefusal[key] = (...given: never[]) => {
      const [text, from, to, format, ...rest] = given as unknown[];
      const s = text as string;
      const handed =
        wrongly === 'range from 0'
          ? [s.slice(from as number, to as number), 0, (to as number) - (from as number), format]
          : wrongly === 'the whole text'
            ? [s, 0, s.length, format]
            : wrongly === 'another format'
              ? [s, from, to, standard]
              : [s, from, to, format];
      const [t, f, e, m] = handed;
      return answer(...([t, f, e, asMade(m), ...rest] as never[]));
    };
  }
  const writeRefusal: Record<string, Refusing> = {};
  for (const [key, answer] of Object.entries(write) as [string, Refusing][]) {
    writeRefusal[key] = FORMAT_FIRST.includes(key)
      ? (...given: never[]) => {
          const [format, ...rest] = given as unknown[];
          const m = wrongly === 'another format' ? standard : format;
          return answer(...([asMade(m), ...rest] as never[]));
        }
      : (...given: never[]) => {
          const [text, format, ...rest] = given as unknown[];
          // Another text than any written: the very text, a space after it.
          const t = wrongly === 'another written text' ? `${String(text)} ` : text;
          const m = asMade(wrongly === 'another format' ? standard : format);
          if (made.member === 'writeString') {
            const { refusal } = answer(...([t, m, ...rest] as never[]));
            return new CallerRefusal({ ...refusal, handed: { ...refusal.handed, text: t } });
          }
          const want = written();
          if (typeof t !== 'string' || (want !== undefined && t !== want)) {
            return writeSyntax(m, 'the refusal was handed another text', undefined);
          }
          return answer(...([t, m, ...rest] as never[]));
        };
  }
  const library = build({ readRefusal, writeRefusal } as never);
  made.library = library;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(library)) {
    const member: unknown = Reflect.get(library, key);
    out[key] =
      typeof member === 'function'
        ? (...args: unknown[]): unknown => {
            made.member = key;
            made.args = args;
            return Reflect.apply(member, library, args) as unknown;
          }
        : member;
  }
  made.format = Object.freeze(out);
  return made.format;
}

// ── the library's refusals ──────────────────────────────────────────────────────────────────

type ErrorClass = abstract new (...args: never[]) => Error;

/** The error classes a format refuses with, by the kind of refusal each is. */
interface Classes {
  readonly syntax?: ErrorClass;
  readonly constraint?: ErrorClass;
  readonly unwritable?: ErrorClass;
  readonly limit?: ErrorClass;
  /**
   * The class of the library's own refusal an error of the format holds as its `cause`: a
   * network's `ADDRESS` the address's, a mailbox's `DOMAIN` and a host and port's host the host's.
   */
  readonly cause?: ErrorClass;
}

/**
 * The library's refusal or the reader's in what was thrown, of the error classes a format has: its
 * kind by its class, and every figure the error holds, its index, count and bound, passed on
 * wherever the property is present, so that one held where none is due fails the case.
 */
function refusalOf(classes: Classes): (thrown: unknown) => PortRefusal | undefined {
  const kinds: readonly (readonly [RefusalKind, ErrorClass | undefined])[] = [
    ['syntax', classes.syntax],
    ['constraint', classes.constraint],
    ['limit', classes.limit],
    ['unwritable', classes.unwritable],
  ];
  return (thrown) => {
    if (thrown instanceof CallerRefusal) return thrown.refusal;
    const kind = kinds.find(([, of]) => of !== undefined && thrown instanceof of)?.[0];
    if (kind === undefined) {
      // A cause, the library's own refusal, which the reader holds as it holds the error. Its
      // name is of its class, so that one thrown in place of the format's own fails its case.
      if (classes.cause === undefined || !(thrown instanceof classes.cause)) return undefined;
      const cause = thrown as Error & { readonly reason?: string };
      return {
        kind: 'syntax',
        name: `${cause.name} ${cause.reason ?? ''}`,
        ...refusalFigures(thrown),
      };
    }
    const held = thrown as {
      readonly reason?: string;
      readonly constraint?: string;
      readonly limit?: string;
    };
    const name =
      kind === 'constraint' ? held.constraint : kind === 'limit' ? held.limit : held.reason;
    return {
      kind,
      name: name ?? '',
      ...refusalFigures(thrown),
    };
  };
}

/**
 * `functions`, of a format that takes no caller's refusal: there is none to make of the reader's,
 * so that a format asked for of them is refused.
 */
function noCaller(asCaller: boolean, functions: object): object {
  if (asCaller) throw new TypeError('the format takes no caller refusal');
  return functions;
}

/**
 * The adapter's own object of the package's plain functions, a format of none: each member calls
 * its function through `recorded`, so that the reader holds it to be the package's export of its
 * name, but those named in `unexported`, which `src/` holds and the package does not export, and
 * which are called as they are.
 */
function plainFunctions(
  functions: object,
  unexported: readonly string[] = [],
): Readonly<Record<string, (...args: never[]) => unknown>> {
  const out: Record<string, (...args: never[]) => unknown> = {};
  for (const [name, fn] of Object.entries(functions) as [string, (...args: never[]) => unknown][]) {
    out[name] = unexported.includes(name) ? fn : (...args: never[]) => recorded(fn, ...args);
  }
  return Object.freeze(out);
}

// ── a case's options, as the library's ──────────────────────────────────────────────────────

function integer(options: Options, name: string): number | undefined {
  const held = options[name];
  if (held !== undefined && typeof held !== 'number') {
    throw new TypeError(`the option ${name} is no integer`);
  }
  return held;
}

function flag(options: Options, name: string): boolean | undefined {
  const held = options[name];
  if (held !== undefined && typeof held !== 'boolean') {
    throw new TypeError(`the option ${name} is no boolean`);
  }
  return held;
}

function strings(options: Options, name: string): readonly string[] | undefined {
  const held = options[name];
  if (held === undefined) return undefined;
  if (!Array.isArray(held) || !held.every((member) => typeof member === 'string')) {
    throw new TypeError(`the option ${name} is no array of texts`);
  }
  return held;
}

/** The read of `format` the adapter calls itself: a format's member, which is no export. */
function readOf<T>(format: {
  readonly read: (text: string, from?: number, to?: number) => T;
}): (text: string, from?: number, to?: number) => T {
  return (text, from, to) => (from === undefined ? format.read(text) : format.read(text, from, to));
}

// What a case asks of those functions, by its shape: each name the tally must hold of the case,
// and no other. A value a case states is made of its fields; a value read is stated as fields,
// of an accepted text, or of a text refused for a constraint on the value, read again. The reads
// of an option's networks, `parseIpv4Network` and `parseIpv6Network`, and the making of a
// network's value, `ipv4Network` and `ipv6Network`, are the exports `cidr4`'s and `cidr6`'s
// entries call, which the reader notes itself where it asks those entries and not where the
// adapter calls them, so no rule here names them.

/** Whether a case's text is refused for one of `constraints`, of which the value is read again. */
function refusedOf(c: HubCase, constraints?: readonly string[]): boolean {
  const constraint = c.refused?.constraint;
  return (
    c.input !== undefined &&
    constraint !== undefined &&
    (constraints === undefined || constraints.includes(constraint))
  );
}

/** What stating a host of `kind` as fields asks, of a value read or of one read again. */
function hostAsked(kind: string | undefined, read: boolean): readonly string[] {
  switch (kind) {
    case 'ipv4':
      return [ipv4AddressToBytes.name];
    case 'ipv6':
      return [ipv6AddressToBytes.name];
    case 'name':
      return read ? [hostNameAscii.name, isIdnHostName.name] : [hostNameAscii.name];
    default:
      return [];
  }
}

/** The kind of the host a case's fields state, of a host or of a host and port. */
function kindOf(fields: Json | undefined, ofPort: boolean): string | undefined {
  if (fields === undefined || !isFields(fields)) return undefined;
  const host = ofPort ? fields.host : fields;
  if (host === undefined || !isFields(host)) return undefined;
  return typeof host.kind === 'string' ? host.kind : undefined;
}

/** The library's option `name` of the case's `option`, where the case sets it. */
function set<V>(name: string, held: V | undefined): Record<string, V> {
  return held === undefined ? {} : { [name]: held };
}

/**
 * The networks an option lists: one holding a `:` is IPv6's, as the README says, and any other
 * IPv4's. A network of the other family is given to the factory as it stands, which refuses it.
 */
function networks(options: Options, name: string): readonly CidrNetwork[] | undefined {
  return strings(options, name)?.map((text) =>
    text.includes(':') ? recorded(parseIpv6Network, text) : recorded(parseIpv4Network, text),
  );
}

/** An address format's options, its lists of whichever family the case writes them in. */
function addressOptions(options: Options = {}): Record<string, unknown> {
  return {
    ...set('within', networks(options, 'within')),
    ...set('excluding', networks(options, 'excluding')),
  };
}

function networkOptions(options: Options = {}): Record<string, unknown> {
  return {
    ...set('minPrefix', integer(options, 'min_prefix')),
    ...set('maxPrefix', integer(options, 'max_prefix')),
    ...addressOptions(options),
  };
}

function lengths(options: Options): Record<string, number> {
  return {
    ...set('minLength', integer(options, 'min_length')),
    ...set('maxLength', integer(options, 'max_length')),
  };
}

function hostNameOptions(options: Options = {}): Record<string, boolean> {
  return set('refuseIdn', flag(options, 'refuse_idn'));
}

function hostPortOptions(options: Options = {}): Record<string, unknown> {
  return {
    ...set('refuseIdn', flag(options, 'refuse_idn')),
    ...set('refuseNoPort', flag(options, 'refuse_no_port')),
    ...set('minPort', integer(options, 'min_port')),
    ...set('maxPort', integer(options, 'max_port')),
  };
}

function mailboxOptions(options: Options = {}): Record<string, unknown> {
  return {
    ...lengths(options),
    ...set('allowDotAtomDomain', flag(options, 'allow_dot_atom_domain')),
    ...set('allowInternationalized', flag(options, 'allow_internationalized')),
  };
}

function referenceOptions(uri: boolean, options: Options = {}): IriFormatOptions {
  return {
    ...(uri ? { grammar: 'URI' as const } : {}),
    ...lengths(options),
    ...set('refuseRelative', flag(options, 'refuse_relative')),
    ...set('schemes', strings(options, 'schemes')),
    ...set('refuseFragment', flag(options, 'refuse_fragment')),
  };
}

function uriTemplateOptions(options: Options = {}): Record<string, number> {
  return { ...lengths(options), ...set('maxLevel', integer(options, 'max_level')) };
}

// ── values, as a case states them ───────────────────────────────────────────────────────────

/** The octets of `bits`, an unsigned integer `width` octets wide. */
function bitsOctets(bits: number | bigint, width: number): Uint8Array {
  const out = new Uint8Array(width);
  let rest = BigInt(bits);
  for (let i = width - 1; i >= 0; i--) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

/** The unsigned integer of `octets`. */
function octetsBits(octets: Uint8Array): bigint {
  let bits = 0n;
  for (const octet of octets) bits = (bits << 8n) | BigInt(octet);
  return bits;
}

function fieldsOf(value: Json): Fields {
  if (!isFields(value)) throw new TypeError('the value is no object of fields');
  return value;
}

function text(fields: Fields, name: string): string {
  const held = fields[name];
  if (typeof held !== 'string') throw new TypeError(`the field ${name} is no text`);
  return held;
}

function digits(value: Json): Uint8Array {
  if (typeof value !== 'string') throw new TypeError('the value is no text of base16 digits');
  return octetsOf(value);
}

function number(fields: Fields, name: string): number {
  const held = fields[name];
  if (typeof held !== 'number') throw new TypeError(`the field ${name} is no integer`);
  return held;
}

function port(fields: Fields): number | undefined {
  return fields.port === undefined ? undefined : number(fields, 'port');
}

const same = (answer: unknown): Json => answer as Json;
const asGiven = (_accepted: Json, given: string): Json => given;

/** The reads of every format of a text, `value` the value function its value reads are handed. */
function reads(value: unknown): readonly ReadEntry[] {
  return [
    { name: 'read', kind: 'raising' },
    { name: 'tryRead', kind: 'quiet' },
    { name: 'isValid', kind: 'whether' },
    { name: 'readValue', kind: 'raising', extra: [value], answer: same },
    { name: 'tryReadValue', kind: 'quiet', extra: [value], answer: same },
    { name: 'readString', kind: 'raising', answer: same, expected: asGiven },
    { name: 'tryReadString', kind: 'quiet', answer: same, expected: asGiven },
  ];
}

/** The write of a value, and the write by parts where `parts` makes them, and their checks. */
function writes(parts?: (fields: Json) => readonly unknown[] | undefined): WriteEntry[] {
  return [
    { name: 'write', check: 'isWritable', args: (_fields, held) => [held] },
    ...(parts === undefined
      ? []
      : [
          {
            name: 'writeParts',
            check: 'isWritableParts',
            args: (fields: Json) => parts(fields),
          },
        ]),
  ];
}

const WRITE_TEXT = { name: 'writeString', check: 'isWritableString' } as const;

/**
 * A character that continues every format's grammar, on either side of a range, and before it a
 * character beyond U+FFFF, two UTF-16 units, so that an index counted from the range's start, or
 * in code points, fails.
 */
const AROUND = { before: '\u{1F600}0', after: '0' } as const;

/** A format's `max_length`, which it holds in its `options` as `maxLength`. */
const HELD_LENGTH = (format: object): number | undefined => {
  const options: unknown = Reflect.get(format, 'options');
  const held: unknown =
    typeof options === 'object' && options !== null ? Reflect.get(options, 'maxLength') : undefined;
  return typeof held === 'number' ? held : undefined;
};

/** Why a format of no length leaves its `options` unasked. */
const OPTIONS_HELD = 'the options the format was made with, which every read is held to';

/** Why an EUI format leaves its `options` unasked: its width alone, which a test holds. */
const EUI_OPTIONS_HELD =
  "its width, which every read is held to and the port's test of the adapter holds";

// ── addresses and networks ──────────────────────────────────────────────────────────────────

/** An address family's functions, the two alike but for their types. */
interface Family {
  readonly width: number;
  readonly bits: (octets: Uint8Array) => number | bigint;
  readonly toBytes: (address: never) => Uint8Array;
  readonly fromBytes: (octets: Uint8Array) => Ipv4Address | Ipv6Address;
  readonly network: (prefix: never, prefixLength: number) => CidrNetwork;
  /** The names the tally holds of those three. */
  readonly named: {
    readonly toBytes: string;
    readonly fromBytes: string;
    readonly network: string;
  };
}

const IPV4: Family = {
  width: 4,
  bits: (octets) => Number(octetsBits(octets)),
  toBytes: (address) => recorded(ipv4AddressToBytes, address),
  fromBytes: (octets) => recorded(ipv4AddressFromBytes, octets),
  network: (prefix, length) => recorded(ipv4Network, prefix, length),
  named: {
    toBytes: ipv4AddressToBytes.name,
    fromBytes: ipv4AddressFromBytes.name,
    network: ipv4Network.name,
  },
};

const IPV6: Family = {
  width: 16,
  bits: octetsBits,
  toBytes: (address) => recorded(ipv6AddressToBytes, address),
  fromBytes: (octets) => recorded(ipv6AddressFromBytes, octets),
  network: (prefix, length) => recorded(ipv6Network, prefix, length),
  named: {
    toBytes: ipv6AddressToBytes.name,
    fromBytes: ipv6AddressFromBytes.name,
    network: ipv6Network.name,
  },
};

function addressFields(family: Family, held: unknown): Json {
  return base16(family.toBytes(held as never));
}

function address(
  family: Family,
  factory: typeof ipv4AddressFormat | typeof ipv6AddressFormat,
  standard: object,
  standardName: string,
  violations: typeof ipv4AddressOptionViolations | typeof ipv6AddressOptionViolations,
  names: readonly string[],
): FormatAdapter {
  const make = factory as (options: Record<string, unknown>) => object;
  const judge = violations as (options: Record<string, unknown>) => readonly unknown[];
  return {
    listing: ADDRESS_LISTING(names),
    factory: factory.name,
    make: (options, asCaller) =>
      callerMade(asCaller, READ.address, WRITE.address, standard, (given) =>
        recorded(make, { ...addressOptions(options), ...given }),
      ),
    standard: { name: standardName, format: standard },
    optionsRefusal: RangeError,
    violations: {
      name: violations.name,
      refuses: (options) => recorded(judge, addressOptions(options)).length > 0,
    },
    reads: reads((bits: number | bigint) => base16(bitsOctets(bits, family.width))),
    writes: writes((fields) => [family.bits(digits(fields))]),
    writeText: WRITE_TEXT,
    refusal: refusalOf({
      syntax: InternetAddressSyntaxError,
      constraint: InternetAddressConstraintError,
    }),
    value: (fields) => family.fromBytes(digits(fields)),
    valueFields: (held) => addressFields(family, held),
    around: AROUND,
    unasked: { options: OPTIONS_HELD },
    readsOctets: false,
    moreRequired: (c) => [
      ...(c.value !== undefined
        ? [family.named.fromBytes]
        : c.accepted !== undefined || refusedOf(c)
          ? [family.named.toBytes]
          : []),
    ],
  };
}

/** A network as a case states one: the address as written, host bits kept, and its length. */
function networkFields(family: Family, held: unknown): Json {
  const network = held as CidrNetwork;
  return {
    address: base16(family.toBytes(recorded(networkPrefix, network) as never)),
    prefix_length: recorded(networkPrefixLength, network),
  };
}

/** What stating a network as fields asks. */
const NETWORK_FIELDS_ASKED = (family: Family): readonly string[] => [
  family.named.toBytes,
  networkPrefix.name,
  networkPrefixLength.name,
];

/** The constraints on a network's value, of which a refused text is read again. */
const VALUE_NETWORK_CONSTRAINTS = ['within', 'excluding', 'min_prefix', 'max_prefix'];

/** The network a case's fields state, host bits and all. */
function networkOf(family: Family, fields: Fields): CidrNetwork {
  return family.network(
    family.fromBytes(octetsOf(text(fields, 'address'))) as never,
    number(fields, 'prefix_length'),
  );
}

/** The parts of a network a case's fields state: its address's bits and its prefix length. */
function networkParts(family: Family, fields: Fields): readonly unknown[] {
  return [family.bits(octetsOf(text(fields, 'address'))), number(fields, 'prefix_length')];
}

/**
 * A network of the plain reads, `cidr4` or `cidr6`, which keep host bits and take no option: three
 * functions, and its write, the value itself, made by `ipv4Network` or `ipv6Network`.
 */
function plainNetwork(family: Family, functions: Record<string, unknown>): FormatAdapter {
  const plain = plainFunctions(functions);
  const [parse, tryParse, isValid, network] = Object.keys(functions) as [
    string,
    string,
    string,
    string,
  ];
  return {
    listing: CIDR_LISTING,
    factory: network,
    factoryExported: false,
    make: (_options, asCaller) => noCaller(asCaller, plain),
    callerRefusals: false,
    optionsRefusal: RangeError,
    reads: [
      { name: parse, kind: 'raising', ranged: false, exported: parse },
      { name: tryParse, kind: 'quiet', ranged: false, exported: tryParse },
      { name: isValid, kind: 'whether', ranged: false, exported: isValid },
    ],
    writes: [
      {
        name: network,
        exported: network,
        args: (fields) => {
          const held = fieldsOf(fields);
          return [family.fromBytes(octetsOf(text(held, 'address'))), number(held, 'prefix_length')];
        },
      },
    ],
    refusal: refusalOf({ syntax: CidrSyntaxError, cause: InternetAddressSyntaxError }),
    value: (fields) => networkOf(family, fieldsOf(fields)),
    valueFields: (held) => networkFields(family, held),
    around: AROUND,
    readsOctets: false,
    moreRequired: (c) =>
      c.value !== undefined
        ? [family.named.fromBytes]
        : c.accepted !== undefined
          ? [family.named.fromBytes, ...NETWORK_FIELDS_ASKED(family)]
          : [],
  };
}

function network(
  family: Family,
  factory: typeof ipv4NetworkFormat | typeof ipv6NetworkFormat,
  standard: object,
  standardName: string,
  violations: typeof ipv4NetworkOptionViolations | typeof ipv6NetworkOptionViolations,
): FormatAdapter {
  const make = factory as (options: Record<string, unknown>) => object;
  const judge = violations as (options: Record<string, unknown>) => readonly unknown[];
  return {
    listing: NETWORK_LISTING,
    factory: factory.name,
    make: (options, asCaller) =>
      callerMade(asCaller, READ.network, WRITE.network, standard, (given) =>
        recorded(make, { ...networkOptions(options), ...given }),
      ),
    standard: { name: standardName, format: standard },
    optionsRefusal: RangeError,
    violations: {
      name: violations.name,
      refuses: (options) => recorded(judge, networkOptions(options)).length > 0,
    },
    reads: reads((bits: number | bigint, prefixLength: number) => ({
      address: base16(bitsOctets(bits, family.width)),
      prefix_length: prefixLength,
    })),
    writes: writes((fields) => networkParts(family, fieldsOf(fields))),
    writeText: WRITE_TEXT,
    refusal: refusalOf({
      syntax: CidrSyntaxError,
      constraint: CidrConstraintError,
      unwritable: InternetTextError,
      cause: InternetAddressSyntaxError,
    }),
    value: (fields) => networkOf(family, fieldsOf(fields)),
    valueFields: (held) => networkFields(family, held),
    // The bounds of a prefix hold no default: an unset one admits every length.
    around: AROUND,
    unasked: { options: OPTIONS_HELD },
    readsOctets: false,
    moreRequired: (c) => [
      ...(c.value !== undefined
        ? [family.named.fromBytes]
        : c.accepted !== undefined || refusedOf(c, VALUE_NETWORK_CONSTRAINTS)
          ? NETWORK_FIELDS_ASKED(family)
          : []),
    ],
  };
}

// ── EUIs ────────────────────────────────────────────────────────────────────────────────────

function eui(width: 'EUI_48' | 'EUI_64'): FormatAdapter {
  const octets = width === 'EUI_48' ? 6 : 8;
  const euiStandard = width === 'EUI_48' ? STANDARD_EUI_FORMAT : euiFormat({ width });
  return {
    listing: EUI_LISTING,
    factory: euiFormat.name,
    make: (_options, asCaller) =>
      callerMade(asCaller, READ.eui, WRITE.eui, euiStandard, (given) =>
        recorded(euiFormat, { ...(width === 'EUI_64' ? { width } : {}), ...given }),
      ),
    ...(width === 'EUI_48'
      ? { standard: { name: 'STANDARD_EUI_FORMAT', format: STANDARD_EUI_FORMAT } }
      : {}),
    optionsRefusal: RangeError,
    reads: reads((bits: bigint) => base16(bitsOctets(bits, octets))),
    writes: writes((fields) => [octetsBits(digits(fields))]),
    writeText: WRITE_TEXT,
    refusal: refusalOf({ syntax: MacAddressSyntaxError, unwritable: InternetTextError }),
    value: (fields) => digits(fields),
    valueFields: (held) => base16(held as Uint8Array),
    around: AROUND,
    unasked: { options: EUI_OPTIONS_HELD },
    readsOctets: false,
  };
}

// ── host names, hosts, and hosts with a port ────────────────────────────────────────────────

/** A host name as a case states one: its A-labels, and its U-labels, which is the name. */
function nameFields(name: HostName): Fields {
  return { ascii: recorded(hostNameAscii, name), unicode: name };
}

/**
 * A name's parts as a value function is handed them, as the case states the name: its range read
 * by the standard format, and whether it is internationalized, which it is held to.
 */
const STANDARD_NAME_READ = readOf(STANDARD_HOST_NAME_FORMAT);

function nameHanded(given: string, from: number, to: number, idn: boolean): Json {
  const name = STANDARD_NAME_READ(given, from, to);
  return idn === recorded(isIdnHostName, name)
    ? nameFields(name)
    : `a name handed idn ${String(idn)}, and isIdnHostName answers ${String(!idn)}`;
}

function hostFields(host: Host): Fields {
  switch (recorded(hostKind, host)) {
    case 'IPV4':
      return { kind: 'ipv4', octets: base16(recorded(ipv4AddressToBytes, host as Ipv4Address)) };
    case 'IPV6':
      return { kind: 'ipv6', octets: base16(recorded(ipv6AddressToBytes, host as Ipv6Address)) };
    case 'HOST_NAME':
      return { kind: 'name', ...nameFields(host as HostName) };
  }
}

/** The host a case's fields state. */
function hostOf(fields: Fields): Host {
  switch (fields.kind) {
    case 'ipv4':
      return recorded(ipv4AddressFromBytes, octetsOf(text(fields, 'octets')));
    case 'ipv6':
      return recorded(ipv6AddressFromBytes, octetsOf(text(fields, 'octets')));
    case 'name':
      return text(fields, 'unicode') as HostName;
    default:
      throw new TypeError('the host is of no kind');
  }
}

/** The bits of a host a case's fields state, where it is an address of `kind`. */
function hostBits(fields: Fields, kind: 'ipv4' | 'ipv6'): number | bigint | undefined {
  if (fields.kind !== kind) return undefined;
  const bits = octetsBits(octetsOf(text(fields, 'octets')));
  return kind === 'ipv4' ? Number(bits) : bits;
}

const HOST_HANDED: HostValue<Json> = {
  name: (given, from, to, idn) => ({
    kind: 'name',
    ...(nameHanded(given, from, to, idn) as Fields),
  }),
  ipv4: (bits) => ({ kind: 'ipv4', octets: base16(bitsOctets(bits, 4)) }),
  ipv6: (bits) => ({ kind: 'ipv6', octets: base16(bitsOctets(bits, 16)) }),
};

/** A host's writes of its parts, each of the host of its kind alone. */
function hostPartWrites(port: (fields: Fields) => readonly unknown[]): WriteEntry[] {
  const of =
    (kind: 'ipv4' | 'ipv6') =>
    (fields: Json): readonly unknown[] | undefined => {
      const held = fieldsOf(fields);
      const host = port === NO_PORT ? held : fieldsOf(held.host ?? 'no host');
      const bits = hostBits(host, kind);
      return bits === undefined ? undefined : [bits, ...port(held)];
    };
  return [
    { name: 'writeIpv4', check: 'isWritableIpv4', args: of('ipv4') },
    { name: 'writeIpv6', check: 'isWritableIpv6', args: of('ipv6') },
  ];
}

const NO_PORT = (): readonly unknown[] => [];

/** What making a host of a case's fields of `kind` asks. */
function HOST_OF_ASKED(kind: string | undefined): readonly string[] {
  return kind === 'ipv4'
    ? [ipv4AddressFromBytes.name]
    : kind === 'ipv6'
      ? [ipv6AddressFromBytes.name]
      : [];
}

/** What stating a host and port as fields asks, beside its host's. */
const HOST_PORT_FIELDS_ASKED = [hostKind.name, hostPortHost.name, hostPortPort.name];

function hostPortFields(value: HostPort): Fields {
  const held = recorded(hostPortPort, value);
  return { host: hostFields(recorded(hostPortHost, value)), ...set('port', held) };
}

const HOST_PORT_HANDED: HostPortValue<Json> = {
  name: (given, from, to, idn, held) => ({
    host: { kind: 'name', ...(nameHanded(given, from, to, idn) as Fields) },
    ...set('port', held),
  }),
  ipv4: (bits, held) => ({
    host: { kind: 'ipv4', octets: base16(bitsOctets(bits, 4)) },
    ...set('port', held),
  }),
  ipv6: (bits, held) => ({
    host: { kind: 'ipv6', octets: base16(bitsOctets(bits, 16)) },
    ...set('port', held),
  }),
};

const HOST_NAME: FormatAdapter = {
  listing: {
    options: ['refuse_idn'],
    reasons: reasons(HOST_NAME_REASONS, ['NAME_TOO_LONG']),
    constraints: [],
    writes: true,
    writesValue: true,
  },
  factory: hostNameFormat.name,
  make: (options, asCaller) =>
    callerMade(asCaller, READ.hostName, WRITE.hostName, STANDARD_HOST_NAME_FORMAT, (given) =>
      recorded(hostNameFormat, { ...hostNameOptions(options), ...given }),
    ),
  standard: { name: 'STANDARD_HOST_NAME_FORMAT', format: STANDARD_HOST_NAME_FORMAT },
  optionsRefusal: RangeError,
  reads: reads(nameHanded),
  writes: writes(),
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: HostSyntaxError }),
  value: (fields) => text(fieldsOf(fields), 'unicode'),
  valueFields: (held) => nameFields(held as HostName),
  around: AROUND,
  unasked: { options: OPTIONS_HELD },
  readsOctets: false,
  moreRequired: (c) =>
    c.value !== undefined
      ? []
      : c.accepted !== undefined
        ? hostAsked('name', true)
        : refusedOf(c)
          ? hostAsked('name', false)
          : [],
};

const HOST: FormatAdapter = {
  listing: {
    options: [],
    reasons: reasons(
      [...HOST_NAME_REASONS, 'ZONE_IDENTIFIER', 'NOT_IPV6', 'NOT_IPV4'],
      ['NAME_TOO_LONG'],
    ),
    constraints: [],
    writes: true,
    writesValue: false,
  },
  factory: hostFormat.name,
  make: (_options, asCaller) =>
    callerMade(asCaller, READ.host, WRITE.host, STANDARD_HOST_FORMAT, (given) =>
      recorded(hostFormat, given),
    ),
  standard: { name: 'STANDARD_HOST_FORMAT', format: STANDARD_HOST_FORMAT },
  optionsRefusal: RangeError,
  reads: reads(HOST_HANDED),
  writes: [...writes(), ...hostPartWrites(NO_PORT)],
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: HostSyntaxError }),
  value: (fields) => hostOf(fieldsOf(fields)),
  valueFields: (held) => hostFields(held as Host),
  around: AROUND,
  unasked: { options: OPTIONS_HELD },
  readsOctets: false,
  moreRequired: (c) =>
    c.value !== undefined
      ? HOST_OF_ASKED(kindOf(c.value, false))
      : c.accepted !== undefined
        ? [hostKind.name, ...hostAsked(kindOf(c.accepted, false), true)]
        : [],
};

const HOST_PORT: FormatAdapter = {
  listing: {
    options: HOST_PORT_OPTIONS,
    reasons: reasons(
      [
        'UNCLOSED_IP_LITERAL',
        'AFTER_IP_LITERAL',
        'UNBRACKETED_IPV6',
        'HOST',
        'HOST_TOO_LONG',
        'MISSING_PORT',
        'PORT',
        'PORT_RANGE',
      ],
      ['HOST_TOO_LONG'],
    ),
    constraints: HOST_PORT_BOUNDS,
    writes: true,
    writesValue: true,
  },
  factory: hostPortFormat.name,
  make: (options, asCaller) =>
    callerMade(asCaller, READ.hostPort, WRITE.hostPort, STANDARD_HOST_PORT_FORMAT, (given) =>
      recorded(hostPortFormat, {
        ...hostPortOptions(options),
        ...given,
      }),
    ),
  standard: { name: 'STANDARD_HOST_PORT_FORMAT', format: STANDARD_HOST_PORT_FORMAT },
  optionsRefusal: RangeError,
  violations: {
    name: hostPortOptionViolations.name,
    refuses: (options) => recorded(hostPortOptionViolations, hostPortOptions(options)).length > 0,
  },
  reads: reads(HOST_PORT_HANDED),
  writes: [...writes(), ...hostPartWrites((fields) => [port(fields)])],
  writeText: WRITE_TEXT,
  refusal: refusalOf({
    syntax: HostPortSyntaxError,
    constraint: HostPortConstraintError,
    unwritable: InternetTextError,
    cause: HostSyntaxError,
  }),
  value: (fields) => {
    const held = fieldsOf(fields);
    return recorded(hostPort, hostOf(fieldsOf(held.host ?? 'no host')), port(held));
  },
  valueFields: (held) => hostPortFields(held as HostPort),
  around: AROUND,
  unasked: { options: OPTIONS_HELD },
  moreRequired: (c, again) =>
    c.value !== undefined
      ? [hostPort.name, ...HOST_OF_ASKED(kindOf(c.value, true))]
      : c.accepted !== undefined
        ? [...HOST_PORT_FIELDS_ASKED, ...hostAsked(kindOf(c.accepted, true), true)]
        : refusedOf(c)
          ? [...HOST_PORT_FIELDS_ASKED, ...hostAsked(kindOf(again, true), false)]
          : [],
  readsOctets: false,
};

// ── the formats whose value is its text ─────────────────────────────────────────────────────

/**
 * The value of a format whose value holds its text: of a text, the value the format's widest read
 * gives, which throws where no value of the type holds the text; of a value a read answered, as a
 * case's `accepted` states it, that value, whose writes the reader asks of the value read.
 */
function textValue(widest: (text: string) => unknown): (fields: Json) => unknown {
  return (fields) => (typeof fields === 'string' ? widest(fields) : fields);
}

/** The widest read of a mailbox, which gives the value of every text the type holds. */
const WIDEST_MAILBOX = readOf(
  mailboxFormat({ allowDotAtomDomain: true, allowInternationalized: true, maxLength: 8192 }),
);

function mailboxFields(mailbox: Mailbox): Fields {
  return {
    domain: recorded(mailboxDomain, mailbox),
    local_part: recorded(mailboxLocalPart, mailbox),
  };
}

const MAILBOX: FormatAdapter = {
  listing: {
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
    writesValue: false,
    writesByText: true,
  },
  factory: mailboxFormat.name,
  make: (options, asCaller) =>
    callerMade(asCaller, READ.mailbox, WRITE.mailbox, STANDARD_MAILBOX_FORMAT, (given) =>
      recorded(mailboxFormat, {
        ...mailboxOptions(options),
        ...given,
      }),
    ),
  standard: { name: 'STANDARD_MAILBOX_FORMAT', format: STANDARD_MAILBOX_FORMAT },
  optionsRefusal: RangeError,
  reads: reads((given: string, from: number, to: number, at: number) => ({
    domain: given.slice(at + 1, to),
    local_part: given.slice(from, at),
  })),
  writes: writes(),
  writeText: WRITE_TEXT,
  refusal: refusalOf({
    syntax: MailboxSyntaxError,
    constraint: MailboxConstraintError,
    cause: HostSyntaxError,
  }),
  value: textValue(WIDEST_MAILBOX),
  valueFields: (held) => mailboxFields(held as Mailbox),
  around: AROUND,
  heldLength: HELD_LENGTH,
  readsOctets: false,
  moreRequired: (c) =>
    c.accepted !== undefined ? [mailboxDomain.name, mailboxLocalPart.name] : [],
};

const HOST_KINDS = {
  REG_NAME: 'reg-name',
  IPV4: 'ipv4',
  IPV6: 'ipv6',
  IP_FUTURE: 'ip-future',
} as const;

/** A reference's components, as a case states them. */
function referenceFields(iri: Iri): Fields {
  const { scheme, authority, path, query, fragment } = recorded(iriComponents, iri);
  return {
    ...set('scheme', scheme),
    ...set('userinfo', authority?.userinfo),
    ...(authority === undefined
      ? {}
      : { host: authority.host.text, host_kind: HOST_KINDS[authority.host.kind] }),
    ...set('port', authority?.port),
    path,
    ...set('query', query),
    ...set('fragment', fragment),
    relative: recorded(isRelativeIri, iri),
  };
}

/** What stating a reference as fields asks. */
const REFERENCE_FIELDS_ASKED = [iriComponents.name, isRelativeIri.name];

/** The constraints on a reference's value, of which a refused text is read again. */
const VALUE_REFERENCE_CONSTRAINTS = ['schemes'];

/** The components of a reference as its value function is handed them, as a case states them. */
const REFERENCE_HANDED: IriValue<Json> = (
  given,
  from,
  to,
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
  // A component the reference lacks has no position: `undefined`, and never -1.
  const positions = [schemeEnd, userinfoEnd, hostFrom, hostTo, portAt, queryAt, fragmentAt];
  if (positions.some((at) => at !== undefined && (!Number.isInteger(at) || at < 0))) {
    return `a position was handed that is no index: ${JSON.stringify(positions)}`;
  }
  const pathTo = queryAt ?? fragmentAt ?? to;
  const authorityFrom = (schemeEnd === undefined ? from : schemeEnd + 1) + 2;
  return {
    ...(schemeEnd === undefined ? {} : { scheme: given.slice(from, schemeEnd) }),
    ...(userinfoEnd === undefined ? {} : { userinfo: given.slice(authorityFrom, userinfoEnd) }),
    ...(hostFrom !== undefined && kind !== undefined
      ? { host: given.slice(hostFrom, hostTo), host_kind: HOST_KINDS[kind] }
      : {}),
    ...(portAt === undefined ? {} : { port: given.slice(portAt + 1, pathFrom) }),
    path: given.slice(pathFrom, pathTo),
    ...(queryAt === undefined ? {} : { query: given.slice(queryAt + 1, fragmentAt ?? to) }),
    ...(fragmentAt === undefined ? {} : { fragment: given.slice(fragmentAt + 1, to) }),
    relative: schemeEnd === undefined,
  };
};

/** The widest read of an IRI reference, which gives the value of every text the type holds. */
const WIDEST_IRI = readOf(iriFormat({ maxLength: 65_536 }));

function reference(uri: boolean): FormatAdapter {
  const [standardName, standard] = uri
    ? ['STANDARD_URI_FORMAT', STANDARD_URI_FORMAT]
    : ['STANDARD_IRI_FORMAT', STANDARD_IRI_FORMAT];
  return {
    listing: REFERENCE_LISTING,
    factory: iriFormat.name,
    make: (options, asCaller) =>
      callerMade(asCaller, READ.iri, WRITE.iri, standard, (given) =>
        recorded(iriFormat, { ...referenceOptions(uri, options), ...given }),
      ),
    standard: { name: standardName, format: standard },
    optionsRefusal: RangeError,
    violations: {
      name: iriOptionViolations.name,
      refuses: (options) =>
        recorded(iriOptionViolations, referenceOptions(uri, options)).length > 0,
    },
    reads: reads(REFERENCE_HANDED),
    writes: writes(),
    writeText: WRITE_TEXT,
    refusal: refusalOf({ syntax: IriSyntaxError, constraint: IriConstraintError }),
    value: textValue(WIDEST_IRI),
    valueFields: (held) => referenceFields(held as Iri),
    around: AROUND,
    heldLength: HELD_LENGTH,
    readsOctets: false,
    moreRequired: (c) =>
      c.accepted !== undefined
        ? REFERENCE_FIELDS_ASKED
        : refusedOf(c, VALUE_REFERENCE_CONSTRAINTS)
          ? REFERENCE_FIELDS_ASKED
          : [],
  };
}

/** The widest read of a URI Template, which gives the value of every text the type holds. */
const WIDEST_TEMPLATE = readOf(uriTemplateFormat({ maxLength: 65_536 }));

function templateFields(template: UriTemplate): Fields {
  return { level: template.level, variables: [...template.variables] };
}

const URI_TEMPLATE: FormatAdapter = {
  listing: {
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
    writesValue: false,
    writesByText: true,
  },
  factory: uriTemplateFormat.name,
  make: (options, asCaller) =>
    callerMade(
      asCaller,
      READ.uriTemplate,
      WRITE.uriTemplate,
      STANDARD_URI_TEMPLATE_FORMAT,
      (given) =>
        recorded(uriTemplateFormat, {
          ...uriTemplateOptions(options),
          ...given,
        }),
    ),
  standard: { name: 'STANDARD_URI_TEMPLATE_FORMAT', format: STANDARD_URI_TEMPLATE_FORMAT },
  optionsRefusal: RangeError,
  violations: {
    name: uriTemplateOptionViolations.name,
    refuses: (options) =>
      recorded(uriTemplateOptionViolations, uriTemplateOptions(options)).length > 0,
  },
  reads: reads((given: string, from: number, to: number, level: number) => ({
    level,
    variables: [...WIDEST_TEMPLATE(given, from, to).variables],
  })),
  writes: writes(),
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: UriTemplateSyntaxError, constraint: UriTemplateConstraintError }),
  value: textValue(WIDEST_TEMPLATE),
  valueFields: (held) => templateFields(held as UriTemplate),
  around: AROUND,
  heldLength: HELD_LENGTH,
  readsOctets: false,
};

// ── Punycode, and the expansion of a template ───────────────────────────────────────────────

/** A Punycode refusal answered as data, as the port's refusal of a read. */
function punycodeAnswer(answer: object): PortRefusal | undefined {
  const held = answer as PunycodeRefusal;
  if ('limit' in held) {
    return { kind: 'limit', name: held.limit, index: held.index, bound: held.bound };
  }
  return { kind: 'syntax', name: held.reason, index: held.index };
}

/**
 * Punycode, which has no format: its three reads, which take no range, and its two writes, which
 * answer `undefined` where they refuse and throw why.
 */
export const PUNYCODE_FUNCTIONS = {
  parsePunycode,
  decodePunycode,
  punycodeRefusal,
  encodePunycode,
  writePunycode,
} as const;

/** The bound of Punycode's limit `TOO_LONG`, as the README's list of limits states it. */
const PUNYCODE_BOUND = 256;

const PUNYCODE_ERRORS = refusalOf({
  syntax: PunycodeSyntaxError,
  limit: PunycodeLimitError,
  unwritable: InternetTextError,
});

/**
 * A Punycode refusal thrown. The README gives a writer's reason, `TOO_LONG` of a write among them,
 * with the port's refusal for a value it cannot write, which the hub's `docs/surface.md` names for
 * Punycode: a `PunycodeLimitError` of a text written, which has no index, as a read's has 0. So a
 * limit error with no index is that refusal, and one with an index the limit refusal of a read.
 * The reader compares no figure of a refusal for a value the form cannot write, so the bound of a
 * write's is held here to the one {@link PUNYCODE_BOUND} states: of another, it is a limit refusal
 * of a write, which fails the case.
 */
function punycodeErrorOf(thrown: unknown): PortRefusal | undefined {
  if (
    thrown instanceof PunycodeLimitError &&
    !('index' in thrown) &&
    thrown.bound === PUNYCODE_BOUND
  ) {
    return { kind: 'unwritable', name: thrown.limit, ...refusalFigures(thrown) };
  }
  return PUNYCODE_ERRORS(thrown);
}

/** The adapter of Punycode, whose functions are `functions`: the library's, or a test's planted. */
export function punycode(functions: object = PUNYCODE_FUNCTIONS): FormatAdapter {
  const made = plainFunctions(functions);
  const one = (fields: Json): readonly unknown[] => {
    if (typeof fields !== 'string') throw new TypeError('the value is no text');
    return [fields];
  };
  return {
    listing: {
      options: [],
      reasons: reasons(['TOO_LONG', 'NOT_BASIC', 'DIGIT', 'TRUNCATED', 'OVERFLOW', 'CODE_POINT']),
      constraints: [],
      writes: true,
      writesValue: true,
    },
    // Punycode has no factory: its read of a text stands for one, as the export it is.
    factory: 'parsePunycode',
    factoryExported: false,
    make: (_options, asCaller) => noCaller(asCaller, made),
    callerRefusals: false,
    optionsRefusal: RangeError,
    reads: [
      { name: 'parsePunycode', kind: 'raising', ranged: false, exported: 'parsePunycode' },
      { name: 'decodePunycode', kind: 'quiet', ranged: false, exported: 'decodePunycode' },
      {
        name: 'punycodeRefusal',
        kind: 'refusal',
        ranged: false,
        refusal: punycodeAnswer,
        exported: 'punycodeRefusal',
      },
    ],
    writes: [
      { name: 'encodePunycode', kind: 'quiet', args: one, exported: 'encodePunycode' },
      { name: 'writePunycode', kind: 'raising', args: one, exported: 'writePunycode' },
    ],
    refusal: punycodeErrorOf,
    around: AROUND,
    readsOctets: false,
  };
}

/**
 * A variable's value as the README writes one: a text, an array of texts for a list, or an array
 * of pairs of texts for a map, in the order it expands in. `[]` is an empty list.
 */
function variableValue(raw: Json): UriTemplateValue {
  if (typeof raw === 'string') return raw;
  if (!Array.isArray(raw)) throw new TypeError('a variable is neither a text nor an array');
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
      throw new TypeError('a variable is neither a list of texts nor a map of pairs of texts');
    }
    pairs.push([member[0], member[1]]);
  }
  return new Map(pairs);
}

/** An expansion's template, read as `uri-template` reads it with no option, and its variables. */
interface Expansion {
  readonly template: UriTemplate;
  readonly variables: ReadonlyMap<string, UriTemplateValue>;
}

const STANDARD_TEMPLATE_READ = readOf(STANDARD_URI_TEMPLATE_FORMAT);

/**
 * The expansion the reader asks: `expandUriTemplate(template, variables)`, the form with no
 * format, which takes no caller's refusal. The form with a format is set aside, beside
 * {@link EXPORTS}.
 */
const EXPANSION_FUNCTIONS = plainFunctions({ expandUriTemplate });

const EXPANSION: FormatAdapter = {
  listing: {
    options: [],
    reasons: {},
    constraints: [],
    writes: false,
    writesValue: true,
    readsText: false,
  },
  factory: 'expandUriTemplate',
  factoryExported: false,
  make: (_options, asCaller) => noCaller(asCaller, EXPANSION_FUNCTIONS),
  callerRefusals: false,
  optionsRefusal: RangeError,
  reads: [],
  writes: [
    {
      name: 'expandUriTemplate',
      exported: 'expandUriTemplate',
      args: (_fields, held) => {
        const { template, variables } = held as Expansion;
        return [template, variables];
      },
    },
  ],
  refusal: refusalOf({ unwritable: UriTemplateExpansionError }),
  value: (fields): Expansion => {
    const held = fieldsOf(fields);
    const variables = fieldsOf(held.variables ?? 'no variables');
    return {
      template: STANDARD_TEMPLATE_READ(text(held, 'template')),
      variables: new Map(
        Object.entries(variables).map(([name, raw]) => [name, variableValue(raw)] as const),
      ),
    };
  },
  around: AROUND,
  readsOctets: false,
};

// ── the library ─────────────────────────────────────────────────────────────────────────────

/**
 * The hub's own capability, as its README states what marks it: a `within` or `excluding` that
 * names a network of the other family than the format's. This port asks every such case: a
 * network of the other family is given to the factory, which refuses it.
 */
const OWN = {
  other_family_network: (c: HubCase): boolean => {
    const ipv4 = c.format === 'ipv4' || c.format === 'cidr4-network';
    const ipv6 = c.format === 'ipv6' || c.format === 'cidr6-network';
    if (!ipv4 && !ipv6) return false;
    return ['within', 'excluding'].some((name) => {
      const listed = c.options?.[name];
      return (
        Array.isArray(listed) &&
        listed.some((held) => typeof held === 'string' && held.includes(':') === ipv4)
      );
    });
  },
};

/**
 * The package's exports the reader does not ask, each with why: a constant, a refusal's class or
 * its guard, or a function a named test of the port's own asks.
 *
 * One form of an export the reader asks is set aside here by name, since the reader's check of
 * the exports sees a name and not its forms: `expandUriTemplate(template, variables, format)`,
 * which reads the expansion by a reference format given and answers the reference it reads. No
 * case states an expansion read by a format, so the reader asks the form with none; the port's
 * own `uriTemplate.test.ts` asks this one ('judges the expansion by a reference parser given
 * one'). It is the one way an expansion takes a caller's refusal, through the format given.
 */
const EXPORTS: PackageExports = {
  index: PACKAGE,
  setAside: {
    ALL_IPV4_NETWORK: 'a constant (cidr.test.ts)',
    ALL_IPV6_NETWORK: 'a constant (cidr.test.ts)',
    ...Object.fromEntries(
      Object.keys(PACKAGE)
        .filter((name) => /_(READ|WRITE)_REFUSAL$/u.test(name))
        .map((name) => [name, "the library's refusals, which a format made with none takes"]),
    ),
    ...Object.fromEntries(
      Object.keys(PACKAGE)
        .filter((name) => name.endsWith('Error'))
        .map((name) => [name, "a refusal's class, by which the adapter tells its kind"]),
    ),
    ...Object.fromEntries(
      Object.keys(PACKAGE)
        .filter((name) => /^is[A-Za-z]+ParserError$/u.test(name))
        .map((name) => [name, "a guard of a refusal's class (kinds.test.ts)"]),
    ),
    idnaBidiViolation: 'IDNA2008 itself (idna.test.ts)',
    idnaCharacterViolation: 'IDNA2008 itself (idna.test.ts)',
    idnaHasRightToLeft: 'IDNA2008 itself (idna.test.ts)',
    idnaPermitted: 'IDNA2008 itself (idna.test.ts)',
    idnaProperty: 'IDNA2008 itself (idna.test.ts)',
    idnaUnicodeVersion: 'the Unicode version IDNA2008 is judged by (idna.test.ts)',
    isUcschar: "RFC 3987's ucschar (iri.test.ts)",
    networkContains: "a network's arithmetic (cidr.test.ts)",
    networkFamilyBits: "a network's arithmetic (cidr.test.ts)",
    networkHalves: "a network's arithmetic (cidr.test.ts)",
    networkHostBitsAreZero: "a network's arithmetic (cidr.test.ts)",
    networkOverlaps: "a network's arithmetic (cidr.test.ts)",
  },
};

/** The capabilities this port lacks, as the hub's `docs/differences.md` states them. */
const DECLARED = {
  octets: 'every read takes a string, and none takes octets',
};

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  decodePunycode: 162,
  'decodePunycode(string)': 162,
  encodePunycode: 146,
  expandUriTemplate: 667,
  hostKind: 3378,
  hostNameAscii: 12348,
  hostPort: 65,
  hostPortFormat: 12,
  hostPortHost: 2370,
  hostPortOptionViolations: 529,
  hostPortPort: 2370,
  ipv4AddressFormat: 22,
  ipv4AddressFromBytes: 467,
  ipv4AddressOptionViolations: 364,
  ipv4AddressToBytes: 2068,
  ipv4Network: 69,
  ipv4NetworkFormat: 32,
  ipv4NetworkOptionViolations: 118,
  ipv6AddressFormat: 12,
  ipv6AddressFromBytes: 364,
  ipv6AddressOptionViolations: 378,
  ipv6AddressToBytes: 2795,
  ipv6Network: 29,
  ipv6NetworkFormat: 24,
  ipv6NetworkOptionViolations: 69,
  iriComponents: 9812,
  iriFormat: 32,
  iriOptionViolations: 1723,
  isIdnHostName: 5652,
  isRelativeIri: 9812,
  'isValid(a range of a string)': 16743,
  'isValid(string)': 16743,
  isValidIpv4Network: 150,
  'isValidIpv4Network(string)': 150,
  isValidIpv6Network: 111,
  'isValidIpv6Network(string)': 111,
  isWritable: 8866,
  'isWritable again': 542,
  isWritableIpv4: 59,
  'isWritableIpv4 again': 10,
  isWritableIpv6: 126,
  'isWritableIpv6 again': 6,
  isWritableParts: 1817,
  'isWritableParts again': 318,
  isWritableString: 16743,
  mailboxDomain: 2746,
  mailboxFormat: 24,
  mailboxLocalPart: 2746,
  networkPrefix: 1136,
  networkPrefixLength: 1136,
  parseIpv4Network: 150,
  'parseIpv4Network(string)': 150,
  parseIpv6Network: 111,
  'parseIpv6Network(string)': 111,
  parsePunycode: 162,
  'parsePunycode(string)': 162,
  punycodeRefusal: 162,
  'punycodeRefusal(string)': 162,
  'read again': 289,
  'read again, nothing read': 18,
  'read back': 2656,
  'read(a range of a string)': 16743,
  'read(string)': 16743,
  'readString(a range of a string)': 16743,
  'readString(string)': 16743,
  'readValue(a range of a string)': 16743,
  'readValue(string)': 16743,
  tryParseIpv4Network: 150,
  'tryParseIpv4Network(string)': 150,
  tryParseIpv6Network: 111,
  'tryParseIpv6Network(string)': 111,
  'tryRead(a range of a string)': 16743,
  'tryRead(string)': 16743,
  'tryReadString(a range of a string)': 16743,
  'tryReadString(string)': 16743,
  'tryReadValue(a range of a string)': 16743,
  'tryReadValue(string)': 16743,
  uriTemplateFormat: 20,
  uriTemplateOptionViolations: 954,
  write: 8866,
  'write again': 542,
  writeIpv4: 59,
  'writeIpv4 again': 10,
  writeIpv6: 126,
  'writeIpv6 again': 6,
  writeParts: 1817,
  'writeParts again': 318,
  writePunycode: 146,
  writeString: 16743,
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
/** The commit of the hub the figures are of. */
export const PIN = 'fca64b706fdaf8c5b3fdce305d3dceefcd1a6006';

/**
 * The own fields of the library's refusals beside `message` and `stack`, each with what it holds.
 * `idnaViolation`, of a host name refused for `CHARACTER_NOT_PERMITTED` or `BIDI_RULE`, is a
 * frozen record of the IDNA2008 rule broken, one of the library's `IdnaRule` names, its index and
 * fixed words. A `cause` is the library's own refusal, which the reader holds in turn.
 */
const REFUSAL_FIELDS = {
  name: 'name',
  reason: 'name',
  constraint: 'name',
  limit: 'name',
  index: 'figure',
  count: 'figure',
  bound: 'bound',
  detail: 'words',
  idnaViolation: {
    record: {
      rule: {
        names: [
          'DISALLOWED_CHARACTER',
          'UNASSIGNED_CHARACTER',
          'CHARACTER_OUT_OF_CONTEXT',
          'BIDI_RULE_1',
          'BIDI_RULE_2',
          'BIDI_RULE_3',
          'BIDI_RULE_4',
          'BIDI_RULE_5',
          'BIDI_RULE_6',
        ],
      },
      index: 'figure',
      message: 'words',
    },
  },
} as const;

/**
 * What the README's listing gives a format that no case of it states, with why. A host reads every
 * host name, and refuses one for its reason, which the suite states of the host name alone. The
 * README gives `uri-reference` and `iri-reference` one table of reasons, of which each grammar
 * gives some alone: a character beyond ASCII is `NON_ASCII` under the URI grammar, and
 * `PRIVATE_USE` or `NOT_UCSCHAR` under the IRI grammar only.
 */
const HOST_NAME_ALONE = 'a host name refused so, stated of host-name and of no host';
const UNCASED = {
  host: {
    BIDI_RULE: HOST_NAME_ALONE,
    INTERNATIONALIZED_LABEL: 'a host name refused under refuse_idn, an option host does not take',
    LEADING_COMBINING_MARK: HOST_NAME_ALONE,
    NAME_TOO_LONG: HOST_NAME_ALONE,
    NOT_AN_A_LABEL: HOST_NAME_ALONE,
  },
  'uri-reference': {
    NOT_UCSCHAR: 'of the IRI grammar alone: the URI grammar refuses the character as NON_ASCII',
    PRIVATE_USE: 'of the IRI grammar alone: the URI grammar refuses the character as NON_ASCII',
  },
  'iri-reference': {
    NON_ASCII: 'of the URI grammar alone: the IRI grammar reads a ucschar and judges the rest',
  },
} as const;

/**
 * The names of the listing no table of the README states, each under the heading of the README
 * that names it: the rule of a network's host bits, which no option sets.
 */
const UNTABLED = {
  'constraint zero_host_bits': 'The options',
};

/** Every string `value` holds, through its records and lists, keys aside. */
function stringsHeld(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const one of value) stringsHeld(one, out);
  else if (typeof value === 'object' && value !== null) {
    for (const one of Object.values(value)) stringsHeld(one, out);
  }
  return out;
}

/**
 * The strings of the value a write is of, as the hub writes it, that are text a caller gave, which
 * the write's refusal holds none of: an address's text, a network's address, an EUI's text, a
 * host name's ASCII and Unicode forms, a host and port's host in the same forms or its octets,
 * Punycode's text, and an expansion's template, the strings its variables hold and the variables'
 * names. The keys of the hub's records are its fixed names, and so is a host and port's host's
 * `kind`, `name`, `ipv4` or `ipv6`, which no caller writes and a refusal's fixed words may hold:
 * each is left out. A figure, a prefix length or a port, is no string.
 */
export function valueTexts(c: HubCase, value: Json): readonly string[] {
  if (c.format === 'host-port' && typeof value === 'object') {
    const host: unknown = Reflect.get(value, 'host');
    if (typeof host !== 'object' || host === null) return [];
    const given: unknown[] = Object.entries(host).flatMap(([key, one]: [string, unknown]) =>
      key === 'kind' ? [] : [one],
    );
    return stringsHeld(given);
  }
  if (c.format === 'uri-template-expansion' && typeof value === 'object') {
    // A variable's name is text the caller gave, though the hub writes it as a key.
    const variables: unknown = Reflect.get(value, 'variables');
    const names = typeof variables === 'object' && variables !== null ? Object.keys(variables) : [];
    return [...stringsHeld(value), ...names];
  }
  return stringsHeld(value);
}

export const COUNTS: Counts = { run: 7950, skipped: { octets: 1543 }, asked: ASKED };

/** The adapter of ltr8-internet, whose Punycode is `punycodeFunctions`. */
export function internetAdapter(
  punycodeFunctions: object = PUNYCODE_FUNCTIONS,
  wrongly?: Handing,
): Adapter {
  const adapter = internetFormats(punycodeFunctions);
  if (wrongly === undefined) return adapter;
  const handing = (fa: FormatAdapter): FormatAdapter => ({
    ...fa,
    make: (options, asCaller) => {
      HANDING = wrongly;
      try {
        return fa.make(options, asCaller);
      } finally {
        HANDING = undefined;
      }
    },
  });
  return {
    ...adapter,
    formats: Object.fromEntries(
      Object.entries(adapter.formats).map(([name, fa]) => [name, handing(fa)]),
    ),
  };
}

/** The formats whose cases hold a `value`, which a write's refusal is held to hold none of. */
const VALUE_FORMATS: readonly string[] = [
  'ipv4',
  'ipv6',
  'cidr4',
  'cidr6',
  'cidr4-network',
  'cidr6-network',
  'eui48',
  'eui64',
  'host-name',
  'host-port',
  'punycode',
  'uri-template-expansion',
];

/** `formats`, each of {@link VALUE_FORMATS} given {@link valueTexts}. */
function withValueTexts(
  formats: Readonly<Record<string, FormatAdapter>>,
): Readonly<Record<string, FormatAdapter>> {
  return Object.fromEntries(
    Object.entries(formats).map(([name, fa]) => [
      name,
      VALUE_FORMATS.includes(name) ? { ...fa, valueTexts } : fa,
    ]),
  );
}

function internetFormats(punycodeFunctions: object): Adapter {
  return {
    hub: 'ltr8-internet',
    formats: withValueTexts({
      ipv4: address(
        IPV4,
        ipv4AddressFormat,
        STANDARD_IPV4_ADDRESS_FORMAT,
        'STANDARD_IPV4_ADDRESS_FORMAT',
        ipv4AddressOptionViolations,
        IPV4_REASONS,
      ),
      ipv6: address(
        IPV6,
        ipv6AddressFormat,
        STANDARD_IPV6_ADDRESS_FORMAT,
        'STANDARD_IPV6_ADDRESS_FORMAT',
        ipv6AddressOptionViolations,
        IPV6_REASONS,
      ),
      cidr4: plainNetwork(IPV4, {
        parseIpv4Network,
        tryParseIpv4Network,
        isValidIpv4Network,
        ipv4Network,
      }),
      cidr6: plainNetwork(IPV6, {
        parseIpv6Network,
        tryParseIpv6Network,
        isValidIpv6Network,
        ipv6Network,
      }),
      'cidr4-network': network(
        IPV4,
        ipv4NetworkFormat,
        STANDARD_IPV4_NETWORK_FORMAT,
        'STANDARD_IPV4_NETWORK_FORMAT',
        ipv4NetworkOptionViolations,
      ),
      'cidr6-network': network(
        IPV6,
        ipv6NetworkFormat,
        STANDARD_IPV6_NETWORK_FORMAT,
        'STANDARD_IPV6_NETWORK_FORMAT',
        ipv6NetworkOptionViolations,
      ),
      eui48: eui('EUI_48'),
      eui64: eui('EUI_64'),
      'host-name': HOST_NAME,
      host: HOST,
      mailbox: MAILBOX,
      'uri-reference': reference(true),
      'iri-reference': reference(false),
      punycode: punycode(punycodeFunctions),
      'uri-template': URI_TEMPLATE,
      'uri-template-expansion': EXPANSION,
      'host-port': HOST_PORT,
    }),
    declared: DECLARED,
    exports: EXPORTS,
    own: OWN,
    counts: COUNTS,
    // The commit of the hub these figures are of, which scripts/fetch-references.sh fetches.
    pin: PIN,
    // A refusal's class name and the name of its reason, constraint or limit; its figures; and
    // its detail, in fixed words.
    refusalFields: REFUSAL_FIELDS,
    untabled: UNTABLED,
    uncased: UNCASED,
    // Punycode of more than 256 code points, read: the one limit, and its bound.
    limitBounds: (format, limit) =>
      format === 'punycode' && limit === 'TOO_LONG' ? [PUNYCODE_BOUND] : [],
  };
}
