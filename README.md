# @ltr8/internet

`@ltr8/internet` is a TypeScript library for the text forms of network identifiers, each to its
standard: URI and IRI references ([RFC 3986](https://www.rfc-editor.org/rfc/rfc3986),
[RFC 3987](https://www.rfc-editor.org/rfc/rfc3987)), IPv4 addresses as RFC 3986 writes them, IPv6
addresses ([RFC 4291](https://www.rfc-editor.org/rfc/rfc4291),
[RFC 5952](https://www.rfc-editor.org/rfc/rfc5952)), CIDR networks
([RFC 4632](https://www.rfc-editor.org/rfc/rfc4632)), EUI-48 and EUI-64 addresses
([RFC 9542](https://www.rfc-editor.org/rfc/rfc9542)), host names
([RFC 1123](https://www.rfc-editor.org/rfc/rfc1123), and IDNA2008:
[RFC 5890](https://www.rfc-editor.org/rfc/rfc5890),
[RFC 5891](https://www.rfc-editor.org/rfc/rfc5891),
[RFC 5892](https://www.rfc-editor.org/rfc/rfc5892),
[RFC 5893](https://www.rfc-editor.org/rfc/rfc5893) and the Punycode of
[RFC 3492](https://www.rfc-editor.org/rfc/rfc3492)), hosts, hosts with a port, mailboxes
([RFC 5322](https://www.rfc-editor.org/rfc/rfc5322)). Each is a short text that names something on
a network, and its standard gives the grammar the text is judged by.

It is the TypeScript port of the ltr8-internet project, one library in several languages, whose hub
is [ltr8-io/ltr8-internet](https://github.com/ltr8-io/ltr8-internet). The documentation of the ltr8
libraries is published at https://ltr8.io.

The current release is 1.0.1, on npm:

```sh
npm install @ltr8/internet
```

## Use

```ts
import {
  hostKind,
  hostNameAscii,
  hostPortHost,
  hostPortPort,
  iriComponents,
  ipv4AddressFormat,
  networkContains,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV4_NETWORK_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_URI_FORMAT,
} from '@ltr8/internet';

STANDARD_IPV6_ADDRESS_FORMAT.read('2001:DB8:0:0::1'); // '2001:db8::1'
STANDARD_IPV4_ADDRESS_FORMAT.tryRead('0177.0.0.1'); // undefined: no leading zero
networkContains(
  STANDARD_IPV4_NETWORK_FORMAT.read('192.0.2.0/24'),
  STANDARD_IPV4_ADDRESS_FORMAT.read('192.0.2.7'),
); // true

STANDARD_HOST_NAME_FORMAT.read('xn--bcher-kva.Example'); // 'bücher.example'
hostNameAscii(STANDARD_HOST_NAME_FORMAT.read('bücher.example')); // 'xn--bcher-kva.example'
hostKind(STANDARD_HOST_FORMAT.read('[2001:db8::1]')); // 'IPV6'

const server = STANDARD_HOST_PORT_FORMAT.read('[2001:db8:0::1]:443'); // '[2001:db8::1]:443'
hostPortHost(server); // '2001:db8::1'
hostPortPort(server); // 443

iriComponents(STANDARD_URI_FORMAT.read('https://example.com/a?q#f')).path; // '/a'

// A range of a larger text, every index counted in the larger text.
STANDARD_IPV4_ADDRESS_FORMAT.readString('host=192.0.2.7;', 5, 14); // '192.0.2.7'
STANDARD_IPV4_ADDRESS_FORMAT.readValue('192.0.2.7', (bits) => bits); // 3221225991, 0xc0000207
STANDARD_IPV4_ADDRESS_FORMAT.writeParts(0xc0000207); // '192.0.2.7'
```

Each form is read and written by a format. `ipv4AddressFormat(options)` and the rest make one,
frozen, and `STANDARD_IPV4_ADDRESS_FORMAT` and the rest are each made with no option. A read returns
the value or refuses the text: it never rewrites the text into something it would accept. A value
is its canonical text, a string under a type of its own, so two are the same exactly when they are
`===`. An EUI is its octets, a `Uint8Array`, and a URI Template is frozen plain data.

| Form                         | Format                                      | Standard                                                            |
| ---------------------------- | ------------------------------------------- | ------------------------------------------------------------------- |
| URI reference, IRI reference | `iriFormat`, its `grammar` `URI` or `IRI`   | RFC 3986 Appendix A, RFC 3987 §2.2                                  |
| IPv4, IPv6 address           | `ipv4AddressFormat`, `ipv6AddressFormat`    | RFC 3986's `IPv4address`; RFC 4291 §2.2, written in RFC 5952's form |
| CIDR network                 | `ipv4NetworkFormat`, `ipv6NetworkFormat`    | RFC 4632, RFC 4291 §2.3                                             |
| EUI-48, EUI-64 address       | `euiFormat`, its `width`                    | RFC 9542, with `-` or `:` throughout                                |
| Host name                    | `hostNameFormat`                            | RFC 1123 §2.1, IDNA2008                                             |
| Host                         | `hostFormat`                                | a host name, an IPv4 address or an IPv6 address                     |
| Host and port                | `hostPortFormat`                            | RFC 3986 §3.2.2 and §3.2.3, the host one as above                   |
| Mailbox                      | `mailboxFormat`                             | RFC 5321 §4.1.2's `Mailbox` with a `Dot-string` local part          |
| URI Template                 | `uriTemplateFormat`                         | RFC 6570, all four levels                                           |
| Punycode                     | `parsePunycode`, `writePunycode`, no format | RFC 3492                                                            |

Every format has the same methods, each of a whole text or of a range `[from, to)` of a larger one:

- `read` answers the value, and `tryRead` the value or `undefined`.
- `readString` answers the text as given, the range read, once `read` would admit it, and
  `tryReadString` it or `undefined`. It spells nothing again: `read` answers the value.
- `readValue(text, value)` hands a function of the caller's the parts the format read, and answers
  what it makes; `tryReadValue` it or `undefined`.
- `isValid` answers whether `read` would answer a value.
- `write(value)` answers the canonical text of a value, `writeParts` that of the parts `readValue`
  hands (`writeIpv4` and `writeIpv6` of a host's address), and `writeString(text)` that of a text
  `read` reads. `isWritable`, `isWritableParts` and `isWritableString` answer whether each would
  answer a text.

A format holds a value to its options when it writes it as when it reads it: what its read refuses,
its write refuses, for the same reason, index or constraint. `format.options` states each option in
force.

What `read` answers, and where `readString`, which answers the text as given, coincides with it:

| Format             | `read` answers                                              | They coincide                          |
| ------------------ | ----------------------------------------------------------- | -------------------------------------- |
| IPv4 address       | `Ipv4Address`, the dotted quad                              | always: a dotted quad has one spelling |
| IPv6 address       | `Ipv6Address`, RFC 5952's text                              | where the text given is RFC 5952's     |
| IPv4 network       | `Ipv4Network`, the prefix as a dotted quad, `/`, a length   | always: it has one spelling            |
| IPv6 network       | `Ipv6Network`, the prefix in RFC 5952's text, `/`, a length | where the prefix given is RFC 5952's   |
| EUI-48, EUI-64     | its octets, a `Uint8Array`                                  | never: octets and a text               |
| Host name          | `HostName`, its U-labels, ASCII lower-case                  | where the text given is in that form   |
| Host               | `Host`, its member's text, an IPv6 address unbracketed      | where the text given is in that form   |
| Host and port      | `HostPort`, its text, an IPv6 address bracketed             | where the text given is in that form   |
| Mailbox            | `Mailbox`, the text as written                              | always                                 |
| URI, IRI reference | `Uri` or `Iri`, the text as written                         | always                                 |
| URI Template       | `UriTemplate`, frozen: its text, level and variables' names | never: a record and a text             |

A figure is a `number` where every value it can take is a safe integer, and a `bigint` where not:

- `bigint`: an IPv6 address's 128 bits, in `readValue`, `writeParts` and a host's `writeIpv6`;
  an EUI's bits, 48 or 64 of them, one type for both widths, since an EUI-64 passes 2^53 - 1.
- `number`: an IPv4 address's 32 bits; a prefix length; a port; a template's level; every index,
  every `count` and every `bound` of a refusal, a length's in code points; `minLength`,
  `maxLength`, `minPrefix`, `maxPrefix`, `minPort`, `maxPort` and `maxLevel`.

A position that is absent is `undefined`, and never -1. A reference's value function, an
`IriValue`, is handed `undefined` for `schemeEnd`, `userinfoEnd`, `hostFrom`, `hostTo`, `portAt`,
`queryAt` and `fragmentAt` where the reference has no such part, and a reference's `constraint`
refusal is handed `undefined` for the scheme's end where it has no scheme. A refusal whose reason
names no place has no `index`: a host name's and a host's `NAME_TOO_LONG`, a host and port's
`HOST_TOO_LONG`, and a mailbox's `LOCAL_PART_TOO_LONG` and `DOMAIN_TOO_LONG`.

There is a format with options for every form but a host, which has none: addresses and networks
of each family (`within`, `excluding` and, for a network, `minPrefix` and `maxPrefix`), EUIs
(`width`), host names (`refuseIdn`), hosts with a port (`refuseIdn`, `refuseNoPort`, `minPort`,
`maxPort`), references (`grammar`, `minLength`, `maxLength`, `schemes`, `refuseRelative`,
`refuseFragment`) and URI Templates (`minLength`, `maxLength`, `maxLevel`). `mailboxFormat`'s
`allowDotAtomDomain` and `allowInternationalized` widen what is read instead, as below.

The four options named `refuse...` are false where unset, and narrow what the grammar reads: a text
one refuses is a syntax refusal, with a reason and an index, in its place in the order the text is
read, and before every constraint but a length.

| Option           | Of                            | Refuses                                                                                                | Reason, index                                                                                                                      |
| ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `refuseIdn`      | host names, hosts with a port | a label beginning `xn--` in any case, or holding a character beyond ASCII, a lone surrogate among them | `INTERNATIONALIZED_LABEL` at the label's start; of a host and port, `HOST` there, its `cause` the host's `INTERNATIONALIZED_LABEL` |
| `refuseNoPort`   | hosts with a port             | no `:` after the host, or nothing after it                                                             | `MISSING_PORT`, at the text's length                                                                                               |
| `refuseRelative` | references                    | a reference with no scheme                                                                             | `MISSING_SCHEME`, at 0                                                                                                             |
| `refuseFragment` | references                    | a reference with a fragment, an empty one among them                                                   | `FRAGMENT`, at the first `#`                                                                                                       |

A label `refuseIdn` refuses is judged once the text's own checks are made and the labels before it,
and before IDNA's rules, but for a label refused for its size alone: `BÜCHER.example` is
`INTERNATIONALIZED_LABEL` at 0, and `ab--c.example` is `RESERVED_HYPHENS` at 2. `refuseNoPort` is
judged after the host and before a port's characters, so `example.com:x` is `PORT` at 12.
`refuseRelative` is judged once the delimiters are found and before every component, after a URI's
`NON_ASCII`; `refuseFragment` after every fault before the `#` and before every fault after it, a
URI's `NON_ASCII` apart, which comes first wherever it stands. A write refuses a value as the read
of its text does: a host name's text holds its U-labels, so `refuseIdn` refuses a name with an
internationalized label however it was spelled when read.

A factory reads each option once, into a copy that it judges, keeps and states as the format's
`options`, frozen. A list is read by index over one read of its `length`, never through its
iterator, and a change to the caller's options or lists after the format is made changes nothing.

```ts
const outside = ipv4AddressFormat({
  excluding: [STANDARD_IPV4_NETWORK_FORMAT.read('10.0.0.0/8')],
});
outside.isValid('192.0.2.1'); // true
outside.read('10.1.2.3'); // throws InternetAddressConstraintError, constraint 'EXCLUDING'
```

A network with host bits set, `192.0.2.1/24`, is refused by every network format as
`ZERO_HOST_BITS`. `parseIpv4Network` and `parseIpv6Network` read it, and keep its host bits.

A format refuses through `readRefusal` and `writeRefusal`, options of the caller's own: what it
throws in place of a text or a value it refuses. Each method is handed the text, then the range
for a read, the format, and why, with the figures where a bound was broken. A write's refusal is
handed the text the write would have answered, never the value; its `length` is handed no text,
and its `unwritable`, for a value no text spells, nothing of the value. The library's own are
`IPV4_ADDRESS_READ_REFUSAL`, `IPV4_ADDRESS_WRITE_REFUSAL` and the like, which a caller spreads to
keep some of them. Each method of a caller's refusal is read once, where the format is made, and
must be a function then; it is called with the caller's refusal as `this`, and a method changed or
reassigned after the format is made changes nothing:

```ts
import { IRI_READ_REFUSAL, iriFormat } from '@ltr8/internet';

const references = iriFormat({
  readRefusal: {
    ...IRI_READ_REFUSAL,
    length: (_text, _from, _to, _format, constraint, count, bound) =>
      new RangeError(`${String(count)} code points, past ${constraint} ${String(bound)}`),
  },
});
```

A host and port's `syntax`, of a read and of a write, is handed one argument more, last: the
reason of the host's own refusal, under the format's options, for `HOST` and `HOST_TOO_LONG`, the
reasons whose library error carries the host's refusal as its `cause`, and `undefined` for every
other. So a caller's refusal words why the host was refused without reading the text again: with
`refuseIdn`, `xn--zz:80` is `HOST` at 0 handed `INTERNATIONALIZED_LABEL`, and without it `HOST` at
0 handed `NOT_AN_A_LABEL`. A refusal of a caller's that takes one argument fewer is called as it
was, and is still a `HostPortReadRefusal`. A call of `HOST_PORT_READ_REFUSAL.syntax` or
`HOST_PORT_WRITE_REFUSAL.syntax` passes the argument, `undefined` where there is none: one that
passes the old six, or four, no longer type-checks.

```ts
import { HOST_PORT_READ_REFUSAL, hostPortFormat } from '@ltr8/internet';

const servers = hostPortFormat({
  refuseIdn: true,
  readRefusal: {
    ...HOST_PORT_READ_REFUSAL,
    syntax: (_text, _from, _to, _format, reason, index, hostReason) =>
      new SyntaxError(`${hostReason ?? reason} at ${String(index)}`),
  },
});
```

### From 1.0

Each parser, and each parse function of a form a format reads, is gone:

| 1.0                                                                               | Now                                                                                                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `parseIpv4Address`, `tryParseIpv4Address`, `isValidIpv4Address`                   | `STANDARD_IPV4_ADDRESS_FORMAT.read`, `.tryRead`, `.isValid`                                                             |
| `parseIpv6Address`, `tryParseIpv6Address`, `isValidIpv6Address`                   | `STANDARD_IPV6_ADDRESS_FORMAT.read`, `.tryRead`, `.isValid`                                                             |
| `ipv4AddressParser`, `ipv6AddressParser`                                          | `ipv4AddressFormat`, `ipv6AddressFormat`                                                                                |
| `ipv4NetworkParser`, `ipv6NetworkParser`                                          | `ipv4NetworkFormat`, `ipv6NetworkFormat`                                                                                |
| `parseEui48`, `tryParseEui48`, `isValidEui48`                                     | `STANDARD_EUI_FORMAT.read`, `.tryRead`, `.isValid`                                                                      |
| `parseEui64`, `tryParseEui64`, `isValidEui64`                                     | `euiFormat({ width: 'EUI_64' })`'s `read`, `tryRead`, `isValid`                                                         |
| `eui48Text`, `eui64Text`                                                          | `STANDARD_EUI_FORMAT.write`, `euiFormat({ width: 'EUI_64' }).write`                                                     |
| `parseHostName`, `tryParseHostName`, `isValidHostName`                            | `STANDARD_HOST_NAME_FORMAT.read`, `.tryRead`, `.isValid`                                                                |
| `hostNameParser`                                                                  | `hostNameFormat`                                                                                                        |
| `parseHost`, `tryParseHost`, `isValidHost`                                        | `STANDARD_HOST_FORMAT.read`, `.tryRead`, `.isValid`                                                                     |
| `parseHostPort`, `tryParseHostPort`, `isValidHostPort`                            | `STANDARD_HOST_PORT_FORMAT.read`, `.tryRead`, `.isValid`                                                                |
| `hostPortParser`                                                                  | `hostPortFormat`                                                                                                        |
| `parseMailbox`, `tryParseMailbox`, `isValidMailbox`                               | `STANDARD_MAILBOX_FORMAT.read`, `.tryRead`, `.isValid`                                                                  |
| `mailboxParser`                                                                   | `mailboxFormat`                                                                                                         |
| `parseIri`, `tryParseIri`, `isValidIri`                                           | `STANDARD_IRI_FORMAT.read`, `.tryRead`, `.isValid`                                                                      |
| `parseUri`, `tryParseUri`, `isValidUri`                                           | `STANDARD_URI_FORMAT.read`, `.tryRead`, `.isValid`                                                                      |
| `iriParser`, `uriParser`                                                          | `iriFormat`, `iriFormat({ grammar: 'URI' })`                                                                            |
| `uriOptionViolations`                                                             | `iriOptionViolations({ grammar: 'URI', ... })`                                                                          |
| `parseUriTemplate`, `tryParseUriTemplate`, `isValidUriTemplate`                   | `STANDARD_URI_TEMPLATE_FORMAT.read`, `.tryRead`, `.isValid`                                                             |
| `uriTemplateParser`                                                               | `uriTemplateFormat`                                                                                                     |
| `ipv4AddressRefusal` and each `...Refusal` function, a parser's `refusal`         | the error a read throws, or what a `readRefusal` of the caller's makes                                                  |
| a parser's `violation(value)`                                                     | `isWritable(value)`, and the error `write(value)` throws                                                                |
| the types `...Parser`, `...ParserOptions`, `Resolved...ParserOptions`             | `...Format`, `...FormatOptions`, `Resolved...FormatOptions`                                                             |
| the data types `...SyntaxRefusal`, `...ConstraintRefusal`, `...Refusal`           | gone, but Punycode's, which `punycodeRefusal` answers                                                                   |
| `allowIdn: false`, of a host name and of a host and port                          | `refuseIdn: true`                                                                                                       |
| `allowNoPort: false`                                                              | `refuseNoPort: true`                                                                                                    |
| `allowRelative: false`                                                            | `refuseRelative: true`                                                                                                  |
| `allowFragment: false`                                                            | `refuseFragment: true`                                                                                                  |
| the constraints `ALLOW_IDN`, `ALLOW_NO_PORT`, `ALLOW_RELATIVE`, `ALLOW_FRAGMENT`  | the syntax reasons `INTERNATIONALIZED_LABEL` (of a host and port, `HOST`), `MISSING_PORT`, `MISSING_SCHEME`, `FRAGMENT` |
| `HostNameConstraintError`, `HostNameConstraint`, `HostPortFlagConstraint`         | gone: `HostParserError` is `HostSyntaxError` alone                                                                      |
| a refusal's `constraint` method, of a host name and of a host and port            | gone: the four are handed to `syntax`                                                                                   |
| `allowIdn`, `allowNoPort`, `allowRelative` or `allowFragment` given, of any value | a `TypeError` naming the new option, from the factory and the option check that took it                                 |

`parseIpv4Network`, `parseIpv6Network` and their `tryParse` and `isValid` are kept: they read a
network with its host bits, which no format reads.

A factory, or `hostPortOptionViolations` or `iriOptionViolations`, given one of the four options
gone, of any value but `undefined`, throws a `TypeError` before any other option is read, its
message naming the option that took its place: `allowIdn is removed: refuseIdn takes its place`
and the like. A caller who narrowed a read by one is told and not widened. The old option is never
honoured. A format that never took it, such as `allowIdn` to `iriFormat`, leaves it, as it leaves
every other option it does not take.

## How long a text may be

| What is read                                      | Default | At most | Counted in                                     |
| ------------------------------------------------- | ------- | ------- | ---------------------------------------------- |
| A URI reference, an IRI reference, a URI Template | 8,192   | 65,536  | code points of the text as it is written       |
| A mailbox read with `allowDotAtomDomain`          | 1,024   | 8,192   | code points of the text as it is written       |
| Punycode, read or written                         | 256     | 256     | code points of the Punycode, never of its text |

The bounds are this library's and no standard's. A surrogate pair is one code point, and so is a
surrogate standing alone. A format made with a greater `maxLength` takes a longer text:

```ts
import { iriFormat, STANDARD_URI_FORMAT } from '@ltr8/internet';

const long = `https://example.com/?q=${'a'.repeat(10_000)}`;
STANDARD_URI_FORMAT.read(long); // throws IriConstraintError, MAX_LENGTH:
// 'the text is longer than maxLength, 8192 code points'
iriFormat({ grammar: 'URI', maxLength: 16_384 }).isValid(long); // true
```

A text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before any of it is read, so it may be of the format or not. It is
refused for the constraint `MAX_LENGTH`: an `IriConstraintError`, a `UriTemplateConstraintError` or
a `MailboxConstraintError`, whose `bound` is the `maxLength` it was held to, as its message
states, and whose `count` is the text's length in code points: of the range a read was given, or
of the text a write would have written. A refusal of a caller's own is handed the same two figures,
by its `length`. `minLength` is 0 unless it is set, and refuses a shorter text as `MIN_LENGTH`, its
`bound` the `minLength`. No other constraint has a `count`. A write judges the length of the text
it writes, so a value read by one format is refused by the write of another of a lesser bound.

No option moves Punycode's bound, so a longer text passes a limit, and is refused by a
`PunycodeLimitError`, a `RangeError`, with the `limit` `TOO_LONG`, the `bound` 256 and the `index`
0: `{ limit: 'TOO_LONG', bound: 256, index: 0 }` as data. `writePunycode` refuses a text of more
than 256 code points, then a text holding a lone surrogate, whose Punycode every read refuses,
before any of it is encoded, then a text whose Punycode would be longer. Past the limit it throws a
`PunycodeLimitError` of `TOO_LONG` and the `bound` 256 that has no `index`, since a write names no
place, and for a lone surrogate an `InternetTextError` of `CODE_POINT`. `encodePunycode` answers
`undefined` for each, and gives no reason.

```ts
writePunycode('bücher'); // 'bcher-kva'
writePunycode('a'.repeat(257)); // throws PunycodeLimitError, TOO_LONG, bound 256, no index
writePunycode('a\uD800'); // throws InternetTextError, CODE_POINT
```

Every other format has the length its standard gives it and no option: a host name 63 octets a label
and 253 in all, a mailbox without `allowDotAtomDomain` 64 octets before the `@` and a host name
after it. The zeros a port may begin with are not limited. `expandUriTemplate` limits the template
it reads, and not the expansion it writes.

## Host names

IDNA2008 maps nothing: a label must already be in its one valid form. An uppercase letter beyond
ASCII, a label not in Normalization Form C, a trailing dot and a last label that begins with a digit
are refused. An ASCII letter is folded to lower case, and an A-label is read as the U-label it
names, so a name has one value however it is written.

A name beyond ASCII is judged by the runtime's version of Unicode. Each version adds characters, so
a name that holds a new one is read by a runtime whose version has it and refused by an older one,
as `CHARACTER_NOT_PERMITTED` where nothing else is wrong with it. `idnaUnicodeVersion()` answers the
version, as `17.0`, or the newest that the installed `@ltr8/unicode-identifier` knows where the
runtime's is newer.

A name one version reads, the later ones read too, but for four marks that a version changed. A
right-to-left label may not hold U+1171E from 16.0, nor U+1B3A, U+1B3C or U+1B42 from 18.0, and from
16.0 the letters on the two sides of U+1171E no longer join across it, which a zero-width non-joiner
beside it may need.

## Hosts with a port

The host is a DNS name or an address, never RFC 3986's wider `reg-name`. An IPv6 address is
bracketed: bare, its colons and the port's are one character, so `2001:db8::1:443` is refused as
`UNBRACKETED_IPV6`. A port is digits read as a number, at most 65535, and an empty one is no port,
so `example.com:` is `example.com`. An empty host, `:8080`, is refused.

## Mailboxes

What is read by default is what SMTP carries, in the form nearly every address has. Where it is
narrower or wider than its standards:

| Text                                                             | Here                                |
| ---------------------------------------------------------------- | ----------------------------------- |
| `"a b"@example.com`, a quoted local part                         | refused, under every option         |
| `a@[192.0.2.1]`, an address literal                              | refused, under every option         |
| `a(note)@example.com`, RFC 5322's comments and folding space     | refused, under every option         |
| `jörg@example.com`, `a@bücher.example`, RFC 6531's mailbox       | read under `allowInternationalized` |
| `a@-example.com`, a domain that is a `dot-atom` and no host name | read under `allowDotAtomDomain`     |
| `a@localhost`, a domain of one label                             | read                                |

A mailbox is its text as written: nothing is folded, and `ada@Example.COM` and `ada@example.com`
are two.

## URI Templates

```ts
import { expandUriTemplate, STANDARD_URI_TEMPLATE_FORMAT } from '@ltr8/internet';

const users = STANDARD_URI_TEMPLATE_FORMAT.read('https://example.com/users{/id}{?fields*}');
users.level; // 4
expandUriTemplate(users, { id: 'ada', fields: ['name', 'email'] }); // 'https://example.com/users/ada?fields=name&fields=email'
```

A variable is a string, an array of strings, or a `Map` of strings whose order is the order its
pairs expand in; the variables themselves are an object, a `Map` or a function of the name. One that
is absent, or an empty array or `Map`, is undefined, as RFC 6570 §2.3 has
it. The expansion is US-ASCII and is not judged: RFC 6570 does not promise a URI reference. Given a
reference format as its third argument, `expandUriTemplate` returns the reference it reads. An
expansion refused is a `UriTemplateExpansionError`, and no part of it is returned.

## What it refuses

A refusal is of one of three kinds, by what its receiver must do:

- **Syntax**, the text must change. A text not of a format is a `SyntaxError` of the library's:
  `InternetAddressSyntaxError`, `CidrSyntaxError`, `MacAddressSyntaxError`, `HostSyntaxError` for a
  host name and a host, `HostPortSyntaxError`, `IriSyntaxError`, `MailboxSyntaxError`,
  `UriTemplateSyntaxError` or `PunycodeSyntaxError`. It has a `reason` and, where the reason names a
  position, an `index` in UTF-16 units, as `String.prototype.at` takes it.
- **A constraint**, an option moves it. A value that a format's options refuse is a `RangeError` of
  the library's, `IriConstraintError` and its like, with the `constraint`, and the `bound` the
  option held it to where that is a whole number: a length's `minLength` or `maxLength`, with the
  text's `count` beside it, a host and port's `minPort` or `maxPort`, a network's `minPrefix` or
  `maxPrefix`, and a template's `maxLevel`. A set, `schemes`, `within` and `excluding`, and a
  network's host bits have no `bound`. The bound is the option's, never the port, the prefix
  length or the level read.
- **A limit**, no option moves it, and the text is stored another way or read by another reader.
  Punycode past 256 code points is a `PunycodeLimitError`, a `RangeError`, with the `limit`, its
  `bound` and, of a text read, the `index`.

A value a write is given that no text of the form spells is an `InternetTextError`, a `RangeError`,
with a `reason`: `EUI_WIDTH` for octets or a number of another width than the format's,
`PREFIX_LENGTH` for a network's prefix length outside its family's, `PORT` for a port outside 0 to
65535, and `CODE_POINT` for a text `writePunycode` is given that holds a lone surrogate. A value of
the wrong type, `null` among them, is a `TypeError` from a write, and a check, `isWritable` and the
rest, answers `false` of it. A check never throws for the value it is given, but what the caller's
own code throws: a getter of the value, or a revoked proxy of a template (of octets, a revoked proxy
is no `Uint8Array`, below). A check and a write read each field of the value once, an array by
index, and judge and spell what they read.

Octets are a `Uint8Array` by the runtime's own brand, the `%TypedArray%.prototype` getter of
`Symbol.toStringTag`, and by nothing else: a `Buffer`, a subclass and a `Uint8Array` of another
realm are octets, and a typed array of another type, or a `DataView`, given `Uint8Array.prototype`
is none. Octets are read through the runtime's own typed-array accessors, and by index, and
nothing of the caller's is called: no getter, iterator, `subarray` or `Symbol.species` of a
subclass, whose `buffer`, `byteOffset` and `length` change nothing. A view over a detached buffer,
or out of its resizable buffer's bounds, holds no octets. A proxy of a `Uint8Array`, revoked or
not, is no `Uint8Array`: a check answers `false` of it, as of an array, and a write throws
`TypeError`. An expansion reads a list's `length` once and each member once by
index, and walks a `Map` by the runtime's own `forEach`, never by the caller's iterator.

Each family's kinds are one union, with a guard that stands for catching them all:

| Union                        | Its kinds                                                      | Guard                          |
| ---------------------------- | -------------------------------------------------------------- | ------------------------------ |
| `InternetAddressParserError` | `InternetAddressSyntaxError`, `InternetAddressConstraintError` | `isInternetAddressParserError` |
| `CidrNetworkParserError`     | `CidrSyntaxError`, `CidrConstraintError`                       | `isCidrNetworkParserError`     |
| `HostParserError`            | `HostSyntaxError`                                              | `isHostParserError`            |
| `HostPortParserError`        | `HostPortSyntaxError`, `HostPortConstraintError`               | `isHostPortParserError`        |
| `IriReferenceParserError`    | `IriSyntaxError`, `IriConstraintError`                         | `isIriReferenceParserError`    |
| `MailboxParserError`         | `MailboxSyntaxError`, `MailboxConstraintError`                 | `isMailboxParserError`         |
| `PunycodeParserError`        | `PunycodeSyntaxError`, `PunycodeLimitError`                    | `isPunycodeParserError`        |
| `UriTemplateParserError`     | `UriTemplateSyntaxError`, `UriTemplateConstraintError`         | `isUriTemplateParserError`     |

`instanceof` narrows over a union. An EUI has one kind, `MacAddressSyntaxError`, and no union, and a
`UriTemplateExpansionError` refuses an expansion, not a text, and is in none. A minor version may
add a reason, a constraint, a limit or a kind of refusal; a caller that matches every one keeps a
default case. A `tryRead`, a `tryReadString` and an `isValid` throw nothing on a supported runtime,
whatever text they are given, but a range that is none, a `RangeError` of every read.

A refusal holds nothing of the text, so it is safe to log whatever the text holds, a URI's userinfo
and its password among it. Its message states the reason, the index and a bound; no message, field
or cause holds a character of the text, quoted, named `U+XXXX` or otherwise, nor the value read
from it, and a constraint refusal holds the constraint, the option's bound and a length's count. The
`detail` of a `HostSyntaxError` and of an `IriSyntaxError` and the `message` of an IDNA violation
name a place by its index. A caller that shows the text quotes it itself, with
`@ltr8/unicode-units`' `quote`, and masks what it must, as a password:

```ts
import { quote } from '@ltr8/unicode-units';

try {
  STANDARD_HOST_NAME_FORMAT.read(text);
} catch (error) {
  console.warn(`${(error as Error).message} in ${quote(text)}`);
}
```

## Requirements

- Node 24 or later, or a browser. The library uses no Node built-in and no DOM API.
- A JavaScript engine that carries Unicode 15.0 or later, of a version that the installed
  `@ltr8/unicode-identifier` has data for: 1.1.0 has it from 15.0, which Node 24, Chrome or Edge
  110, Firefox 110, and Safari 17 on macOS 14 or iOS 17 carry. On an older engine, reading a host
  name beyond ASCII throws an `Error` saying so, and what else the library answers there is not
  promised.
- A runtime may have the character properties of one version and the `normalize` of an older one:
  Safari on macOS 26.0 to 26.3 has 17.0 over 16.0, by Apple's published sources, and was not run. It
  is supported, and refuses a name that holds one of the few new characters that its `normalize`
  would order or compose wrongly.
- Two dependencies, both of the same family:
  [`@ltr8/unicode-identifier`](https://www.npmjs.com/package/@ltr8/unicode-identifier), for
  Normalization Form C, the runtime's Unicode version and how Arabic and Indic letters join; and
  `@ltr8/unicode-units`, which counts a text in code points and UTF-8 bytes. Nothing outside the
  family.
- ESM and CommonJS builds, with type declarations for each. Each function that returns octets
  returns a `Uint8Array<ArrayBuffer>`, which the declarations need TypeScript 5.7 or later for.

## Building

```
./scripts/fetch-references.sh    # the conformance suite the tests read, from the hub
npm ci
npm run typecheck
npm run lint
npm run format:check
npm run check:unicode    # the two Unicode tables against their generator
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

Every port of the project answers the same questions. The ports agree on `MAJOR.MINOR`, and the
patch is each port's own: every port at one `MAJOR.MINOR` has the same surface and gives the same
answers, but for the
[differences the hub lists](https://github.com/ltr8-io/ltr8-internet/blob/main/docs/differences.md).

A problem with this library, or with the project, is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-internet/issues), whichever port it concerns. Pull requests
are not accepted here: the ports must answer alike, so a change is made by the project across
every port at once, from an issue at the hub, which a pull request to one port cannot do. The
hub's [CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-internet/blob/main/CONTRIBUTING.md) gives the
policy in full.

## Origin

`@ltr8/internet` is written for [TSON](https://tson.io) (Typed Schema Object Notation), whose
values include URIs, addresses, host names and mailboxes. It knows nothing of TSON and is useful
without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).
