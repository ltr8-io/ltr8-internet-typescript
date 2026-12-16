import { describe, expect, it } from 'vitest';
import {
  expandUriTemplate,
  hostNameParser,
  hostPortParser,
  hostPortRefusal,
  iriParser,
  iriRefusal,
  isCidrNetworkParserError,
  isHostParserError,
  isHostPortParserError,
  isInternetAddressParserError,
  isIriReferenceParserError,
  isMailboxParserError,
  isPunycodeParserError,
  isUriTemplateParserError,
  isValidIri,
  isValidUri,
  isValidUriTemplate,
  ipv4AddressParser,
  ipv4NetworkParser,
  mailboxParser,
  parseEui48,
  parseHost,
  parseHostName,
  parseHostPort,
  parseIpv4Address,
  parseIpv4Network,
  parseIri,
  parseMailbox,
  parsePunycode,
  parseUri,
  parseUriTemplate,
  tryParseIri,
  tryParseUri,
  tryParseUriTemplate,
  uriParser,
  uriRefusal,
  uriTemplateParser,
  uriTemplateRefusal,
  type UriTemplate,
} from '../src/index.js';

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('nothing was thrown');
}

/** A refusal of each kind of each family, thrown by a read. */
const THROWN = {
  address: [
    thrownBy(() => parseIpv4Address('1.2.3')),
    thrownBy(() =>
      ipv4AddressParser({ excluding: [parseIpv4Network('10.0.0.0/8')] }).parse('10.0.0.1'),
    ),
  ],
  network: [
    thrownBy(() => parseIpv4Network('10.0.0.0')),
    thrownBy(() => ipv4NetworkParser().parse('10.0.0.1/8')),
  ],
  host: [
    thrownBy(() => parseHostName('a_b')),
    thrownBy(() => parseHost('')),
    thrownBy(() => hostNameParser({ allowIdn: false }).parse('bücher.example')),
  ],
  hostPort: [
    thrownBy(() => parseHostPort('a:b')),
    thrownBy(() => hostPortParser({ allowNoPort: false }).parse('a')),
  ],
  reference: [
    thrownBy(() => parseUri('a b')),
    thrownBy(() => parseUri('a'.repeat(8193))),
    thrownBy(() => uriParser({ allowRelative: false }).parse('a')),
  ],
  mailbox: [
    thrownBy(() => parseMailbox('a')),
    thrownBy(() => mailboxParser({ allowDotAtomDomain: true, maxLength: 5 }).parse('ab@cde')),
  ],
  punycode: [thrownBy(() => parsePunycode('!')), thrownBy(() => parsePunycode('a'.repeat(257)))],
  template: [
    thrownBy(() => parseUriTemplate('{')),
    thrownBy(() => parseUriTemplate('a'.repeat(8193))),
    thrownBy(() => uriTemplateParser({ maxLevel: 1 }).parse('{+a}')),
  ],
} as const;

const GUARDS = {
  address: isInternetAddressParserError,
  network: isCidrNetworkParserError,
  host: isHostParserError,
  hostPort: isHostPortParserError,
  reference: isIriReferenceParserError,
  mailbox: isMailboxParserError,
  punycode: isPunycodeParserError,
  template: isUriTemplateParserError,
} as const;

const OTHERS: readonly unknown[] = [
  new Error('x'),
  new RangeError('x'),
  new SyntaxError('x'),
  new TypeError('x'),
  thrownBy(() => parseEui48('x')),
  thrownBy(() => expandUriTemplate(parseUriTemplate('{x:1}'), new Map([['x', ['a']]]))),
  undefined,
  null,
  0,
  'InternetAddressSyntaxError',
  { reason: 'DIGIT', index: 0 },
  { constraint: 'MAX_LENGTH', bound: 1 },
];

describe("each family's guard", () => {
  for (const [family, guard] of Object.entries(GUARDS)) {
    it(`${guard.name} is true of each kind of its family's refusals`, () => {
      const own = THROWN[family as keyof typeof THROWN];
      // Each family has a syntax refusal and at least one other kind, which are told apart.
      expect(own.some((error) => error instanceof SyntaxError)).toBe(true);
      expect(own.some((error) => error instanceof RangeError)).toBe(true);
      for (const error of own) {
        expect(guard(error), String(error)).toBe(true);
      }
    });

    it(`${guard.name} is false of every other family's, and of anything else`, () => {
      for (const [other, errors] of Object.entries(THROWN)) {
        if (other === family) continue;
        for (const error of errors) {
          expect(guard(error), `${String(error)} of ${other}`).toBe(false);
        }
      }
      for (const other of OTHERS) {
        expect(guard(other), String(other)).toBe(false);
      }
    });
  }
});

describe("a constraint's bound", () => {
  it('is the figure a length was held to, by every entry point of a reference', () => {
    const long = 'a'.repeat(8193);
    expect(thrownBy(() => parseIri(long))).toMatchObject({ constraint: 'MAX_LENGTH', bound: 8192 });
    expect(iriRefusal(long)).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 8192 });
    expect(uriRefusal(long)).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 8192 });
    expect(tryParseIri(long)).toBeUndefined();
    expect(tryParseUri(long)).toBeUndefined();
    expect(isValidIri(long)).toBe(false);
    expect(isValidUri(long)).toBe(false);
    const parser = iriParser({ minLength: 3, maxLength: 4 });
    expect(parser.refusal('ab')).toStrictEqual({ constraint: 'MIN_LENGTH', bound: 3 });
    expect(thrownBy(() => parser.parse('ab'))).toMatchObject({
      constraint: 'MIN_LENGTH',
      bound: 3,
    });
    expect(parser.refusal('abcde')).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 4 });
  });

  it('is the figure a length was held to, by every entry point of a template', () => {
    const long = 'a'.repeat(8193);
    expect(thrownBy(() => parseUriTemplate(long))).toMatchObject({ bound: 8192 });
    expect(uriTemplateRefusal(long)).toStrictEqual({ constraint: 'MAX_LENGTH', bound: 8192 });
    expect(tryParseUriTemplate(long)).toBeUndefined();
    expect(isValidUriTemplate(long)).toBe(false);
    // A template this library did not make is read again, held to the greatest length.
    const made: UriTemplate = { text: 'a'.repeat(65_537), level: 1, variables: [] };
    expect(thrownBy(() => expandUriTemplate(made, new Map()))).toMatchObject({
      name: 'UriTemplateConstraintError',
      constraint: 'MAX_LENGTH',
      bound: 65_536,
    });
  });

  it('is the figure a length was held to, of a mailbox', () => {
    const parser = mailboxParser({ allowDotAtomDomain: true, minLength: 7, maxLength: 9 });
    expect(parser.refusal('a@b.c')).toStrictEqual({ constraint: 'MIN_LENGTH', bound: 7 });
    expect(thrownBy(() => parser.parse('aaaaaa@b.c'))).toMatchObject({
      name: 'MailboxConstraintError',
      constraint: 'MAX_LENGTH',
      bound: 9,
    });
  });

  it('is absent for every constraint that is no length, as data and as an error', () => {
    const references = uriParser({ allowRelative: false, schemes: ['http'], allowFragment: false });
    for (const [text, constraint] of [
      ['a', 'ALLOW_RELATIVE'],
      ['ftp:a', 'SCHEMES'],
      ['http:a#', 'ALLOW_FRAGMENT'],
    ] as const) {
      expect(references.refusal(text)).toStrictEqual({ constraint });
      const error = thrownBy(() => references.parse(text));
      expect(error).toMatchObject({ constraint });
      expect('bound' in (error as object)).toBe(false);
    }
    const templates = uriTemplateParser({ maxLevel: 1 });
    expect(templates.refusal('{+a}')).toStrictEqual({ constraint: 'MAX_LEVEL' });
    expect('bound' in (thrownBy(() => templates.parse('{+a}')) as object)).toBe(false);
    expect(
      hostPortRefusal('a') === undefined && hostPortParser({ allowNoPort: false }).refusal('a'),
    ).toStrictEqual({ constraint: 'ALLOW_NO_PORT' });
    for (const errors of [THROWN.address, THROWN.network, THROWN.host, THROWN.hostPort]) {
      for (const error of errors) {
        expect('bound' in (error as object), String(error)).toBe(false);
      }
    }
  });
});
