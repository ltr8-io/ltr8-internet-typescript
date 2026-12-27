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
  'HOST_NAME_READ_REFUSAL',
  'HOST_NAME_WRITE_REFUSAL',
  'HOST_PORT_READ_REFUSAL',
  'HOST_PORT_WRITE_REFUSAL',
  'HOST_READ_REFUSAL',
  'HOST_WRITE_REFUSAL',
  'HostNameConstraintError',
  'HostPortConstraintError',
  'HostPortSyntaxError',
  'HostSyntaxError',
  'IPV4_ADDRESS_READ_REFUSAL',
  'IPV4_ADDRESS_WRITE_REFUSAL',
  'IPV4_NETWORK_READ_REFUSAL',
  'IPV4_NETWORK_WRITE_REFUSAL',
  'IPV6_ADDRESS_READ_REFUSAL',
  'IPV6_ADDRESS_WRITE_REFUSAL',
  'IPV6_NETWORK_READ_REFUSAL',
  'IPV6_NETWORK_WRITE_REFUSAL',
  'IRI_READ_REFUSAL',
  'IRI_WRITE_REFUSAL',
  'InternetAddressConstraintError',
  'InternetAddressSyntaxError',
  'InternetTextError',
  'IriConstraintError',
  'IriSyntaxError',
  'MAC_ADDRESS_READ_REFUSAL',
  'MAC_ADDRESS_WRITE_REFUSAL',
  'MAILBOX_READ_REFUSAL',
  'MAILBOX_WRITE_REFUSAL',
  'MacAddressSyntaxError',
  'MailboxConstraintError',
  'MailboxSyntaxError',
  'PunycodeLimitError',
  'PunycodeSyntaxError',
  'STANDARD_HOST_FORMAT',
  'STANDARD_HOST_NAME_FORMAT',
  'STANDARD_HOST_PORT_FORMAT',
  'STANDARD_IPV4_ADDRESS_FORMAT',
  'STANDARD_IPV4_NETWORK_FORMAT',
  'STANDARD_IPV6_ADDRESS_FORMAT',
  'STANDARD_IPV6_NETWORK_FORMAT',
  'STANDARD_IRI_FORMAT',
  'STANDARD_MAC_ADDRESS_FORMAT',
  'STANDARD_MAILBOX_FORMAT',
  'STANDARD_URI_FORMAT',
  'STANDARD_URI_TEMPLATE_FORMAT',
  'URI_TEMPLATE_READ_REFUSAL',
  'URI_TEMPLATE_WRITE_REFUSAL',
  'UriTemplateConstraintError',
  'UriTemplateExpansionError',
  'UriTemplateSyntaxError',
  'decodePunycode',
  'encodePunycode',
  'expandUriTemplate',
  'hostFormat',
  'hostKind',
  'hostNameAscii',
  'hostNameFormat',
  'hostPort',
  'hostPortFormat',
  'hostPortHost',
  'hostPortOptionViolations',
  'hostPortPort',
  'idnaBidiViolation',
  'idnaCharacterViolation',
  'idnaHasRightToLeft',
  'idnaPermitted',
  'idnaProperty',
  'idnaUnicodeVersion',
  'ipv4AddressFormat',
  'ipv4AddressFromBytes',
  'ipv4AddressOptionViolations',
  'ipv4AddressToBytes',
  'ipv4Network',
  'ipv4NetworkFormat',
  'ipv4NetworkOptionViolations',
  'ipv6AddressFormat',
  'ipv6AddressFromBytes',
  'ipv6AddressOptionViolations',
  'ipv6AddressToBytes',
  'ipv6Network',
  'ipv6NetworkFormat',
  'ipv6NetworkOptionViolations',
  'iriComponents',
  'iriFormat',
  'iriOptionViolations',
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
  'isValidIpv4Network',
  'isValidIpv6Network',
  'macAddressFormat',
  'mailboxDomain',
  'mailboxFormat',
  'mailboxLocalPart',
  'networkContains',
  'networkFamilyBits',
  'networkHalves',
  'networkHostBitsAreZero',
  'networkOverlaps',
  'networkPrefix',
  'networkPrefixLength',
  'parseIpv4Network',
  'parseIpv6Network',
  'parsePunycode',
  'punycodeRefusal',
  'tryParseIpv4Network',
  'tryParseIpv6Network',
  'uriTemplateFormat',
  'uriTemplateOptionViolations',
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
