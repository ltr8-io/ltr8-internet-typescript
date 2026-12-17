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

The current release is 1.0.0, on npm:

```sh
npm install @ltr8/internet
```

## Use

```ts
import {
  hostKind,
  hostNameAscii,
  hostNameRefusal,
  hostPortHost,
  hostPortPort,
  ipv4AddressParser,
  iriComponents,
  networkContains,
  parseHost,
  parseHostName,
  parseHostPort,
  parseIpv4Address,
  parseIpv4Network,
  parseIpv6Address,
  parseUri,
  tryParseIpv4Address,
} from '@ltr8/internet';

parseIpv6Address('2001:DB8:0:0::1'); // '2001:db8::1'
tryParseIpv4Address('0177.0.0.1'); // undefined: no leading zero
networkContains(parseIpv4Network('192.0.2.0/24'), parseIpv4Address('192.0.2.7')); // true

parseHostName('xn--bcher-kva.Example'); // 'bücher.example'
hostNameAscii(parseHostName('bücher.example')); // 'xn--bcher-kva.example'
hostNameRefusal('a..b')?.index; // 2
hostKind(parseHost('[2001:db8::1]')); // 'IPV6'

const server = parseHostPort('[2001:db8:0::1]:443'); // '[2001:db8::1]:443'
hostPortHost(server); // '2001:db8::1'
hostPortPort(server); // 443

iriComponents(parseUri('https://example.com/a?q#f')).path; // '/a'
```

A parse returns the value or refuses the text: it never rewrites the text into something it would
accept. A value is its canonical text, a string under a type of its own, so two are the same
exactly when they are `===`. An EUI is its octets, a `Uint8Array`, and a URI Template is frozen
plain data.

| Format                       | Read by                                | Standard                                                            |
| ---------------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| URI reference, IRI reference | `parseUri`, `parseIri`                 | RFC 3986 Appendix A, RFC 3987 §2.2                                  |
| IPv4, IPv6 address           | `parseIpv4Address`, `parseIpv6Address` | RFC 3986's `IPv4address`; RFC 4291 §2.2, written in RFC 5952's form |
| CIDR network                 | `parseIpv4Network`, `parseIpv6Network` | RFC 4632, RFC 4291 §2.3                                             |
| EUI-48, EUI-64 address       | `parseEui48`, `parseEui64`             | RFC 9542, with `-` or `:` throughout                                |
| Host name                    | `parseHostName`                        | RFC 1123 §2.1, IDNA2008                                             |
| Host                         | `parseHost`                            | a host name, an IPv4 address or an IPv6 address                     |
| Host and port                | `parseHostPort`                        | RFC 3986 §3.2.2 and §3.2.3, the host one as above                   |
| Mailbox                      | `parseMailbox`                         | RFC 5321 §4.1.2's `Mailbox` with a `Dot-string` local part          |
| URI Template                 | `parseUriTemplate`                     | RFC 6570, all four levels                                           |
| Punycode                     | `parsePunycode`                        | RFC 3492                                                            |

Each but Punycode has `tryParse` and `isValid` beside its `parse`, and each has a function that
answers its refusal as data. A parser made with options admits only some values:

```ts
const outside = ipv4AddressParser({ excluding: [parseIpv4Network('10.0.0.0/8')] });
outside.isValid('192.0.2.1'); // true
outside.refusal('10.1.2.3'); // { constraint: 'EXCLUDING' }
```

There is one for addresses and networks of each family (`within`, `excluding` and, for a network,
`minPrefix` and `maxPrefix`), host names (`allowIdn`), hosts with a port (`allowIdn`,
`allowNoPort`, `minPort`, `maxPort`), references (`minLength`, `maxLength`, `schemes`,
`allowRelative`, `allowFragment`) and URI Templates (`minLength`, `maxLength`, `maxLevel`).
`mailboxParser`'s `allowDotAtomDomain` and `allowInternationalized` widen what is read instead, as
below. An address of a network with host bits set, `192.0.2.1/24`, is read by `parseIpv4Network` and
refused by every network parser.

## How long a text may be

| What is read                                      | Default | At most | Counted in                                     |
| ------------------------------------------------- | ------- | ------- | ---------------------------------------------- |
| A URI reference, an IRI reference, a URI Template | 8,192   | 65,536  | code points of the text as it is written       |
| A mailbox read with `allowDotAtomDomain`          | 1,024   | 8,192   | code points of the text as it is written       |
| Punycode, read or written                         | 256     | 256     | code points of the Punycode, never of its text |

The bounds are this library's and no standard's. A surrogate pair is one code point, and so is a
surrogate standing alone. A parser takes a longer text:

```ts
import { iriRefusal, uriParser } from '@ltr8/internet';

const long = `https://example.com/?q=${'a'.repeat(10_000)}`;
iriRefusal(long); // { constraint: 'MAX_LENGTH', bound: 8192 }
uriParser({ maxLength: 16_384 }).isValid(long); // true
```

A text longer than the greatest bound is for a reader of one's own.

A text past the bound is refused before any of it is read, so it may be of the format or not. It is
refused for the constraint `MAX_LENGTH`: an `IriConstraintError`, a `UriTemplateConstraintError` or
a `MailboxConstraintError`, whose `bound` is the `maxLength` it was held to and whose message says
`the text is longer than maxLength, 8192 code points`. A refusal tells it from a malformed text:
`'constraint' in refusal`. `minLength` is optional, and refuses a shorter text as `MIN_LENGTH`, its
`bound` the `minLength`. No other constraint has a `bound`.

No option moves Punycode's bound, so a longer text passes a limit, and is refused by a
`PunycodeLimitError`, a `RangeError`, with the `limit` `TOO_LONG`, the `bound` 256 and the `index`
0: `{ limit: 'TOO_LONG', bound: 256, index: 0 }` as data. `encodePunycode` answers `undefined` for
a text whose Punycode would be longer.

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
import { expandUriTemplate, parseUriTemplate } from '@ltr8/internet';

const users = parseUriTemplate('https://example.com/users{/id}{?fields*}');
users.level; // 4
expandUriTemplate(users, { id: 'ada', fields: ['name', 'email'] }); // 'https://example.com/users/ada?fields=name&fields=email'
```

A variable is a string, an array of strings, or a `Map` of strings whose order is the order its
pairs expand in; the variables themselves are an object, a `Map` or a function of the name. One that
is absent, or an empty array or `Map`, is undefined, as RFC 6570 §2.3 has
it. The expansion is US-ASCII and is not judged: RFC 6570 does not promise a URI reference. Given a
reference parser as its third argument, `expandUriTemplate` returns the reference it reads. An
expansion refused is a `UriTemplateExpansionError`, and no part of it is returned.

## What it refuses

A refusal is of one of three kinds, by what its receiver must do:

- **Syntax**, the text must change. A text not of a format is a `SyntaxError` of the library's:
  `InternetAddressSyntaxError`, `CidrSyntaxError`, `MacAddressSyntaxError`, `HostSyntaxError` for a
  host name and a host, `HostPortSyntaxError`, `IriSyntaxError`, `MailboxSyntaxError`,
  `UriTemplateSyntaxError` or `PunycodeSyntaxError`. It has a `reason` and, where the reason names a
  position, an `index` in UTF-16 units, as `String.prototype.at` takes it.
- **A constraint**, an option moves it. A value that a parser's options refuse is a `RangeError` of
  the library's, `IriConstraintError` and its like, with the `constraint`; a text of a length they
  refuse is one too, and has the `bound` it was held to.
- **A limit**, no option moves it, and the text is stored another way or read by another reader.
  Punycode past 256 code points is a `PunycodeLimitError`, a `RangeError`, with the `limit`, its
  `bound` and the `index`.

Each family's kinds are one union, with a guard that stands for catching them all:

| Union                        | Its kinds                                                      | Guard                          |
| ---------------------------- | -------------------------------------------------------------- | ------------------------------ |
| `InternetAddressParserError` | `InternetAddressSyntaxError`, `InternetAddressConstraintError` | `isInternetAddressParserError` |
| `CidrNetworkParserError`     | `CidrSyntaxError`, `CidrConstraintError`                       | `isCidrNetworkParserError`     |
| `HostParserError`            | `HostSyntaxError`, `HostNameConstraintError`                   | `isHostParserError`            |
| `HostPortParserError`        | `HostPortSyntaxError`, `HostPortConstraintError`               | `isHostPortParserError`        |
| `IriReferenceParserError`    | `IriSyntaxError`, `IriConstraintError`                         | `isIriReferenceParserError`    |
| `MailboxParserError`         | `MailboxSyntaxError`, `MailboxConstraintError`                 | `isMailboxParserError`         |
| `PunycodeParserError`        | `PunycodeSyntaxError`, `PunycodeLimitError`                    | `isPunycodeParserError`        |
| `UriTemplateParserError`     | `UriTemplateSyntaxError`, `UriTemplateConstraintError`         | `isUriTemplateParserError`     |

`instanceof` narrows over a union. An EUI has one kind, `MacAddressSyntaxError`, and no union, and a
`UriTemplateExpansionError` refuses an expansion, not a text, and is in none. A minor version may
add a reason, a constraint, a limit or a kind of refusal; a caller that matches every one keeps a
default case. The refusal functions answer the same as frozen data and make no error, and a
`tryParse` and an `isValid` throw nothing on a supported runtime, whatever they are given.

A refusal holds nothing of the text, so it is safe to log whatever the text holds, a URI's userinfo
and its password among it. Its message states the reason, the index and a bound; no message, field
or cause holds a character of the text, quoted, named `U+XXXX` or otherwise, nor the value read
from it, and a constraint refusal holds the constraint alone, and the bound of a length. The
`detail` of a `HostSyntaxError` and of an `IriSyntaxError` and the `message` of an IDNA violation
name a place by its index. A caller that shows the text quotes it itself, with
`@ltr8/unicode-units`' `quote`, and masks what it must, as a password:

```ts
import { quote } from '@ltr8/unicode-units';

try {
  parseHostName(text);
} catch (error) {
  console.warn(`${(error as Error).message} in ${quote(text)}`);
}
```

## Requirements

- Node 24 or later, or a browser. The library uses no Node built-in and no DOM API.
- A JavaScript engine that carries Unicode 15.0 or later, of a version that the installed
  `@ltr8/unicode-identifier` has data for: 1.0.1 has it from 16.0, which Node 24, Chrome or Edge
  143, Firefox 134, and Safari on macOS 15.4 or iOS 18.4 carry. On an older engine, reading a host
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
