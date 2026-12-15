import { describe, expect, it } from 'vitest';
import {
  CidrConstraintError,
  expandUriTemplate,
  HostNameConstraintError,
  hostNameParser,
  hostPortParser,
  ipv4AddressParser,
  ipv4NetworkParser,
  IriConstraintError,
  iriParser,
  mailboxParser,
  parseEui48,
  parseEui64,
  parseHost,
  parseHostName,
  parseHostPort,
  parseIpv4Address,
  parseIpv4Network,
  parseIpv6Address,
  parseIpv6Network,
  parseIri,
  parseMailbox,
  parsePunycode,
  parseUri,
  parseUriTemplate,
  uriParser,
  uriTemplateParser,
} from '../src/index.js';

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
      () => parseIpv4Address('1.2.3.\n[INFO] forged'),
      'not an IPv4 address: unexpected character at index 6',
    ],
    [
      'an IPv6 address',
      () => parseIpv6Address('1::2::3'),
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
      () => parseEui48('\u202E0-1B-63-84-45-E6'),
      'not an EUI-48 address: expected a hexadecimal digit at index 0',
    ],
    [
      'an EUI-64 address',
      () => parseEui64('00-1B-63-84-45-E6'),
      'not an EUI-64 address: expected 23 characters at index 17',
    ],
    [
      'a host name',
      () => parseHostName('a_b.example'),
      'not a host name: label character at index 1',
    ],
    [
      'a host name too long, which has no place',
      () => parseHostName(`${`${'a'.repeat(63)}.`.repeat(3)}${'a'.repeat(62)}`),
      'not a host name: name too long',
    ],
    ['a host', () => parseHost('[::1\u2028'), 'not a host: not ipv6 at index 4'],
    [
      'a URI reference',
      () => parseUri('http://h/\u{1D7CF}'),
      'not a URI reference: non ascii at index 9',
    ],
    [
      'an IRI reference',
      () => parseIri('http://h/\uD835'),
      'not an IRI reference: not ucschar at index 9',
    ],
    [
      'a mailbox',
      () => parseMailbox('a\u007F@b'),
      "not a mailbox: expected an atext character, '.' or '@' at index 1",
    ],
    [
      'a host and port',
      () => parseHostPort('a\n[INFO]:80'),
      'not a host and port: expected a host at index 1',
    ],
    [
      'Punycode',
      () => parsePunycode('a\u2028b'),
      'not Punycode: a character that is no base-36 digit at index 1',
    ],
    ['a URI Template', () => parseUriTemplate('/a\n{b}'), 'not a URI Template: literal at index 2'],
    [
      'a variable of a URI Template, which is ASCII and may be long',
      () =>
        expandUriTemplate(parseUriTemplate(`{${'v'.repeat(41)}:1}`), {
          ['v'.repeat(41)]: ['a'],
        }),
      'cannot expand the variable at index 1: a prefix applies to a string, and the value is a ' +
        'list or an associative array',
    ],
    [
      'a host and port an option refuses, which may be long',
      () => hostPortParser({ maxPort: 79 }).parse(`${'a'.repeat(41)}:80`),
      'the port is above the maximum',
    ],
    [
      'a URI Template an option refuses',
      () => uriTemplateParser({ maxLevel: 1 }).parse(`/${'a'.repeat(40)}{+b}`),
      'the template is of level 2, above the maximum, level 1',
    ],
    [
      'an address an option refuses',
      () => ipv4AddressParser({ within: [parseIpv4Network('10.0.0.0/8')] }).parse('192.0.2.1'),
      'the address lies inside none of the networks it must lie within',
    ],
    [
      'a network an option refuses',
      () => ipv4NetworkParser().parse('10.1.0.0/8'),
      'the network has a bit set past its prefix',
    ],
    [
      'a host name an option refuses',
      () => hostNameParser({ allowIdn: false }).parse('Bücher.example'),
      'the host name is internationalized, and only ASCII labels are admitted',
    ],
    [
      'a reference an option refuses, which may hold a separator or a format character',
      () => iriParser({ allowRelative: false }).parse('a\u2028b\u202Ec'),
      'the reference is relative, and a scheme is required',
    ],
    [
      'a reference longer than is read, which may hold anything',
      () => parseIri(`\n[INFO]\u202E${'\n'.repeat(8192)}`),
      'the text is longer than maxLength, 8192 code points',
    ],
    [
      'a URI Template longer than is read',
      () => uriTemplateParser({ maxLength: 1 }).parse('"\u2028'),
      'the text is longer than maxLength, 1 code points',
    ],
    [
      'a mailbox shorter than is read',
      () => mailboxParser({ allowDotAtomDomain: true, minLength: 9 }).parse('\n@b'),
      'the text is shorter than minLength, 9 code points',
    ],
    [
      'a reference an option refuses',
      () => uriParser({ allowRelative: false }).parse("a/'b'"),
      'the reference is relative, and a scheme is required',
    ],
  ];

  it.each(messages)('for %s names the fault and nothing of the text', (_name, parse, message) => {
    expect(messageOf(parse)).toBe(message);
  });

  it('is made of the arguments a caller gives the error, and of no text', () => {
    expect(new IriConstraintError('ALLOW_FRAGMENT').message).toBe(
      'the reference has a fragment, which is refused',
    );
    expect(new HostNameConstraintError('ALLOW_IDN').message).toBe(
      'the host name is internationalized, and only ASCII labels are admitted',
    );
    expect(new CidrConstraintError('WITHIN').message).toBe(
      'the network is a subnet of none of the networks it must lie within',
    );
  });

  it('is as long whatever the length of the text', () => {
    for (const length of [40, 41, 10_000]) {
      expect(messageOf(() => parseMailbox('x'.repeat(length)))).toBe(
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
    ['parseIpv4Address', parseIpv4Address],
    ['parseIpv6Address', parseIpv6Address],
    ['parseIpv4Network', parseIpv4Network],
    ['parseIpv6Network', parseIpv6Network],
    ['parseEui48', parseEui48],
    ['parseEui64', parseEui64],
    ['parseHostName', parseHostName],
    ['parseHost', parseHost],
    ['parseUri', parseUri],
    ['parseIri', parseIri],
    ['parseMailbox', parseMailbox],
    ['parseHostPort', parseHostPort],
    ['parsePunycode', parsePunycode],
    ['parseUriTemplate', parseUriTemplate],
    ['a host name parser', hostNameParser({ allowIdn: false }).parse],
    ['a reference parser', uriParser({ schemes: ['https'], allowFragment: false }).parse],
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
