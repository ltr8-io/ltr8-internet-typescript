# Changelog

What each version of `@ltr8/internet` changed. Its `MAJOR.MINOR` is the project's, the same in every
port; its patch is this port's own.

## Unreleased

**`networkHalves` halves the network's block** (ltr8-io/ltr8-internet#48): a prefix's host bits are
cleared before it is split, as the Go, the Rust and the Python do, so `10.1.2.3/8` halves to `10.0.0.0/9` and
`10.128.0.0/9`. It copied the prefix as written, so that `10.128.0.0/8` gave `10.128.0.0/9` twice. A
network with no host bit halves as before.

**A limit is a kind of refusal of its own**, beside syntax and a constraint (ltr8-io-standards
`docs/limits.md`): syntax, the text must change; a constraint, an option moves it; a limit, no
option moves it. What a caller sees:

- Punycode past 256 code points is refused by a new `PunycodeLimitError`, a `RangeError`, with
  `limit` `'TOO_LONG'`, `bound` 256 and `index` 0, and `punycodeRefusal` answers
  `PunycodeLimitRefusal`, `{ limit, bound, index }`, a member of the new `PunycodeRefusal`. It was
  a `PunycodeSyntaxError` of the reason `TOO_LONG`, which is no longer a `PunycodeSyntaxReason`. A
  host name never reaches it: a label past 63 octets is `LABEL_TOO_LONG` first. `encodePunycode`
  answers `undefined` past it, as before.
- A constraint on a length, `MIN_LENGTH` or `MAX_LENGTH`, carries the figure the text was held to
  as `bound`: on `IriConstraintError`, `MailboxConstraintError` and `UriTemplateConstraintError`,
  and on their refusals as data, `{ constraint: 'MAX_LENGTH', bound: 8192 }`. Every other
  constraint has no `bound` property. The constructors of the three take the bound.
- Each family that shares a syntax error is a union with a guard, which stands for catching every
  refusal of its parse: `InternetAddressParserError`, `CidrNetworkParserError`, `HostParserError`,
  `HostPortParserError`, `IriReferenceParserError`, `MailboxParserError`, `PunycodeParserError`
  and `UriTemplateParserError`, with `isInternetAddressParserError` and the like. The EUIs have one
  kind and no union, and `UriTemplateExpansionError` is in none.
- A minor version may add a kind of refusal, as it may add a reason or a constraint: a caller that
  matches every kind keeps a default case.

**A refusal holds nothing of the input** (ltr8-io/ltr8-internet#49), so that it is safe to log. What
breaks, beside the builds before it:

- Removed fields: `text` from `HostSyntaxError`, `HostSyntaxRefusal`, `IriSyntaxError` and
  `IriSyntaxRefusal`; `address` from `InternetAddressConstraintError` and its refusal, `network`
  from `CidrConstraintError` and its refusal, `hostName` from `HostNameConstraintError` and its
  refusal, `hostPort` from `HostPortConstraintError` and its refusal, `iri` from
  `IriConstraintError` and its refusal, and `template` from `UriTemplateConstraintError` and its
  refusal; `variable` from `UriTemplateExpansionError`; and `codePoint` from `IdnaViolation` and
  `IdnaCharacterViolation`. A caller that wants the text has it; one that wants the value a
  constraint refused reads the text again with a parser of no such option, or `parse...`; one that
  wants a variable's name or a character finds it at the `index` in its own template or label.
- Changed messages: no message quotes the text, and none masks a password, since none holds one.
  A host name's refusal said `not a host name: label character at index 1 in "a_b.example"`, and
  says `not a host name: label character at index 1`; a network parser's said
  `"10.1.0.0/8" has a bit set past its prefix`, and says
  `the network has a bit set past its prefix`.
- Changed details: the `detail` of a `HostSyntaxError` and of an `IriSyntaxError`, and the
  `message` of an IDNA violation, name a label or a character by its index, never write it or its
  `U+XXXX` name, and a host name's suggests no spelling to write instead. A label refused for its
  `_` said `has the label "a_b", which holds "_", ...`, and says
  `has a label at index 0 that holds a character other than a letter, a digit or a hyphen`.
- The constructors of the errors take no text.

A caller that shows the text quotes it itself, with `@ltr8/unicode-units`' `quote`, and masks
what it must.

The first release. It reads the text forms of network identifiers, each to its standard: URI and IRI
references, IPv4 and IPv6 addresses, CIDR networks, EUI-48 and EUI-64 addresses, host names, hosts,
hosts with a port, mailboxes and URI Templates. Its declarations need TypeScript 5.7 or later. It
depends on `@ltr8/unicode-identifier` and `@ltr8/unicode-units`. The lengths a reference, a URI
Template and a mailbox with `allowDotAtomDomain` are held to, the library's own, count code points,
and Punycode is read and written to 256 code points.
