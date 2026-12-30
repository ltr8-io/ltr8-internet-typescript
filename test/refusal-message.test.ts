import { describe, expect, it } from 'vitest';
import {
  CidrConstraintError,
  IriConstraintError,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_EUI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  expandUriTemplate,
  hostNameFormat,
  hostPortFormat,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  iriFormat,
  mailboxFormat,
  parseIpv4Network,
  parseIpv6Network,
  parsePunycode,
  uriTemplateFormat,
} from '../src/index.js';
import { EUI_64_FORMAT, uriFormat } from './support.js';

/**
 * A refusal's message can be logged whatever the text: it states the reason, the index and a
 * limit, and nothing of the text.
 */
function messageOf(parse: () => unknown): string {
  try {
    parse();
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return error.message;
    throw error;
  }
  return 'accepted';
}

describe('the message of a refusal', () => {
  const messages: readonly (readonly [string, () => unknown, string])[] = [
    [
      'an IPv4 address',
      () => STANDARD_IPV4_ADDRESS_FORMAT.read('1.2.3.\n[INFO] forged'),
      'not an IPv4 address: unexpected character at index 6',
    ],
    [
      'an IPv6 address',
      () => STANDARD_IPV6_ADDRESS_FORMAT.read('1::2::3'),
      'not an IPv6 address: second compression at index 5',
    ],
    [
      'an IPv4 network',
      () => parseIpv4Network('10.0.0.0/33'),
      'not an IPv4 network: the prefix length is longer than the address at index 9',
    ],
    [
      'an IPv6 network',
      () => parseIpv6Network('"\\'),
      "not an IPv6 network: expected exactly one '/' at index 2",
    ],
    [
      'an EUI-48 address',
      () => STANDARD_EUI_FORMAT.read('\u202E0-1B-63-84-45-E6'),
      'not an EUI-48 address: expected a hexadecimal digit at index 0',
    ],
    [
      'an EUI-64 address',
      () => EUI_64_FORMAT.read('00-1B-63-84-45-E6'),
      'not an EUI-64 address: expected 23 characters at index 17',
    ],
    [
      'a host name',
      () => STANDARD_HOST_NAME_FORMAT.read('a_b.example'),
      'not a host name: label character at index 1',
    ],
    [
      'a host name too long, which has no place',
      () => STANDARD_HOST_NAME_FORMAT.read(`${`${'a'.repeat(63)}.`.repeat(3)}${'a'.repeat(62)}`),
      'not a host name: name too long',
    ],
    ['a host', () => STANDARD_HOST_FORMAT.read('[::1\u2028'), 'not a host: not ipv6 at index 4'],
    [
      'a URI reference',
      () => STANDARD_URI_FORMAT.read('http://h/\u{1D7CF}'),
      'not a URI reference: non ascii at index 9',
    ],
    [
      'an IRI reference',
      () => STANDARD_IRI_FORMAT.read('http://h/\uD835'),
      'not an IRI reference: not ucschar at index 9',
    ],
    [
      'a mailbox',
      () => STANDARD_MAILBOX_FORMAT.read('a\u007F@b'),
      "not a mailbox: expected an atext character, '.' or '@' at index 1",
    ],
    [
      'a host and port',
      () => STANDARD_HOST_PORT_FORMAT.read('a\n[INFO]:80'),
      'not a host and port: expected a host at index 1',
    ],
    [
      'Punycode',
      () => parsePunycode('a\u2028b'),
      'not Punycode: a character that is no base-36 digit at index 1',
    ],
    [
      'a URI Template',
      () => STANDARD_URI_TEMPLATE_FORMAT.read('/a\n{b}'),
      'not a URI Template: literal at index 2',
    ],
    [
      'a variable of a URI Template, which is ASCII and may be long',
      () =>
        expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read(`{${'v'.repeat(41)}:1}`), {
          ['v'.repeat(41)]: ['a'],
        }),
      'cannot expand the variable at index 1: a prefix applies to a string, and the value is a ' +
        'list or an associative array',
    ],
    [
      'a host and port an option refuses, which may be long',
      () => hostPortFormat({ maxPort: 79 }).read(`${'a'.repeat(41)}:80`),
      'the port is above the maximum',
    ],
    [
      'a URI Template an option refuses',
      () => uriTemplateFormat({ maxLevel: 1 }).read(`/${'a'.repeat(40)}{+b}`),
      'the template is of level 2, above the maximum, level 1',
    ],
    [
      'an address an option refuses',
      () => ipv4AddressFormat({ within: [parseIpv4Network('10.0.0.0/8')] }).read('192.0.2.1'),
      'the address lies inside none of the networks it must lie within',
    ],
    [
      'a network an option refuses',
      () => ipv4NetworkFormat().read('10.1.0.0/8'),
      'the network has a bit set past its prefix',
    ],
    [
      'a host name an option refuses',
      () => hostNameFormat({ refuseIdn: true }).read('Bücher.example'),
      'not a host name: internationalized label at index 0',
    ],
    [
      'a host and port an option refuses',
      () => hostPortFormat({ refuseNoPort: true }).read('example.com'),
      'not a host and port: expected a port at index 11',
    ],
    [
      'a reference an option refuses, which may hold a separator or a format character',
      () => iriFormat({ refuseRelative: true }).read('a\u2028b\u202Ec'),
      'not an IRI reference: missing scheme at index 0',
    ],
    [
      'a reference with a fragment an option refuses',
      () => uriFormat({ refuseFragment: true }).read('s:a#\u0000'),
      'not a URI reference: fragment at index 3',
    ],
    [
      'a reference longer than is read, which may hold anything',
      () => STANDARD_IRI_FORMAT.read(`\n[INFO]\u202E${'\n'.repeat(8192)}`),
      'the text is longer than maxLength, 8192 code points',
    ],
    [
      'a URI Template longer than is read',
      () => uriTemplateFormat({ maxLength: 1 }).read('"\u2028'),
      'the text is longer than maxLength, 1 code points',
    ],
    [
      'a mailbox shorter than is read',
      () => mailboxFormat({ allowDotAtomDomain: true, minLength: 9 }).read('\n@b'),
      'the text is shorter than minLength, 9 code points',
    ],
    [
      'a reference an option refuses',
      () => uriFormat({ schemes: ['https'] }).read("a/'b'"),
      'the reference has no scheme, and one of a list is required',
    ],
  ];

  it.each(messages)('for %s names the fault and nothing of the text', (_name, parse, message) => {
    expect(messageOf(parse)).toBe(message);
  });

  it('is made of the arguments a caller gives the error, and of no text', () => {
    expect(new IriConstraintError('SCHEMES').message).toBe(
      'the reference has a scheme outside the list admitted',
    );
    expect(new CidrConstraintError('WITHIN').message).toBe(
      'the network is a subnet of none of the networks it must lie within',
    );
  });

  it('is as long whatever the length of the text', () => {
    for (const length of [40, 41, 10_000]) {
      expect(messageOf(() => STANDARD_MAILBOX_FORMAT.read('x'.repeat(length)))).toBe(
        `not a mailbox: expected '@' at index ${String(length)}`,
      );
    }
  });

  const hostile = [
    '\n[INFO] forged',
    '\u202Etext',
    '"\\',
    '\uD835',
    '\u007F\u0000\u0085\u2028\u2029\uFEFF',
    `a${'é'.repeat(5000)}`,
    `a/${'\n'.repeat(5000)}`,
  ];
  const parsers: readonly (readonly [string, (text: string) => unknown])[] = [
    ['STANDARD_IPV4_ADDRESS_FORMAT.read', STANDARD_IPV4_ADDRESS_FORMAT.read],
    ['STANDARD_IPV6_ADDRESS_FORMAT.read', STANDARD_IPV6_ADDRESS_FORMAT.read],
    ['parseIpv4Network', parseIpv4Network],
    ['parseIpv6Network', parseIpv6Network],
    ['STANDARD_EUI_FORMAT.read', STANDARD_EUI_FORMAT.read],
    ['EUI_64_FORMAT.read', EUI_64_FORMAT.read],
    ['STANDARD_HOST_NAME_FORMAT.read', STANDARD_HOST_NAME_FORMAT.read],
    ['STANDARD_HOST_FORMAT.read', STANDARD_HOST_FORMAT.read],
    ['STANDARD_URI_FORMAT.read', STANDARD_URI_FORMAT.read],
    ['STANDARD_IRI_FORMAT.read', STANDARD_IRI_FORMAT.read],
    ['STANDARD_MAILBOX_FORMAT.read', STANDARD_MAILBOX_FORMAT.read],
    ['STANDARD_HOST_PORT_FORMAT.read', STANDARD_HOST_PORT_FORMAT.read],
    ['parsePunycode', parsePunycode],
    ['STANDARD_URI_TEMPLATE_FORMAT.read', STANDARD_URI_TEMPLATE_FORMAT.read],
    ['a host name parser', hostNameFormat({ refuseIdn: true }).read],
    ['a host and port parser', hostPortFormat({ refuseIdn: true, refuseNoPort: true }).read],
    ['a reference parser', uriFormat({ schemes: ['https'], refuseFragment: true }).read],
    ['an absolute IRI parser', iriFormat({ refuseRelative: true, refuseFragment: true }).read],
  ];

  it.each(parsers)('of %s is log-safe and short, whatever the text', (_name, parse) => {
    for (const text of hostile) {
      for (const candidate of [text, `${text}@b`, `10.0.0.0/8${text}`, `http://h/#${text}`]) {
        const message = messageOf(() => parse(candidate));
        expect(message).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u);
        expect(message.length).toBeLessThan(400);
      }
    }
  });
});
