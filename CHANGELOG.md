# Changelog

What each version of `@ltr8/internet` changed. The versions are the project's, the same in every
port.

## Unreleased

The first release. It reads the text forms of network identifiers, each to its standard: URI and IRI
references, IPv4 and IPv6 addresses, CIDR networks, EUI-48 and EUI-64 addresses, host names, hosts,
hosts with a port, mailboxes and URI Templates. Its declarations need TypeScript 5.7 or later. It
depends on `@ltr8/unicode-identifier` and `@ltr8/unicode-units`, and a refusal quotes the text by
the units library's quotation. The lengths a reference, a URI Template and a mailbox with
`allowDotAtomDomain` are held to, the library's own, count code points, and Punycode is read and
written to 256 code points. A refused URI or IRI reference is quoted with each userinfo's password
written `***`, and an error's or a refusal's `text` or `iri` holds it so masked.
