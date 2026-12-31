import { describe, expect, it } from 'vitest';
import {
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_EUI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  type UriTemplate,
  expandUriTemplate,
  hostNameFormat,
  hostPortFormat,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  iriFormat,
  isCidrNetworkParserError,
  isHostParserError,
  isHostPortParserError,
  isInternetAddressParserError,
  isIriReferenceParserError,
  isMailboxParserError,
  isPunycodeParserError,
  isUriTemplateParserError,
  mailboxFormat,
  parseIpv4Network,
  parsePunycode,
  uriTemplateFormat,
} from '../src/index.js';
import { refusalOf, uriFormat } from './support.js';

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
    thrownBy(() => STANDARD_IPV4_ADDRESS_FORMAT.read('1.2.3')),
    thrownBy(() =>
      ipv4AddressFormat({ excluding: [parseIpv4Network('10.0.0.0/8')] }).read('10.0.0.1'),
    ),
  ],
  network: [
    thrownBy(() => parseIpv4Network('10.0.0.0')),
    thrownBy(() => ipv4NetworkFormat().read('10.0.0.1/8')),
  ],
  host: [
    thrownBy(() => STANDARD_HOST_NAME_FORMAT.read('a_b')),
    thrownBy(() => STANDARD_HOST_FORMAT.read('')),
    thrownBy(() => hostNameFormat({ refuseIdn: true }).read('bücher.example')),
  ],
  hostPort: [
    thrownBy(() => STANDARD_HOST_PORT_FORMAT.read('a:b')),
    thrownBy(() => hostPortFormat({ refuseNoPort: true }).read('a')),
    thrownBy(() => hostPortFormat({ minPort: 2 }).read('a:1')),
  ],
  reference: [
    thrownBy(() => STANDARD_URI_FORMAT.read('a b')),
    thrownBy(() => STANDARD_URI_FORMAT.read('a'.repeat(8193))),
    thrownBy(() => uriFormat({ refuseRelative: true }).read('a')),
    thrownBy(() => uriFormat({ schemes: ['b'] }).read('a')),
  ],
  mailbox: [
    thrownBy(() => STANDARD_MAILBOX_FORMAT.read('a')),
    thrownBy(() => mailboxFormat({ allowDotAtomDomain: true, maxLength: 5 }).read('ab@cde')),
  ],
  punycode: [thrownBy(() => parsePunycode('!')), thrownBy(() => parsePunycode('a'.repeat(257)))],
  template: [
    thrownBy(() => STANDARD_URI_TEMPLATE_FORMAT.read('{')),
    thrownBy(() => STANDARD_URI_TEMPLATE_FORMAT.read('a'.repeat(8193))),
    thrownBy(() => uriTemplateFormat({ maxLevel: 1 }).read('{+a}')),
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
  thrownBy(() => STANDARD_EUI_FORMAT.read('x')),
  thrownBy(() =>
    expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{x:1}'), new Map([['x', ['a']]])),
  ),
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
      // Each family has a syntax refusal and, but a host's, which no option refuses, at least one
      // other kind, which are told apart.
      expect(own.some((error) => error instanceof SyntaxError)).toBe(true);
      expect(own.some((error) => error instanceof RangeError)).toBe(family !== 'host');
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
    expect(thrownBy(() => STANDARD_IRI_FORMAT.read(long))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 8192,
    });
    expect(refusalOf(STANDARD_IRI_FORMAT, long)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 8192,
      count: 8193,
    });
    expect(refusalOf(STANDARD_URI_FORMAT, long)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 8192,
      count: 8193,
    });
    expect(STANDARD_IRI_FORMAT.tryRead(long)).toBeUndefined();
    expect(STANDARD_URI_FORMAT.tryRead(long)).toBeUndefined();
    expect(STANDARD_IRI_FORMAT.isValid(long)).toBe(false);
    expect(STANDARD_URI_FORMAT.isValid(long)).toBe(false);
    const parser = iriFormat({ minLength: 3, maxLength: 4 });
    expect(refusalOf(parser, 'ab')).toStrictEqual({ constraint: 'MIN_LENGTH', bound: 3, count: 2 });
    expect(thrownBy(() => parser.read('ab'))).toMatchObject({
      constraint: 'MIN_LENGTH',
      bound: 3,
    });
    expect(refusalOf(parser, 'abcde')).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 4,
      count: 5,
    });
  });

  it('is the figure a length was held to, by every entry point of a template', () => {
    const long = 'a'.repeat(8193);
    expect(thrownBy(() => STANDARD_URI_TEMPLATE_FORMAT.read(long))).toMatchObject({ bound: 8192 });
    expect(refusalOf(STANDARD_URI_TEMPLATE_FORMAT, long)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 8192,
      count: 8193,
    });
    expect(STANDARD_URI_TEMPLATE_FORMAT.tryRead(long)).toBeUndefined();
    expect(STANDARD_URI_TEMPLATE_FORMAT.isValid(long)).toBe(false);
    // A template this library did not make is read again, held to the greatest length.
    const made: UriTemplate = { text: 'a'.repeat(65_537), level: 1, variables: [] };
    expect(thrownBy(() => expandUriTemplate(made, new Map()))).toMatchObject({
      name: 'UriTemplateConstraintError',
      constraint: 'MAX_LENGTH',
      bound: 65_536,
    });
  });

  it('is the figure a length was held to, of a mailbox', () => {
    const parser = mailboxFormat({ allowDotAtomDomain: true, minLength: 7, maxLength: 9 });
    expect(refusalOf(parser, 'a@b.c')).toStrictEqual({
      constraint: 'MIN_LENGTH',
      bound: 7,
      count: 5,
    });
    expect(thrownBy(() => parser.read('aaaaaa@b.c'))).toMatchObject({
      name: 'MailboxConstraintError',
      constraint: 'MAX_LENGTH',
      bound: 9,
    });
  });

  it("is the option's figure, never the figure read, of a port, a prefix and a level", () => {
    const ports = hostPortFormat({ minPort: 10, maxPort: 100 });
    const networks = ipv4NetworkFormat({ minPrefix: 16, maxPrefix: 24 });
    const templates = uriTemplateFormat({ maxLevel: 1 });
    const read: readonly (readonly [() => unknown, string, string, number])[] = [
      [() => ports.read('a:5'), 'HostPortConstraintError', 'MIN_PORT', 10],
      [() => ports.read('a:500'), 'HostPortConstraintError', 'MAX_PORT', 100],
      [
        () => ports.write(STANDARD_HOST_PORT_FORMAT.read('a:5')),
        'HostPortConstraintError',
        'MIN_PORT',
        10,
      ],
      [() => ports.writeString('a:500'), 'HostPortConstraintError', 'MAX_PORT', 100],
      [() => networks.read('10.0.0.0/8'), 'CidrConstraintError', 'MIN_PREFIX', 16],
      [() => networks.read('10.0.0.0/32'), 'CidrConstraintError', 'MAX_PREFIX', 24],
      [
        () => networks.write(parseIpv4Network('10.0.0.0/8')),
        'CidrConstraintError',
        'MIN_PREFIX',
        16,
      ],
      [() => networks.writeParts(0x0a000000, 30), 'CidrConstraintError', 'MAX_PREFIX', 24],
      [() => templates.read('{+a}'), 'UriTemplateConstraintError', 'MAX_LEVEL', 1],
      [() => templates.read('{a*}'), 'UriTemplateConstraintError', 'MAX_LEVEL', 1],
      [
        () => templates.write(STANDARD_URI_TEMPLATE_FORMAT.read('{a*}')),
        'UriTemplateConstraintError',
        'MAX_LEVEL',
        1,
      ],
    ];
    for (const [run, name, constraint, bound] of read) {
      const error = thrownBy(run);
      expect(error, String(error)).toMatchObject({ name, constraint, bound });
      expect('count' in (error as object), String(error)).toBe(false);
    }
    expect(refusalOf(ports, 'a:5')).toStrictEqual({ constraint: 'MIN_PORT', bound: 10 });
    expect(refusalOf(networks, '10.0.0.0/32')).toStrictEqual({
      constraint: 'MAX_PREFIX',
      bound: 24,
    });
    expect(refusalOf(templates, '{+a}')).toStrictEqual({ constraint: 'MAX_LEVEL', bound: 1 });
    expect((thrownBy(() => templates.read('{a*}')) as Error).message).toBe(
      'the template is of a level above the maximum, level 1',
    );
  });

  it('is absent for a set and for host bits, as data and as an error', () => {
    const references = uriFormat({ schemes: ['http'] });
    for (const [text, constraint] of [
      ['a', 'SCHEMES'],
      ['ftp:a', 'SCHEMES'],
    ] as const) {
      expect(refusalOf(references, text)).toStrictEqual({ constraint });
      const error = thrownBy(() => references.read(text));
      expect(error).toMatchObject({ constraint });
      expect('bound' in (error as object)).toBe(false);
    }
    const networks = ipv4NetworkFormat({
      within: [parseIpv4Network('10.0.0.0/8')],
      excluding: [parseIpv4Network('10.1.0.0/16')],
    });
    for (const [text, constraint] of [
      ['10.0.0.1/8', 'ZERO_HOST_BITS'],
      ['192.0.2.0/24', 'WITHIN'],
      ['10.1.2.0/24', 'EXCLUDING'],
    ] as const) {
      expect(refusalOf(networks, text)).toStrictEqual({ constraint });
      expect('bound' in (thrownBy(() => networks.read(text)) as object)).toBe(false);
    }
    for (const errors of [THROWN.address, THROWN.network, THROWN.host]) {
      for (const error of errors) {
        expect('bound' in (error as object), String(error)).toBe(false);
      }
    }
  });
});
