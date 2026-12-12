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
[RFC 3492](https://www.rfc-editor.org/rfc/rfc3492)), hosts, and mailboxes
([RFC 5322](https://www.rfc-editor.org/rfc/rfc5322)). Each is a short text that names something on
a network, and its standard gives the grammar the text is judged by.

It is the TypeScript port of the ltr8-internet project, one library in several languages, whose hub
is [ltr8-io/ltr8-internet](https://github.com/ltr8-io/ltr8-internet). The documentation of the ltr8
libraries is published at https://ltr8.io.

The library is being prepared within the TSON implementations for Java and TypeScript, which write
and confirm it first, and it moves here once they have confirmed it. Until then the repository
holds the build and no implementation, and nothing is released.

## Requirements

- Node 24 or later, or a browser whose JavaScript engine carries Unicode 16.0 or later: Chrome
  or Edge 143, Firefox 134, or Safari on macOS 15.4 or iOS 18.4, Safari taking its character data
  from the system rather than from its own version. The library uses no Node built-in and no DOM
  API.
- A host name beyond ASCII is judged at Unicode 16.0, with the host's normalization. A host older
  than that is not supported: reading such a name there throws an `Error` saying so, and what
  else the library answers there is not promised.
- No dependencies.
- ESM and CommonJS builds, with type declarations for each.

## Building

```
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

Every port of the project answers the same questions, and the same version number means the same
answers in each, but for the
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
