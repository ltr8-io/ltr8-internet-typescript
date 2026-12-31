/**
 * The text forms of network identifiers, each read to its RFC: URI and IRI references (RFC 3986,
 * RFC 3987), IPv4 and IPv6 addresses (RFC 3986, RFC 4291, written in RFC 5952's form), CIDR
 * networks (RFC 4632, RFC 4291), EUI-48 and EUI-64 addresses (RFC 9542), host names (RFC 1123
 * and IDNA2008, RFC 5890 to 5893, with RFC 3492's Punycode), hosts (RFC 3987's `ihost` with a DNS
 * name), a host and port (RFC 3986 sections 3.2.2 and 3.2.3, the host a host as above),
 * mailboxes (RFC 5321's `Mailbox` with a `Dot-string` local part), and URI Templates (RFC 6570,
 * all four levels), read and expanded.
 *
 * Each form is read and written by a format: `ipv4AddressFormat(options)` and the rest make one,
 * frozen, and `STANDARD_IPV4_ADDRESS_FORMAT` and the rest are each made with no option. A read
 * returns a value or refuses the text; it never rewrites the text into something it would accept.
 * Each format reads its host value (`read`, `tryRead`), the text as given (`readString`,
 * `tryReadString`), a value of the caller's own from the parts it hands (`readValue`,
 * `tryReadValue`), and a boolean (`isValid`), each of a whole text or of a range `[from, to)` of a
 * larger one, an index then counted in the larger text. It writes the value (`write`), the parts
 * (`writeParts`, or `writeIpv4` and `writeIpv6` for a host), and a text it reads (`writeString`),
 * each held to the format's options as its read is, and `isWritable...` answers whether a write
 * would answer a text. A value is a string of a type of its own, the canonical text of what it
 * names, so that two are the same value exactly when they are `===`; an EUI is its octets, and a
 * URI Template frozen plain data, its text, its level and its variables' names, which an expansion
 * reads without reading the text again.
 *
 * A format refuses through the refusals it is made with, `readRefusal` and `writeRefusal`: a read's
 * is handed the text, the range and the format, and a write's the text it would write and the
 * format, each with what refused it. By default they are `IPV4_ADDRESS_READ_REFUSAL` and the rest,
 * which answer the library's errors. Text that is not of the form is refused by a `...SyntaxError`
 * carrying a `reason` and an `index`, as is text an option narrows the read of, each such option
 * named `refuse...` and false by default (`refuseIdn`, `refuseNoPort`, `refuseRelative`,
 * `refuseFragment`); a value the format's options refuse by a `...ConstraintError` naming the
 * option, or the rule every network format holds a network to. A reference and a URI Template
 * outside the format's `minLength` and `maxLength`, by default more than 8,192 code points, are
 * refused so too, before the text is read, as is a mailbox with `allowDotAtomDomain`, and the error
 * carries the `bound` and the `count`, in code points. A value no text spells is refused by an
 * `InternetTextError`. Punycode of more than 256 code points, read or written, passes a limit no
 * option moves, and is refused by a `PunycodeLimitError` carrying the `limit` and its `bound`, and
 * the `index` 0 of a text read. The kinds of a family are one union, `...ParserError`, with a
 * guard, `is...ParserError`. An option that is a list is the set it holds: an empty list that
 * admits (`within`, `schemes`) makes no format, and an empty `excluding` excludes nothing. A
 * factory reads each option once, and a refusal's methods once, where the format is made. A refusal
 * holds nothing of the text, so that it is safe to log: no message, field or cause holds a
 * character of it or a value read from it.
 *
 * A host name is judged by IDNA2008 at the runtime's Unicode version, {@link idnaUnicodeVersion},
 * so a name with a character new in a version is refused by a runtime of the version before. The
 * runtimes supported are those of Unicode 15.0 or later, or of the oldest version the installed
 * `@ltr8/unicode-identifier` carries where that is later. On an older one a label beyond ASCII is
 * not judged, and every read of one, `tryRead` and `isValid` among them, throws an `Error`
 * saying so; nothing else is promised there. A runtime whose `normalize` is of an older version
 * than its character properties is supported too, and refuses the few characters new since that
 * its `normalize` would order or compose.
 *
 * This is the whole surface, an explicit list.
 */

// What every format shares: a list option's violations.
export type { OptionRule, OptionViolation } from './addressFormat.js';

// IPv4 and IPv6 addresses: the values, their octets, and their formats.
export {
  ipv4AddressFromBytes,
  ipv4AddressToBytes,
  ipv6AddressFromBytes,
  ipv6AddressToBytes,
  type InternetAddress,
  type Ipv4Address,
  type Ipv6Address,
} from './address.js';
export {
  IPV4_ADDRESS_READ_REFUSAL,
  IPV4_ADDRESS_WRITE_REFUSAL,
  IPV6_ADDRESS_READ_REFUSAL,
  IPV6_ADDRESS_WRITE_REFUSAL,
  ipv4AddressFormat,
  ipv4AddressOptionViolations,
  ipv6AddressFormat,
  ipv6AddressOptionViolations,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  type Ipv4AddressFormat,
  type Ipv4AddressFormatOptions,
  type Ipv4AddressReadRefusal,
  type Ipv4AddressValue,
  type Ipv4AddressWriteRefusal,
  type Ipv6AddressFormat,
  type Ipv6AddressFormatOptions,
  type Ipv6AddressReadRefusal,
  type Ipv6AddressValue,
  type Ipv6AddressWriteRefusal,
  type ResolvedIpv4AddressFormatOptions,
  type ResolvedIpv6AddressFormatOptions,
} from './addressFormat.js';

// CIDR networks: the values, what one holds, the reads that admit host bits, and their formats.
export {
  ALL_IPV4_NETWORK,
  ALL_IPV6_NETWORK,
  ipv4Network,
  ipv6Network,
  isValidIpv4Network,
  isValidIpv6Network,
  networkContains,
  networkFamilyBits,
  networkHalves,
  networkHostBitsAreZero,
  networkOverlaps,
  networkPrefix,
  networkPrefixLength,
  parseIpv4Network,
  parseIpv6Network,
  tryParseIpv4Network,
  tryParseIpv6Network,
  type CidrNetwork,
  type Ipv4Network,
  type Ipv6Network,
} from './cidr.js';
export {
  IPV4_NETWORK_READ_REFUSAL,
  IPV4_NETWORK_WRITE_REFUSAL,
  IPV6_NETWORK_READ_REFUSAL,
  IPV6_NETWORK_WRITE_REFUSAL,
  ipv4NetworkFormat,
  ipv4NetworkOptionViolations,
  ipv6NetworkFormat,
  ipv6NetworkOptionViolations,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_NETWORK_FORMAT,
  type CidrBoundConstraint,
  type CidrListConstraint,
  type Ipv4NetworkFormat,
  type Ipv4NetworkFormatOptions,
  type Ipv4NetworkReadRefusal,
  type Ipv4NetworkValue,
  type Ipv4NetworkWriteRefusal,
  type Ipv6NetworkFormat,
  type Ipv6NetworkFormatOptions,
  type Ipv6NetworkReadRefusal,
  type Ipv6NetworkValue,
  type Ipv6NetworkWriteRefusal,
  type ResolvedIpv4NetworkFormatOptions,
  type ResolvedIpv6NetworkFormatOptions,
} from './networkFormat.js';

// EUI-48 and EUI-64 addresses: their format, of either width.
export {
  EUI_READ_REFUSAL,
  EUI_WRITE_REFUSAL,
  euiFormat,
  STANDARD_EUI_FORMAT,
  type EuiFormat,
  type EuiFormatOptions,
  type EuiReadRefusal,
  type EuiValue,
  type EuiWidth,
  type EuiWriteRefusal,
  type ResolvedEuiFormatOptions,
} from './mac.js';

// Host names: the value, its A-label form, and its format.
export { hostNameAscii, isIdnHostName, type HostName } from './hostName.js';
export {
  HOST_NAME_READ_REFUSAL,
  HOST_NAME_WRITE_REFUSAL,
  hostNameFormat,
  STANDARD_HOST_NAME_FORMAT,
  type HostNameFormat,
  type HostNameFormatOptions,
  type HostNameReadRefusal,
  type HostNameValue,
  type HostNameWriteRefusal,
  type ResolvedHostNameFormatOptions,
} from './hostNameFormat.js';

// Hosts: a host name or an address, and their format.
export { hostKind, type Host, type HostKind } from './host.js';
export {
  HOST_READ_REFUSAL,
  HOST_WRITE_REFUSAL,
  hostFormat,
  STANDARD_HOST_FORMAT,
  type HostFormat,
  type HostFormatOptions,
  type HostReadRefusal,
  type HostValue,
  type HostWriteRefusal,
  type ResolvedHostFormatOptions,
} from './hostFormat.js';

// A host and port: the value, its parts, and its format.
export { hostPort, hostPortHost, hostPortPort, type HostPort } from './hostPort.js';
export {
  HOST_PORT_READ_REFUSAL,
  HOST_PORT_WRITE_REFUSAL,
  hostPortFormat,
  hostPortOptionViolations,
  STANDARD_HOST_PORT_FORMAT,
  type HostPortBoundConstraint,
  type HostPortFormat,
  type HostPortFormatOptions,
  type HostPortReadRefusal,
  type HostPortValue,
  type HostPortWriteRefusal,
  type ResolvedHostPortFormatOptions,
} from './hostPortFormat.js';

// URI and IRI references: the values, their components, and their format.
export {
  iriComponents,
  isRelativeIri,
  isUcschar,
  type Iri,
  type IriAuthority,
  type IriComponents,
  type IriHost,
  type IriHostKind,
  type Uri,
} from './iri.js';
export {
  IRI_READ_REFUSAL,
  IRI_WRITE_REFUSAL,
  iriFormat,
  iriOptionViolations,
  STANDARD_IRI_FORMAT,
  STANDARD_URI_FORMAT,
  type IriFormat,
  type IriFormatOptions,
  type IriHoldsConstraint,
  type IriReadRefusal,
  type IriValue,
  type IriWriteRefusal,
  type ResolvedIriFormatOptions,
} from './iriFormat.js';

// URI Templates: the value, its expansion, and its format.
export {
  expandUriTemplate,
  type UriTemplate,
  type UriTemplateLevel,
  type UriTemplateValue,
  type UriTemplateVariables,
} from './uriTemplate.js';
export {
  STANDARD_URI_TEMPLATE_FORMAT,
  URI_TEMPLATE_READ_REFUSAL,
  URI_TEMPLATE_WRITE_REFUSAL,
  uriTemplateFormat,
  uriTemplateOptionViolations,
  type ResolvedUriTemplateFormatOptions,
  type UriTemplateFormat,
  type UriTemplateFormatOptions,
  type UriTemplateReadRefusal,
  type UriTemplateValueFunction,
  type UriTemplateWriteRefusal,
} from './uriTemplateFormat.js';

// Mailboxes: the value, its parts, and its format.
export { mailboxDomain, mailboxLocalPart, type Mailbox } from './mailbox.js';
export {
  MAILBOX_READ_REFUSAL,
  MAILBOX_WRITE_REFUSAL,
  mailboxFormat,
  STANDARD_MAILBOX_FORMAT,
  type MailboxFormat,
  type MailboxFormatOptions,
  type MailboxReadRefusal,
  type MailboxValue,
  type MailboxWriteRefusal,
  type ResolvedMailboxFormatOptions,
} from './mailboxFormat.js';

// IDNA2008 over one label of a domain name: the derived property, the Bidi rule and Punycode,
// which is read as text of its own.
export {
  idnaCharacterViolation,
  idnaPermitted,
  idnaProperty,
  type IdnaCharacterViolation,
  type IdnaRule,
  type IdnaViolation,
} from './idna.js';
export type { IdnaProperty } from './derivedProperty.js';
export { idnaBidiViolation, idnaHasRightToLeft } from './bidi.js';
export {
  decodePunycode,
  encodePunycode,
  parsePunycode,
  punycodeRefusal,
  writePunycode,
} from './punycode.js';
export { idnaUnicodeVersion } from './hostUnicode.js';

// Why and where a text was refused, which option refused a value, which limit a text passed, and
// what value has no text; and each family's refusals as one union, with its guard.
export {
  CidrConstraintError,
  CidrSyntaxError,
  HostPortConstraintError,
  HostPortSyntaxError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  IriConstraintError,
  InternetTextError,
  IriSyntaxError,
  isCidrNetworkParserError,
  isHostParserError,
  isHostPortParserError,
  isInternetAddressParserError,
  isIriReferenceParserError,
  isMailboxParserError,
  isPunycodeParserError,
  isUriTemplateParserError,
  MacAddressSyntaxError,
  MailboxConstraintError,
  MailboxSyntaxError,
  PunycodeLimitError,
  PunycodeSyntaxError,
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  UriTemplateSyntaxError,
  type CidrConstraint,
  type CidrNetworkParserError,
  type CidrSyntaxReason,
  type HostParserError,
  type HostPortConstraint,
  type HostPortParserError,
  type HostPortSyntaxReason,
  type HostSyntaxReason,
  type InternetAddressConstraint,
  type InternetAddressParserError,
  type InternetAddressSyntaxReason,
  type InternetTextReason,
  type IriConstraint,
  type IriGrammar,
  type IriReferenceParserError,
  type IriSyntaxReason,
  type MacAddressSyntaxReason,
  type MailboxConstraint,
  type MailboxParserError,
  type MailboxSyntaxReason,
  type PunycodeLimit,
  type PunycodeLimitRefusal,
  type PunycodeParserError,
  type PunycodeRefusal,
  type PunycodeSyntaxReason,
  type PunycodeSyntaxRefusal,
  type UriTemplateConstraint,
  type UriTemplateExpansionReason,
  type UriTemplateParserError,
  type UriTemplateSyntaxReason,
} from './errors.js';
