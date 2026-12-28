import {
  CidrConstraintError,
  CidrSyntaxError,
  decodePunycode,
  encodePunycode,
  euiFormat,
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
import { punycodeWriteRefusal, type PunycodeWriteRefusal } from '../../src/punycode.js';
import {
  type Adapter,
  base16,
  type Counts,
  type FormatAdapter,
  type HubCase,
  isFields,
  type Json,
  noteAsked,
  type Listing,
  octetsOf,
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
 * write `encodePunycode` answers `undefined` where it refuses, and `punycodeWriteRefusal` of
 * `src/punycode.ts`, which the package does not export, why; and the expansion of a template,
 * `expandUriTemplate`. Each is asked as an object of those functions, by their names, and takes no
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

const LENGTHS = ['min_length', 'max_length'];
const ADDRESS_OPTIONS = ['within', 'excluding'];
const NETWORK_OPTIONS = ['min_prefix', 'max_prefix', 'within', 'excluding'];
const HOST_PORT_OPTIONS = ['allow_idn', 'allow_no_port', 'min_port', 'max_port'];
const REFERENCE_OPTIONS = [...LENGTHS, 'allow_relative', 'schemes', 'allow_fragment'];

const ADDRESS_LISTING = (names: readonly string[]): Listing => ({
  options: ADDRESS_OPTIONS,
  reasons: reasons(names),
  constraints: ADDRESS_OPTIONS,
  writes: true,
});
const CIDR_LISTING: Listing = { options: [], reasons: CIDR_REASONS, constraints: [], writes: true };
/** The network format's constraints: the rule it holds every network to, then its options. */
const NETWORK_LISTING: Listing = {
  options: NETWORK_OPTIONS,
  reasons: CIDR_REASONS,
  constraints: ['zero_host_bits', ...NETWORK_OPTIONS],
  writes: true,
};
const EUI_LISTING: Listing = { options: [], reasons: EUI_REASONS, constraints: [], writes: true };
const REFERENCE_LISTING: Listing = {
  options: REFERENCE_OPTIONS,
  reasons: REFERENCE_REASONS,
  constraints: REFERENCE_OPTIONS,
  textConstraints: LENGTHS,
  writes: false,
  writesByText: true,
};

// ── the reader's caller refusals ────────────────────────────────────────────────────────────

/** A refusal the reader's caller refusals give, holding what the library handed them. */
export class CallerRefusal extends Error {
  constructor(readonly refusal: PortRefusal) {
    super('the reader’s caller refusal');
  }
}

function caller(kind: RefusalKind, name: string, more: Partial<PortRefusal> = {}): CallerRefusal {
  return new CallerRefusal({ kind, name, ...more, caller: true });
}

/** A syntax refusal at `index`, or at none where the library hands none. */
function syntax(reason: string, index: number | undefined): CallerRefusal {
  return caller('syntax', reason, index === undefined ? {} : { index });
}

/** The reader's read refusals of each format: each answers what it is handed. */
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
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
  },
  network: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
    hostBits: () => caller('constraint', 'ZERO_HOST_BITS'),
    bound: (_t, _f, _to, _format, constraint, _prefixLength, bound) =>
      caller('constraint', constraint, { bound }),
  },
  eui: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
  },
  hostName: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
  },
  host: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
  },
  hostPort: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
    bound: (_t, _f, _to, _format, constraint, _port, bound) =>
      caller('constraint', constraint, { bound }),
  },
  mailbox: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    length: (_t, _f, _to, _format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
  },
  iri: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    length: (_t, _f, _to, _format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
    constraint: (_t, _f, _to, _format, constraint) => caller('constraint', constraint),
  },
  uriTemplate: {
    syntax: (_t, _f, _to, _format, reason, index) => syntax(reason, index),
    length: (_t, _f, _to, _format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
    bound: (_t, _f, _to, _format, constraint, _level, bound) =>
      caller('constraint', constraint, { bound }),
  },
};

/** The reader's write refusals of each format: each answers what it is handed. */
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
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    constraint: (_text, _format, constraint) => caller('constraint', constraint),
  },
  network: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    constraint: (_text, _format, constraint) => caller('constraint', constraint),
    hostBits: () => caller('constraint', 'ZERO_HOST_BITS'),
    bound: (_text, _format, constraint, _prefixLength, bound) =>
      caller('constraint', constraint, { bound }),
    unwritable: (_format, reason) => caller('unwritable', reason),
  },
  eui: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    unwritable: (_format, reason) => caller('unwritable', reason),
  },
  hostName: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    constraint: (_text, _format, constraint) => caller('constraint', constraint),
  },
  host: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
  },
  hostPort: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    constraint: (_text, _format, constraint) => caller('constraint', constraint),
    bound: (_text, _format, constraint, _port, bound) =>
      caller('constraint', constraint, { bound }),
    unwritable: (_format, reason) => caller('unwritable', reason),
  },
  mailbox: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    length: (_format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
  },
  iri: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    length: (_format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
    constraint: (_text, _format, constraint) => caller('constraint', constraint),
  },
  uriTemplate: {
    syntax: (_text, _format, reason, index) => syntax(reason, index),
    length: (_format, constraint, count, bound) =>
      caller('constraint', constraint, { count, bound }),
    bound: (_text, _format, constraint, _level, bound) =>
      caller('constraint', constraint, { bound }),
  },
};

/** The reader's two refusals of a format, where `asCaller` is set, as its options name them. */
function refusals(
  asCaller: boolean,
  read: object,
  write: object,
): { readRefusal?: never; writeRefusal?: never } {
  return (asCaller ? { readRefusal: read, writeRefusal: write } : {}) as {
    readRefusal?: never;
    writeRefusal?: never;
  };
}

// ── the library's refusals ──────────────────────────────────────────────────────────────────

type ErrorClass = abstract new (...args: never[]) => Error;

/** The error classes a format refuses with, by the kind of refusal each is. */
interface Classes {
  readonly syntax?: ErrorClass;
  readonly constraint?: ErrorClass;
  readonly unwritable?: ErrorClass;
  readonly limit?: ErrorClass;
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
    if (kind === undefined) return undefined;
    const held = thrown as {
      readonly reason?: string;
      readonly constraint?: string;
      readonly limit?: string;
      readonly index?: number;
      readonly count?: number;
      readonly bound?: number;
    };
    const name =
      kind === 'constraint' ? held.constraint : kind === 'limit' ? held.limit : held.reason;
    return {
      kind,
      name: name ?? '',
      ...(held.index === undefined ? {} : { index: held.index }),
      ...(held.count === undefined ? {} : { count: held.count }),
      ...(held.bound === undefined ? {} : { bound: held.bound }),
      caller: false,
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

/** Whether what a factory threw is its refusal of the options: a `RangeError`. */
function refusesOptions(thrown: unknown): boolean {
  return thrown instanceof RangeError;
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

/**
 * The functions of the package the adapter calls itself, beside a format's members the reader
 * asks: to make a case's value, to state a value read as a case does, and to read an option's
 * networks. Each is told to the tally by its own name and then called, so that one the adapter
 * respells by hand, or calls and does not use, changes a figure the reader holds.
 */
function recorded<T extends Readonly<Record<string, (...args: never[]) => unknown>>>(
  functions: T,
): T {
  const out: Record<string, (...args: never[]) => unknown> = {};
  for (const [key, fn] of Object.entries(functions)) {
    out[key] = (...args: never[]) => {
      noteAsked(fn.name);
      return fn(...args);
    };
  }
  return Object.freeze(out) as T;
}

const LIB = recorded({
  hostKind,
  hostNameAscii,
  hostPort,
  hostPortHost,
  hostPortPort,
  ipv4AddressFromBytes,
  ipv4AddressToBytes,
  ipv4Network,
  ipv6AddressFromBytes,
  ipv6AddressToBytes,
  ipv6Network,
  iriComponents,
  isIdnHostName,
  isRelativeIri,
  mailboxDomain,
  mailboxLocalPart,
  networkPrefix,
  networkPrefixLength,
  parseIpv4Network,
  parseIpv6Network,
});

const STANDARD_NAME_READ_NAME = 'STANDARD_HOST_NAME_FORMAT.read';
const WIDEST_MAILBOX_NAME = 'mailboxFormat(widest).read';
const WIDEST_IRI_NAME = 'iriFormat(widest).read';
const WIDEST_TEMPLATE_NAME = 'uriTemplateFormat(widest).read';
const STANDARD_TEMPLATE_READ_NAME = 'STANDARD_URI_TEMPLATE_FORMAT.read';

/** The read of `format` the adapter calls itself, told to the tally as `name`. */
function recordedRead<T>(
  name: string,
  format: { readonly read: (text: string, from?: number, to?: number) => T },
): (text: string, from?: number, to?: number) => T {
  return (text, from, to) => {
    noteAsked(name);
    return from === undefined ? format.read(text) : format.read(text, from, to);
  };
}

// What a case asks of those functions, by its shape: each name the tally must hold of the case,
// and no other. A value a case states is made of its fields; a value read is stated as fields,
// of an accepted text, or of a text refused for a constraint on the value, read again.

/** The reads of the networks a case's `within` and `excluding` list, one of each family. */
function networksAsked(c: HubCase): readonly string[] {
  const listed = [c.options?.within, c.options?.excluding].flatMap((held) =>
    Array.isArray(held) ? (held as readonly Json[]) : [],
  );
  return [
    ...(listed.some((held) => typeof held === 'string' && !held.includes(':'))
      ? [parseIpv4Network.name]
      : []),
    ...(listed.some((held) => typeof held === 'string' && held.includes(':'))
      ? [parseIpv6Network.name]
      : []),
  ];
}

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
      return read
        ? [STANDARD_NAME_READ_NAME, hostNameAscii.name, isIdnHostName.name]
        : [hostNameAscii.name];
    default:
      return [];
  }
}

/**
 * The kind of the host a host and port's text holds, as the case's shape tells it where no value
 * is stated: an IP literal is IPv6's, four dotted runs of digits IPv4's, and any other a name's.
 */
function hostKindOfText(given: string): string {
  if (given.startsWith('[')) return 'ipv6';
  const colon = given.lastIndexOf(':');
  const host = colon < 0 ? given : given.slice(0, colon);
  return /^[0-9]+(?:\.[0-9]+){3}$/u.test(host) ? 'ipv4' : 'name';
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
    text.includes(':') ? LIB.parseIpv6Network(text) : LIB.parseIpv4Network(text),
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
  return set('allowIdn', flag(options, 'allow_idn'));
}

function hostPortOptions(options: Options = {}): Record<string, unknown> {
  return {
    ...set('allowIdn', flag(options, 'allow_idn')),
    ...set('allowNoPort', flag(options, 'allow_no_port')),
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
    ...set('allowRelative', flag(options, 'allow_relative')),
    ...set('schemes', strings(options, 'schemes')),
    ...set('allowFragment', flag(options, 'allow_fragment')),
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

/** A character that continues every format's grammar, on either side of a range. */
const AROUND = { before: '0', after: '0' } as const;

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
  toBytes: LIB.ipv4AddressToBytes,
  fromBytes: LIB.ipv4AddressFromBytes,
  network: LIB.ipv4Network,
  named: {
    toBytes: ipv4AddressToBytes.name,
    fromBytes: ipv4AddressFromBytes.name,
    network: ipv4Network.name,
  },
};

const IPV6: Family = {
  width: 16,
  bits: octetsBits,
  toBytes: LIB.ipv6AddressToBytes,
  fromBytes: LIB.ipv6AddressFromBytes,
  network: LIB.ipv6Network,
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
      make({ ...addressOptions(options), ...refusals(asCaller, READ.address, WRITE.address) }),
    standard: { name: standardName, format: standard },
    refusesOptions,
    violations: {
      name: violations.name,
      refuses: (options) => judge(addressOptions(options)).length > 0,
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
    readsOctets: false,
    moreRequired: (c) => [
      ...networksAsked(c),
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
    address: base16(family.toBytes(LIB.networkPrefix(network) as never)),
    prefix_length: LIB.networkPrefixLength(network),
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
  const plain = Object.freeze(functions);
  const [parse, tryParse, isValid, network] = Object.keys(functions) as [
    string,
    string,
    string,
    string,
  ];
  return {
    listing: CIDR_LISTING,
    factory: network,
    make: (_options, asCaller) => noCaller(asCaller, plain),
    callerRefusals: false,
    refusesOptions,
    reads: [
      { name: parse, kind: 'raising', ranged: false },
      { name: tryParse, kind: 'quiet', ranged: false },
      { name: isValid, kind: 'whether', ranged: false },
    ],
    writes: [
      {
        name: network,
        args: (fields) => {
          const held = fieldsOf(fields);
          return [family.fromBytes(octetsOf(text(held, 'address'))), number(held, 'prefix_length')];
        },
      },
    ],
    refusal: refusalOf({ syntax: CidrSyntaxError }),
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
      make({ ...networkOptions(options), ...refusals(asCaller, READ.network, WRITE.network) }),
    standard: { name: standardName, format: standard },
    refusesOptions,
    violations: {
      name: violations.name,
      refuses: (options) => judge(networkOptions(options)).length > 0,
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
    }),
    value: (fields) => networkOf(family, fieldsOf(fields)),
    valueFields: (held) => networkFields(family, held),
    // The bounds of a prefix hold no default: an unset one admits every length.
    around: AROUND,
    readsOctets: false,
    moreRequired: (c) => [
      ...networksAsked(c),
      ...(c.value !== undefined
        ? [family.named.fromBytes, family.named.network]
        : c.accepted !== undefined || refusedOf(c, VALUE_NETWORK_CONSTRAINTS)
          ? NETWORK_FIELDS_ASKED(family)
          : []),
    ],
  };
}

// ── EUIs ────────────────────────────────────────────────────────────────────────────────────

function eui(width: 'EUI_48' | 'EUI_64'): FormatAdapter {
  const octets = width === 'EUI_48' ? 6 : 8;
  return {
    listing: EUI_LISTING,
    factory: euiFormat.name,
    make: (_options, asCaller) =>
      euiFormat({
        ...(width === 'EUI_64' ? { width } : {}),
        ...refusals(asCaller, READ.eui, WRITE.eui),
      }),
    ...(width === 'EUI_48'
      ? { standard: { name: 'STANDARD_EUI_FORMAT', format: STANDARD_EUI_FORMAT } }
      : {}),
    refusesOptions,
    reads: reads((bits: bigint) => base16(bitsOctets(bits, octets))),
    writes: writes((fields) => [octetsBits(digits(fields))]),
    writeText: WRITE_TEXT,
    refusal: refusalOf({ syntax: MacAddressSyntaxError, unwritable: InternetTextError }),
    value: (fields) => digits(fields),
    valueFields: (held) => base16(held as Uint8Array),
    around: AROUND,
    readsOctets: false,
  };
}

// ── host names, hosts, and hosts with a port ────────────────────────────────────────────────

/** A host name as a case states one: its A-labels, and its U-labels, which is the name. */
function nameFields(name: HostName): Fields {
  return { ascii: LIB.hostNameAscii(name), unicode: name };
}

/**
 * A name's parts as a value function is handed them, as the case states the name: its range read
 * by the standard format, and whether it is internationalized, which it is held to.
 */
const STANDARD_NAME_READ = recordedRead(STANDARD_NAME_READ_NAME, STANDARD_HOST_NAME_FORMAT);

function nameHanded(given: string, from: number, to: number, idn: boolean): Json {
  const name = STANDARD_NAME_READ(given, from, to);
  return idn === LIB.isIdnHostName(name)
    ? nameFields(name)
    : `a name handed idn ${String(idn)}, and isIdnHostName answers ${String(!idn)}`;
}

function hostFields(host: Host): Fields {
  switch (LIB.hostKind(host)) {
    case 'IPV4':
      return { kind: 'ipv4', octets: base16(LIB.ipv4AddressToBytes(host as Ipv4Address)) };
    case 'IPV6':
      return { kind: 'ipv6', octets: base16(LIB.ipv6AddressToBytes(host as Ipv6Address)) };
    case 'HOST_NAME':
      return { kind: 'name', ...nameFields(host as HostName) };
  }
}

/** The host a case's fields state. */
function hostOf(fields: Fields): Host {
  switch (fields.kind) {
    case 'ipv4':
      return LIB.ipv4AddressFromBytes(octetsOf(text(fields, 'octets')));
    case 'ipv6':
      return LIB.ipv6AddressFromBytes(octetsOf(text(fields, 'octets')));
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
  const held = LIB.hostPortPort(value);
  return { host: hostFields(LIB.hostPortHost(value)), ...set('port', held) };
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
    options: ['allow_idn'],
    reasons: reasons(HOST_NAME_REASONS, ['NAME_TOO_LONG']),
    constraints: ['allow_idn'],
    writes: true,
  },
  factory: hostNameFormat.name,
  make: (options, asCaller) =>
    hostNameFormat({
      ...hostNameOptions(options),
      ...refusals(asCaller, READ.hostName, WRITE.hostName),
    }),
  standard: { name: 'STANDARD_HOST_NAME_FORMAT', format: STANDARD_HOST_NAME_FORMAT },
  refusesOptions,
  reads: reads(nameHanded),
  writes: writes(),
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: HostSyntaxError, constraint: HostNameConstraintError }),
  value: (fields) => text(fieldsOf(fields), 'unicode'),
  valueFields: (held) => nameFields(held as HostName),
  around: AROUND,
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
  },
  factory: hostFormat.name,
  make: (_options, asCaller) => hostFormat(refusals(asCaller, READ.host, WRITE.host)),
  standard: { name: 'STANDARD_HOST_FORMAT', format: STANDARD_HOST_FORMAT },
  refusesOptions,
  reads: reads(HOST_HANDED),
  writes: [...writes(), ...hostPartWrites(NO_PORT)],
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: HostSyntaxError }),
  value: (fields) => hostOf(fieldsOf(fields)),
  valueFields: (held) => hostFields(held as Host),
  around: AROUND,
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
        'PORT',
        'PORT_RANGE',
      ],
      ['HOST_TOO_LONG'],
    ),
    constraints: HOST_PORT_OPTIONS,
    writes: true,
  },
  factory: hostPortFormat.name,
  make: (options, asCaller) =>
    hostPortFormat({
      ...hostPortOptions(options),
      ...refusals(asCaller, READ.hostPort, WRITE.hostPort),
    }),
  standard: { name: 'STANDARD_HOST_PORT_FORMAT', format: STANDARD_HOST_PORT_FORMAT },
  refusesOptions,
  violations: {
    name: hostPortOptionViolations.name,
    refuses: (options) => hostPortOptionViolations(hostPortOptions(options)).length > 0,
  },
  reads: reads(HOST_PORT_HANDED),
  writes: [...writes(), ...hostPartWrites((fields) => [port(fields)])],
  writeText: WRITE_TEXT,
  refusal: refusalOf({
    syntax: HostPortSyntaxError,
    constraint: HostPortConstraintError,
    unwritable: InternetTextError,
  }),
  value: (fields) => {
    const held = fieldsOf(fields);
    return LIB.hostPort(hostOf(fieldsOf(held.host ?? 'no host')), port(held));
  },
  valueFields: (held) => hostPortFields(held as HostPort),
  around: AROUND,
  moreRequired: (c) =>
    c.value !== undefined
      ? [hostPort.name, ...HOST_OF_ASKED(kindOf(c.value, true))]
      : c.accepted !== undefined
        ? [...HOST_PORT_FIELDS_ASKED, ...hostAsked(kindOf(c.accepted, true), true)]
        : refusedOf(c)
          ? [...HOST_PORT_FIELDS_ASKED, ...hostAsked(hostKindOfText(c.input ?? ''), false)]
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
const WIDEST_MAILBOX = recordedRead(
  WIDEST_MAILBOX_NAME,
  mailboxFormat({ allowDotAtomDomain: true, allowInternationalized: true, maxLength: 8192 }),
);

function mailboxFields(mailbox: Mailbox): Fields {
  return { domain: LIB.mailboxDomain(mailbox), local_part: LIB.mailboxLocalPart(mailbox) };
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
    writesByText: true,
  },
  factory: mailboxFormat.name,
  make: (options, asCaller) =>
    mailboxFormat({
      ...mailboxOptions(options),
      ...refusals(asCaller, READ.mailbox, WRITE.mailbox),
    }),
  standard: { name: 'STANDARD_MAILBOX_FORMAT', format: STANDARD_MAILBOX_FORMAT },
  refusesOptions,
  reads: reads((given: string, from: number, to: number, at: number) => ({
    domain: given.slice(at + 1, to),
    local_part: given.slice(from, at),
  })),
  writes: writes(),
  writeText: WRITE_TEXT,
  refusal: refusalOf({ syntax: MailboxSyntaxError, constraint: MailboxConstraintError }),
  value: textValue(WIDEST_MAILBOX),
  valueFields: (held) => mailboxFields(held as Mailbox),
  around: AROUND,
  readsOctets: false,
  // A refused text's write is asked of the value of the text, which the widest read gives.
  moreRequired: (c) =>
    c.accepted !== undefined
      ? [mailboxDomain.name, mailboxLocalPart.name]
      : c.refused?.reason !== undefined || refusedOf(c)
        ? [WIDEST_MAILBOX_NAME]
        : [],
};

const HOST_KINDS = {
  REG_NAME: 'reg-name',
  IPV4: 'ipv4',
  IPV6: 'ipv6',
  IP_FUTURE: 'ip-future',
} as const;

/** A reference's components, as a case states them. */
function referenceFields(iri: Iri): Fields {
  const { scheme, authority, path, query, fragment } = LIB.iriComponents(iri);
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
    relative: LIB.isRelativeIri(iri),
  };
}

/** What stating a reference as fields asks. */
const REFERENCE_FIELDS_ASKED = [iriComponents.name, isRelativeIri.name];

/** The constraints on a reference's value, of which a refused text is read again. */
const VALUE_REFERENCE_CONSTRAINTS = ['allow_fragment', 'allow_relative', 'schemes'];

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
const WIDEST_IRI = recordedRead(WIDEST_IRI_NAME, iriFormat({ maxLength: 65_536 }));

function reference(uri: boolean): FormatAdapter {
  const [standardName, standard] = uri
    ? ['STANDARD_URI_FORMAT', STANDARD_URI_FORMAT]
    : ['STANDARD_IRI_FORMAT', STANDARD_IRI_FORMAT];
  return {
    listing: REFERENCE_LISTING,
    factory: iriFormat.name,
    make: (options, asCaller) =>
      iriFormat({ ...referenceOptions(uri, options), ...refusals(asCaller, READ.iri, WRITE.iri) }),
    standard: { name: standardName, format: standard },
    refusesOptions,
    violations: {
      name: iriOptionViolations.name,
      refuses: (options) => iriOptionViolations(referenceOptions(uri, options)).length > 0,
    },
    reads: reads(REFERENCE_HANDED),
    writes: writes(),
    writeText: WRITE_TEXT,
    refusal: refusalOf({ syntax: IriSyntaxError, constraint: IriConstraintError }),
    value: textValue(WIDEST_IRI),
    valueFields: (held) => referenceFields(held as Iri),
    around: AROUND,
    readsOctets: false,
    moreRequired: (c) =>
      c.accepted !== undefined
        ? REFERENCE_FIELDS_ASKED
        : [
            ...(c.refused?.reason !== undefined || refusedOf(c) ? [WIDEST_IRI_NAME] : []),
            ...(refusedOf(c, VALUE_REFERENCE_CONSTRAINTS) ? REFERENCE_FIELDS_ASKED : []),
          ],
  };
}

/** The widest read of a URI Template, which gives the value of every text the type holds. */
const WIDEST_TEMPLATE = recordedRead(
  WIDEST_TEMPLATE_NAME,
  uriTemplateFormat({ maxLength: 65_536 }),
);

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
    writesByText: true,
  },
  factory: uriTemplateFormat.name,
  make: (options, asCaller) =>
    uriTemplateFormat({
      ...uriTemplateOptions(options),
      ...refusals(asCaller, READ.uriTemplate, WRITE.uriTemplate),
    }),
  standard: { name: 'STANDARD_URI_TEMPLATE_FORMAT', format: STANDARD_URI_TEMPLATE_FORMAT },
  refusesOptions,
  violations: {
    name: uriTemplateOptionViolations.name,
    refuses: (options) => uriTemplateOptionViolations(uriTemplateOptions(options)).length > 0,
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
  readsOctets: false,
  // The value read is handed the variables of the widest read of its range; a refused text's
  // write is asked of the value of the text, which the widest read gives.
  moreRequired: (c) =>
    c.accepted !== undefined || c.refused?.reason !== undefined || refusedOf(c)
      ? [WIDEST_TEMPLATE_NAME]
      : [],
};

// ── Punycode, and the expansion of a template ───────────────────────────────────────────────

/** A Punycode refusal answered as data, as the port's refusal of a read. */
function punycodeAnswer(answer: object): PortRefusal | undefined {
  const held = answer as PunycodeRefusal;
  if ('limit' in held) {
    return { kind: 'limit', name: held.limit, index: held.index, bound: held.bound, caller: false };
  }
  return { kind: 'syntax', name: held.reason, index: held.index, caller: false };
}

/**
 * Punycode, which has no format: its three reads, which take no range, its write, which answers
 * `undefined` where it refuses, and why it refuses, from `src/` and not the package.
 */
export const PUNYCODE_FUNCTIONS = {
  parsePunycode,
  decodePunycode,
  punycodeRefusal,
  encodePunycode,
  punycodeWriteRefusal,
} as const;

/** The adapter of Punycode, whose functions are `functions`: the library's, or a test's planted. */
export function punycode(functions: object = PUNYCODE_FUNCTIONS): FormatAdapter {
  const made = Object.freeze({ ...functions });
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
    },
    factory: 'Punycode',
    make: (_options, asCaller) => noCaller(asCaller, made),
    callerRefusals: false,
    refusesOptions,
    reads: [
      { name: 'parsePunycode', kind: 'raising', ranged: false },
      { name: 'decodePunycode', kind: 'quiet', ranged: false },
      { name: 'punycodeRefusal', kind: 'refusal', ranged: false, refusal: punycodeAnswer },
    ],
    writes: [
      { name: 'encodePunycode', kind: 'quiet', args: one },
      {
        name: 'punycodeWriteRefusal',
        kind: 'refusal',
        args: one,
        refusal: (answer) => ({
          kind: 'unwritable',
          name: (answer as PunycodeWriteRefusal).reason,
          caller: false,
        }),
      },
    ],
    refusal: refusalOf({ syntax: PunycodeSyntaxError, limit: PunycodeLimitError }),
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

const STANDARD_TEMPLATE_READ = recordedRead(
  STANDARD_TEMPLATE_READ_NAME,
  STANDARD_URI_TEMPLATE_FORMAT,
);

const EXPANSION_FUNCTIONS = Object.freeze({ expandUriTemplate });

const EXPANSION: FormatAdapter = {
  listing: { options: [], reasons: {}, constraints: [], writes: false },
  factory: 'expandUriTemplate',
  make: (_options, asCaller) => noCaller(asCaller, EXPANSION_FUNCTIONS),
  callerRefusals: false,
  refusesOptions,
  reads: [],
  writes: [
    {
      name: 'expandUriTemplate',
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
  moreRequired: () => [STANDARD_TEMPLATE_READ_NAME],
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

/** The capabilities this port lacks, as the hub's `docs/differences.md` states them. */
const DECLARED = {
  octets: 'every read takes a string, and none takes octets',
};

/**
 * How many times over the suite at the pin the reader asks each entry point, as the tally names
 * it, every format a case is asked of counted. It changes with the pin.
 */
const ASKED: Readonly<Record<string, number>> = {
  'STANDARD_HOST_NAME_FORMAT.read': 5460,
  'STANDARD_URI_TEMPLATE_FORMAT.read': 1334,
  'decodePunycode(string)': 162,
  encodePunycode: 146,
  expandUriTemplate: 667,
  hostKind: 3145,
  hostNameAscii: 11934,
  hostPort: 309,
  hostPortFormat: 12,
  hostPortHost: 2137,
  hostPortOptionViolations: 429,
  hostPortPort: 2137,
  ipv4AddressFormat: 12,
  ipv4AddressFromBytes: 860,
  ipv4AddressOptionViolations: 359,
  ipv4AddressToBytes: 1988,
  ipv4Network: 383,
  ipv4NetworkFormat: 22,
  ipv4NetworkOptionViolations: 113,
  ipv6AddressFormat: 12,
  ipv6AddressFromBytes: 836,
  ipv6AddressOptionViolations: 372,
  ipv6AddressToBytes: 2683,
  ipv6Network: 234,
  ipv6NetworkFormat: 22,
  ipv6NetworkOptionViolations: 64,
  iriComponents: 9179,
  iriFormat: 32,
  'iriFormat(widest).read': 1592,
  iriOptionViolations: 1491,
  isIdnHostName: 5460,
  isRelativeIri: 9179,
  'isValid(a range of a string)': 15944,
  'isValid(string)': 15944,
  'isValidIpv4Network(string)': 150,
  'isValidIpv6Network(string)': 111,
  isWritable: 8492,
  'isWritable again': 628,
  isWritableIpv4: 43,
  'isWritableIpv4 again': 10,
  isWritableIpv6: 114,
  'isWritableIpv6 again': 12,
  isWritableParts: 1807,
  'isWritableParts again': 308,
  isWritableString: 15944,
  mailboxDomain: 2746,
  mailboxFormat: 24,
  'mailboxFormat(widest).read': 758,
  mailboxLocalPart: 2746,
  networkPrefix: 1114,
  networkPrefixLength: 1114,
  parseIpv4Network: 1485,
  'parseIpv4Network(string)': 150,
  parseIpv6Network: 1053,
  'parseIpv6Network(string)': 111,
  'parsePunycode(string)': 162,
  'punycodeRefusal(string)': 162,
  punycodeWriteRefusal: 146,
  'read again': 332,
  'read again, nothing read': 18,
  'read back': 2547,
  'read(a range of a string)': 15944,
  'read(string)': 15944,
  'readString(a range of a string)': 15944,
  'readString(string)': 15944,
  'readValue(a range of a string)': 15944,
  'readValue(string)': 15944,
  'tryParseIpv4Network(string)': 150,
  'tryParseIpv6Network(string)': 111,
  'tryRead(a range of a string)': 15944,
  'tryRead(string)': 15944,
  'tryReadString(a range of a string)': 15944,
  'tryReadString(string)': 15944,
  'tryReadValue(a range of a string)': 15944,
  'tryReadValue(string)': 15944,
  uriTemplateFormat: 20,
  'uriTemplateFormat(widest).read': 7414,
  uriTemplateOptionViolations: 954,
  write: 8492,
  'write again': 628,
  writeIpv4: 43,
  'writeIpv4 again': 10,
  writeIpv6: 114,
  'writeIpv6 again': 12,
  writeParts: 1807,
  'writeParts again': 308,
  writeString: 15944,
};

/** What the suite comes to at the pinned commit. It changes with the pin. */
export const COUNTS: Counts = { run: 7540, skipped: { octets: 1541 }, asked: ASKED };

/** The adapter of ltr8-internet, whose Punycode is `punycodeFunctions`. */
export function internetAdapter(punycodeFunctions: object = PUNYCODE_FUNCTIONS): Adapter {
  return {
    hub: 'ltr8-internet',
    formats: {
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
    },
    declared: DECLARED,
    own: OWN,
    counts: COUNTS,
    // Punycode of more than 256 code points, read: the one limit, and its bound.
    limitBounds: (format, limit) => (format === 'punycode' && limit === 'TOO_LONG' ? [256] : []),
  };
}
