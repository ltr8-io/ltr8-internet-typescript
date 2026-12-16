#!/usr/bin/env bash
# Packs the library, installs the archive into a throwaway project, and loads it as an ES module
# and as CommonJS. The tests run against src/, so nothing else finds an exports map wired wrong or
# a file the archive leaves out.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$ROOT"
# Packing builds first, and what the build prints shares stdout with the name npm prints, so the
# archive is found in the directory and not read from the output.
npm pack --silent --pack-destination "$WORK" >/dev/null

cd "$WORK"
npm init --yes >/dev/null
npm install --silent --no-audit --no-fund ./*.tgz

echo "==> the family alone, @ltr8/unicode-identifier and @ltr8/unicode-units"
test "$(ls node_modules | grep -v '^\.' | xargs)" = "@ltr8" && test "$(ls node_modules/@ltr8 | xargs)" = "internet unicode-identifier unicode-units" || { echo "smoke: the archive installed more than itself and its two dependencies" >&2; ls node_modules node_modules/@ltr8 >&2; exit 1; }

cat > check.mjs <<'EOF'
import * as esm from '@ltr8/internet';
import { createRequire } from 'node:module';

// The surface is what test/surface.test.ts lists, in both forms of the package.
const expected = [
  'ALL_IPV4_NETWORK',
  'ALL_IPV6_NETWORK',
  'CidrConstraintError',
  'CidrSyntaxError',
  'HostNameConstraintError',
  'HostPortConstraintError',
  'HostPortSyntaxError',
  'HostSyntaxError',
  'InternetAddressConstraintError',
  'InternetAddressSyntaxError',
  'IriConstraintError',
  'IriSyntaxError',
  'MacAddressSyntaxError',
  'MailboxConstraintError',
  'MailboxSyntaxError',
  'PunycodeLimitError',
  'PunycodeSyntaxError',
  'UriTemplateConstraintError',
  'UriTemplateExpansionError',
  'UriTemplateSyntaxError',
  'decodePunycode',
  'encodePunycode',
  'eui48Refusal',
  'eui48Text',
  'eui64Refusal',
  'eui64Text',
  'expandUriTemplate',
  'hostKind',
  'hostNameAscii',
  'hostNameParser',
  'hostNameRefusal',
  'hostPort',
  'hostPortHost',
  'hostPortOptionViolations',
  'hostPortParser',
  'hostPortPort',
  'hostPortRefusal',
  'hostRefusal',
  'idnaBidiViolation',
  'idnaCharacterViolation',
  'idnaHasRightToLeft',
  'idnaPermitted',
  'idnaProperty',
  'idnaUnicodeVersion',
  'ipv4AddressFromBytes',
  'ipv4AddressOptionViolations',
  'ipv4AddressParser',
  'ipv4AddressRefusal',
  'ipv4AddressToBytes',
  'ipv4Network',
  'ipv4NetworkOptionViolations',
  'ipv4NetworkParser',
  'ipv4NetworkRefusal',
  'ipv6AddressFromBytes',
  'ipv6AddressOptionViolations',
  'ipv6AddressParser',
  'ipv6AddressRefusal',
  'ipv6AddressToBytes',
  'ipv6Network',
  'ipv6NetworkOptionViolations',
  'ipv6NetworkParser',
  'ipv6NetworkRefusal',
  'iriComponents',
  'iriOptionViolations',
  'iriParser',
  'iriRefusal',
  'isCidrNetworkParserError',
  'isHostParserError',
  'isHostPortParserError',
  'isIdnHostName',
  'isInternetAddressParserError',
  'isIriReferenceParserError',
  'isMailboxParserError',
  'isPunycodeParserError',
  'isRelativeIri',
  'isUcschar',
  'isUriTemplateParserError',
  'isValidEui48',
  'isValidEui64',
  'isValidHost',
  'isValidHostName',
  'isValidHostPort',
  'isValidIpv4Address',
  'isValidIpv4Network',
  'isValidIpv6Address',
  'isValidIpv6Network',
  'isValidIri',
  'isValidMailbox',
  'isValidUri',
  'isValidUriTemplate',
  'mailboxDomain',
  'mailboxLocalPart',
  'mailboxParser',
  'mailboxRefusal',
  'networkContains',
  'networkFamilyBits',
  'networkHalves',
  'networkHostBitsAreZero',
  'networkOverlaps',
  'networkPrefix',
  'networkPrefixLength',
  'parseEui48',
  'parseEui64',
  'parseHost',
  'parseHostName',
  'parseHostPort',
  'parseIpv4Address',
  'parseIpv4Network',
  'parseIpv6Address',
  'parseIpv6Network',
  'parseIri',
  'parseMailbox',
  'parsePunycode',
  'parseUri',
  'parseUriTemplate',
  'punycodeRefusal',
  'tryParseEui48',
  'tryParseEui64',
  'tryParseHost',
  'tryParseHostName',
  'tryParseHostPort',
  'tryParseIpv4Address',
  'tryParseIpv4Network',
  'tryParseIpv6Address',
  'tryParseIpv6Network',
  'tryParseIri',
  'tryParseMailbox',
  'tryParseUri',
  'tryParseUriTemplate',
  'uriOptionViolations',
  'uriParser',
  'uriRefusal',
  'uriTemplateOptionViolations',
  'uriTemplateParser',
  'uriTemplateRefusal',
]
  .sort()
  .join();
if (Object.keys(esm).sort().join() !== expected) {
  throw new Error(`ESM: exports ${Object.keys(esm).join()}`);
}

const cjs = createRequire(import.meta.url)('@ltr8/internet');
if (Object.keys(cjs).sort().join() !== expected) {
  throw new Error(`CommonJS: exports ${Object.keys(cjs).join()}`);
}
EOF
echo "==> loads as an ES module and as CommonJS"
node check.mjs

echo "==> carries its licence and notice"
test -f node_modules/@ltr8/internet/LICENSE
test -f node_modules/@ltr8/internet/NOTICE
test -f node_modules/@ltr8/internet/LICENSE-unicode.txt

echo "smoke: OK"
