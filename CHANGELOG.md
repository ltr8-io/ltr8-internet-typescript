# Changelog

What each version of `@ltr8/internet` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## 1.1.0 - YYYY-MM-DD

The parsers are formats, which read and write under one set of options
(ltr8-io/ltr8-io-standards#99). This breaks every caller of 1.0's reads; the README's "From 1.0"
gives each removed name its replacement.

- A format of each form, made by `ipv4AddressFormat`, `ipv6AddressFormat`, `ipv4NetworkFormat`,
  `ipv6NetworkFormat`, `euiFormat`, `hostNameFormat`, `hostFormat`, `hostPortFormat`,
  `mailboxFormat`, `iriFormat` and `uriTemplateFormat`, frozen, with `STANDARD_IPV4_ADDRESS_FORMAT`
  and the rest, each the format of no option, and `STANDARD_URI_FORMAT`, of the grammar `URI`. They
  replace every `parse...`, `tryParse...` and `isValid...` of a form, every `...Parser`, and
  `eui48Text` and `eui64Text`, which are gone. `parsePunycode`, and `parseIpv4Network` and
  `parseIpv6Network` with their `tryParse` and `isValid`, are kept. An EUI-64 is read by a
  `euiFormat` of the `width` `EUI_64`, and a URI by an `iriFormat` of the `grammar` `URI`,
  which replaces `uriParser` and `uriOptionViolations`.
- The types of a parser's options are gone with the parsers: `InternetAddressParserOptions`,
  `CidrNetworkParserOptions`, `HostNameParserOptions`, `HostPortParserOptions`,
  `MailboxParserOptions`, `IriParserOptions`, `UriTemplateParserOptions`,
  `ResolvedInternetAddressParserOptions`, `ResolvedCidrNetworkParserOptions`,
  `ResolvedHostNameParserOptions`, `ResolvedHostPortParserOptions`,
  `ResolvedMailboxParserOptions`, `ResolvedIriParserOptions` and
  `ResolvedUriTemplateParserOptions`. A caller writes a format's options type in their place:
  `Ipv4AddressFormatOptions` for `InternetAddressParserOptions<Ipv4Network>` and
  `Ipv6AddressFormatOptions` for `InternetAddressParserOptions<Ipv6Network>`,
  `Ipv4NetworkFormatOptions` and `Ipv6NetworkFormatOptions` for `CidrNetworkParserOptions` of
  each, `HostNameFormatOptions`, `HostPortFormatOptions`, `MailboxFormatOptions`,
  `IriFormatOptions` and `UriTemplateFormatOptions` for the rest, and the `Resolved...` of each
  for its `Resolved...ParserOptions`. `ipv4AddressOptionViolations`,
  `ipv6AddressOptionViolations`, `ipv4NetworkOptionViolations`, `ipv6NetworkOptionViolations`,
  `hostPortOptionViolations`, `iriOptionViolations` and `uriTemplateOptionViolations` take those
  `...FormatOptions`, where they took the `...ParserOptions`.
- The EUI format is named after the hub's name for what it reads, an EUI, as in every port:
  `euiFormat`, `EuiFormat`, `EuiFormatOptions`, `EuiWidth`, `EuiValue`, `EuiReadRefusal`,
  `EuiWriteRefusal`, `EUI_READ_REFUSAL`, `EUI_WRITE_REFUSAL` and `STANDARD_EUI_FORMAT`, of an
  EUI-48 unless its `width` is `EUI_64`. No `MacAddress...` name of a format is exported. 1.0's
  `MacAddressSyntaxError` and `MacAddressSyntaxReason` keep their names.
- A format reads by `read`, `tryRead`, `readValue`, `tryReadValue`, `readString`, `tryReadString`
  and `isValid`, each of a whole text or of a range of one, every index into the text given; and
  writes by `write`, `writeParts` (`writeIpv4` and `writeIpv6` of a host and of a host and port) and
  `writeString`, with `isWritable`, `isWritableParts` and `isWritableString`. A range that is none
  is a `RangeError` of every read, a quiet one too.
- `readValue` hands a caller's value function the parts a format read: an address's bits, a
  network's prefix bits and length, an EUI's bits, a host name's range and whether it is
  internationalized, a host's and a host and port's member by one function a kind, a mailbox's
  `@`, a reference's component bounds, and a template's level. `writeParts` takes back those that
  are numbers. A value function that answers `null` or `undefined` is a `TypeError`.
- A write refuses what the same format's read would refuse, for the same reason, index or
  constraint, and its read reads back what it writes. A write judges the length of the text it
  writes, where 1.0's `parser.violation` judged no length. A write takes only a value of its form's
  shape and grammar, as a read makes one, and any other is a `TypeError`: 1.0's `violation` of a
  reference or a template judged neither. A check, `isWritable` and the rest, answers whether the
  write would answer a text, calls no refusal, and answers `false` for what is no value, where the
  write throws `TypeError`. A check never throws for the value it is given, but what the caller's
  own code throws. A check and a write read each field of a value once, an array by index, and
  judge and spell what they read.
- A factory reads each option once, into a copy that it judges, keeps and states, a list by index
  over one read of its `length`. 1.0's parsers read some options more than once, and a list through
  its iterator, so that a getter or an iterator could pass the checks and hand the parser something
  else. A refusal's methods are read once, where the format is made, and called with the caller's
  refusal as `this`; a method reassigned after then changes nothing.
- Octets are read through the runtime's own typed-array accessors, by `ipv4AddressFromBytes`,
  `ipv6AddressFromBytes` and an EUI's write and check: a subclass's `length`, iterator,
  `subarray` or species is not called, a `Uint8Array` of another realm is taken, and a view over a
  detached buffer or out of its buffer's bounds holds no octets. A proxy of a `Uint8Array`, revoked
  or not, is no `Uint8Array`, and a `TypeError`. A typed array of another type, or a `DataView`,
  given `Uint8Array.prototype` is no `Uint8Array`, and a `TypeError`, where 1.0 read its elements as
  octets: `ipv4AddressFromBytes` of a `Float64Array(4)` of 1.5 given that prototype answered
  `'1.5.1.5.1.5.1.5'`.
- An expansion reads a list's `length` once and each member once by index, and a `Map` by the
  runtime's own `forEach`: 1.0 checked a list through its iterator and spelled it by index.
- `IriConstraintError`, `MailboxConstraintError` and `UriTemplateConstraintError` of a length
  carry `count` beside `bound`, the text's length in code points: of the range read, or of the
  text a write would have written. Their messages are 1.0's.
- A reference's value function is handed `undefined` for the position of a part the reference
  lacks, and a reference's `constraint` refusal `undefined` for the scheme's end where it has no
  scheme.
- `readRefusal` and `writeRefusal`, options of a caller's own: what a format throws in place of
  what it refuses. `IPV4_ADDRESS_READ_REFUSAL`, `IPV4_ADDRESS_WRITE_REFUSAL` and the like are the
  library's, which a caller spreads to keep some of them. A read's refusal is handed the text, the
  range, the format and why; a write's the text it would have written and the format. A length is
  handed its constraint, the count and the bound; a network's prefix length out of bounds, and a
  port, to `bound`; a network with host bits to `hostBits`, with its prefix length.
- A host and port's `syntax` refusal, of a read and of a write, is handed the host's reason last,
  a `HostSyntaxReason` or `undefined` (ltr8-io/ltr8-io-standards#114): the reason of the host's own
  refusal under the format's options, `refuseIdn` among them, for `HOST` and `HOST_TOO_LONG`, and
  `undefined` for every other reason. A caller's refusal words why the host was refused from it,
  without reading the text again. A refusal written with one parameter fewer keeps working, and is
  handed the argument, which it may leave unread. A call of `HOST_PORT_READ_REFUSAL.syntax` or
  `HOST_PORT_WRITE_REFUSAL.syntax`, as a refusal that delegates to the library's own makes, passes
  the argument, `undefined` where there is none: one that passes the old six, or four, no longer
  type-checks. The library's own refusal throws what it threw, and reads the text again only for
  `HOST` and `HOST_TOO_LONG`, to make the cause.
- `InternetTextError`, a `RangeError`, new: a value a write is given that no text of the form
  spells, with a `reason` of `InternetTextReason`: `EUI_WIDTH`, `PREFIX_LENGTH` or `PORT`. Octets of
  the wrong width given to an EUI's write are refused so, where 1.0's `eui48Text` and `eui64Text`
  threw a `RangeError` with no reason.
- Every `...Refusal` function, every parser's `refusal` and `violation`, and the data types
  `...SyntaxRefusal`, `...ConstraintRefusal` and `...Refusal` are gone, but Punycode's: a refusal is
  an error, or what a caller's refusal makes. `punycodeRefusal` is kept.
- `format.options` states each option in force: `minLength` 0 where it is not given, and a
  mailbox's `minLength` 0 and `maxLength` 1,024 without `allowDotAtomDomain` too. An empty
  `excluding` is unset, and absent, as is an unset `within` or `schemes`. The message of options
  that make no format says "format" where it said "parser".
- A host name's and a host's syntax error read from a range names a label in its `detail` by its
  index in the text given, as its `index` is. The `cause` of a network's, a host and port's and a
  mailbox's syntax error counts its index, and its detail's, from its part's start, in a range as in
  a whole text.
- A `HostSyntaxError`'s `idnaViolation` is frozen wherever the error is made, as its doc said:
  a host name's and a host's read and write left it open, where a host and port's and a mailbox's
  domain froze it. A caller that wrote to it now throws in strict code. The error freezes a copy,
  so that an object a caller gives its constructor is left as it is.
- The `...ParserError` unions and their guards keep their names.
- `encodePunycode` answers `undefined` for a text holding a lone surrogate, where 1.0 wrote it:
  U+D800 as `ib9b`, which every read refuses for `CODE_POINT`. It judges a text's count of code
  points first, then a lone surrogate, before any of it is encoded, then the Punycode's length, the
  hub's order; it gives no reason for any of them. No read of a host name reaches it with one: a
  label holding a surrogate is refused before it is encoded.
- `writePunycode`, new: Punycode written, refused where `encodePunycode` answers `undefined`, in
  the same order (ltr8-io/ltr8-internet#79). Past 256 code points of the text or of its Punycode it
  throws a `PunycodeLimitError` of `TOO_LONG` and the `bound` 256 with no `index`, since a write
  names no place; for a text holding a lone surrogate an `InternetTextError` of `CODE_POINT`.
  Neither holds anything of the text. `parsePunycode`, `decodePunycode`, `punycodeRefusal` and
  `encodePunycode` answer as they did.
- `InternetTextReason` gains `CODE_POINT`, which `writePunycode` alone gives: no format's write,
  and no `unwritable` of a caller's refusal, which is handed an `InternetTextReason`, is given it,
  so a caller's arm for it there is never taken. This breaks every caller that matches the type
  exhaustively, such as a `switch` whose `default` assigns the reason to `never`: it adds a case
  for `CODE_POINT`, or keeps a default that takes any reason.
- `PunycodeLimitError`'s `index` is declared `index?: number`, where it was `index: number`, and
  the constructor takes `undefined` for it: of a text written the property is absent, as on every
  other error of the library with no index, and of a text read it is 0, as it was. This breaks
  every caller that types it as a `number`, such as `const at: number = error.index`: it writes
  `error.index ?? 0` of a read's, or checks `'index' in error`.
- The four options that narrowed a read and were on where unset are renamed, their sense
  inverted, and refuse as syntax (ltr8-io/ltr8-internet#80). This breaks every caller that set one
  of them, gave a format a refusal of its own with a `constraint` method for a host name or a host
  and port, or matched one of the four constraints or `HostNameConstraintError`:
  - `allowIdn` of `hostNameFormat` and `hostPortFormat` is `refuseIdn`, `allowNoPort` is
    `refuseNoPort`, and `allowRelative` and `allowFragment` of `iriFormat` are `refuseRelative` and
    `refuseFragment`. Each is false where unset, and `format.options` states it so. A caller that
    set `allowIdn: false` sets `refuseIdn: true`, and so for each; one that set one `true`, or left
    it unset, sets nothing. No old name is kept beside the new, and none is honoured: a factory
    given one, or `hostPortOptionViolations` or `iriOptionViolations`, of any value but `undefined`,
    throws a `TypeError`, `allowIdn is removed: refuseIdn takes its place` and the like, before any
    other option is read, so that a caller who narrowed a read by it is told and not widened. A
    format that never took it leaves it, as every other option it does not take.
  - A text one refuses is a syntax error, with a reason and an index, in its place in the order the
    text is read and before every constraint but a length: a host name's `INTERNATIONALIZED_LABEL`,
    a reason new to `HostSyntaxReason`, at the start of the first label that begins `xn--` in any
    case or holds a character beyond ASCII, judged after the label's size where that alone refuses
    it and before IDNA's rules; a host and port's `HOST` at that label, its `cause` the host's
    `INTERNATIONALIZED_LABEL`, and `MISSING_PORT`, new to `HostPortSyntaxReason`, at the text's
    length, after the host and before the port's characters; and a reference's `MISSING_SCHEME`,
    new to `IriSyntaxReason`, at 0, once the delimiters are found and before every component, and
    `FRAGMENT`, new too, at the first `#`, after the query and before the fragment's characters.
    Under the URI grammar `NON_ASCII` comes before either, wherever it stands. A write refuses a
    value as the read of its text does, a host name's U-labels whatever spelling was read, and hands
    the index into the text it would have written. A caller that caught a `HostNameConstraintError`
    or a `...ConstraintError` of one of the four catches the format's `...SyntaxError` and reads
    its `reason`.
  - The constraints `ALLOW_IDN`, `ALLOW_NO_PORT`, `ALLOW_RELATIVE` and `ALLOW_FRAGMENT` are gone,
    with their messages, from `HostPortConstraint` and `IriConstraint`. The host name has no
    constraint left, so `HostNameConstraint` and `HostNameConstraintError` are gone, and
    `HostParserError` is `HostSyntaxError` alone, `isHostParserError` kept. `HostPortFlagConstraint`
    is gone, and the `constraint` method of `HostNameReadRefusal`, `HostNameWriteRefusal`,
    `HostPortReadRefusal` and `HostPortWriteRefusal`: a refusal of a caller's own drops it, and is
    handed the four's refusals by `syntax`. An `IriReadRefusal`'s `constraint` is handed `SCHEMES`
    alone.
- A constraint error's `bound` is the figure of the option that was broken, wherever that figure is
  a whole number (ltr8-io/ltr8-io-standards#118), as a caller's refusal is handed it, and never a
  figure read from the text:
  - `HostPortConstraintError` gains `bound`, the `minPort` or `maxPort` the port was held to, for
    `MIN_PORT` and `MAX_PORT`, where it had the `constraint` alone.
  - `CidrConstraintError` gains `bound`, the `minPrefix` or `maxPrefix` the prefix length was held
    to, for `MIN_PREFIX` and `MAX_PREFIX`. It is absent for `ZERO_HOST_BITS`, `WITHIN` and
    `EXCLUDING`, which have no such figure, as an `IriConstraintError`'s is for `SCHEMES` and an
    `InternetAddressConstraintError` has none.
  - `UriTemplateConstraintError` of `MAX_LEVEL` has the `bound`, the format's `maxLevel`, where it
    had none. Its message states the bound alone, where it stated the template's level too, a
    figure read from the text: `the template is of a level above the maximum, level 1`.
  - A caller that told a length's refusal from another by `'bound' in error` tells them by its
    `constraint`, or by `'count' in error`. The constructors change, a break for a caller that
    makes one: `new HostPortConstraintError(constraint, bound)` takes the bound,
    `new CidrConstraintError('MIN_PREFIX', bound)` takes it for the two bounds and no other, and
    `new UriTemplateConstraintError('MAX_LEVEL', bound)` takes the bound alone, where it took the
    level and the bound. The hooks are handed what they were.
- With none of the four options set, no answer of a read changes: every text is read or refused as
  1.0 read or refused it, for the same reason, index and constraint. The conformance suite is the
  hub's at `fca64b7`, of version 3 of its case format.

## 1.0.1 - 2026-12-17

- Depends on `@ltr8/unicode-identifier` 1.1.0 or later, where it took 1.0.1. 1.1.0 carries data
  from Unicode 15.0, so a host name beyond ASCII is read on an engine of Unicode 15.0 or 15.1,
  where 1.0.1 read it from 16.0 alone. The code is 1.0.0's, and its tests pass with either.

## 1.0.0 - 2026-12-17

The first release. It reads the text forms of network identifiers, each to its standard: URI and IRI
references, IPv4 and IPv6 addresses, CIDR networks, EUI-48 and EUI-64 addresses, host names by
IDNA2008, hosts, hosts with a port, mailboxes and URI Templates, which it also expands. It depends on
`@ltr8/unicode-identifier` and `@ltr8/unicode-units`, and on nothing else. Its declarations need
TypeScript 5.7 or later.

- **Values.** An address, a network, a host name, a host and a host and port are each their
  canonical text under a branded `string` type, and a reference and a mailbox the text as written;
  an EUI and an address's octets are a `Uint8Array<ArrayBuffer>`; a URI Template is frozen plain
  data. `networkHalves` answers the halves
  of a network's block with no host bit, the lower first: `10.1.2.3/8` halves to `10.0.0.0/9` and
  `10.128.0.0/9`.
- **Reads.** Each format has a raising read, a `tryParse…` that answers `undefined`, an
  `isValid…`, and a refusal function that answers why and where a text is refused as frozen data,
  without raising. A parser made from options has the same four and its `options`, and, but a mailbox's, a
  `violation` that judges a value by them.
- **Refusals.** Each format's syntax error and constraint error, or limit error, make a union with a
  guard that stands for catching every refusal of its parse: `InternetAddressParserError`,
  `CidrNetworkParserError`, `HostParserError`, `HostPortParserError`, `IriReferenceParserError`,
  `MailboxParserError`, `PunycodeParserError` and `UriTemplateParserError`, with
  `isInternetAddressParserError` and the like. The EUIs have one kind and no union, and
  `UriTemplateExpansionError` is in none. A minor version may add a kind of refusal, as it may add a
  reason or a constraint, so a caller that matches every kind keeps a default case.
- **What a refusal holds.** A refusal gives its reason, its index and the option broken, and
  nothing of the text: no message, field or cause holds a character of it, quoted, named `U+XXXX`
  or otherwise, nor a value read from it, so it is safe to log. A `detail` and an IDNA violation's
  `message` name a label or a character by its index. A caller that shows the text quotes it
  itself, with `@ltr8/unicode-units`' `quote`, and masks what it must.
- **Lengths.** A reference and a URI Template are read to 8,192 code points, and a mailbox with
  `allowDotAtomDomain` to 1,024, unless a parser sets `maxLength`, to 65,536 and 8,192 at most. A
  length refused is a constraint, `MIN_LENGTH` or `MAX_LENGTH`, whose `bound` is the figure the text
  was held to; every other constraint has no `bound`. A label's 63, a name's 253 and a local part's
  64 count octets, as their standards state them.
- **Punycode.** Punycode past 256 code points, read or written, is a limit that no option moves:
  `parsePunycode` throws a `PunycodeLimitError`, a `RangeError`, with `limit` `'TOO_LONG'`, `bound`
  256 and `index` 0, `punycodeRefusal` answers a `PunycodeLimitRefusal`, and `encodePunycode`
  answers `undefined`.
- **Unicode.** A host name beyond ASCII is judged by the runtime's version of Unicode, which
  `idnaUnicodeVersion()` answers.
