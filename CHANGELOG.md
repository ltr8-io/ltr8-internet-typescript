# Changelog

What each version of `@ltr8/internet` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## Unreleased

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
