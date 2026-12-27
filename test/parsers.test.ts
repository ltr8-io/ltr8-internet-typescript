import { describe, expect, it } from 'vitest';
import {
  type CidrConstraint,
  CidrConstraintError,
  CidrSyntaxError,
  HostNameConstraintError,
  HostSyntaxError,
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  type Ipv4Network,
  type Ipv6Network,
  IriConstraintError,
  IriSyntaxError,
  MacAddressSyntaxError,
  MailboxSyntaxError,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_MAC_ADDRESS_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  hostNameFormat,
  ipv4AddressFormat,
  ipv4AddressOptionViolations,
  ipv4NetworkFormat,
  ipv4NetworkOptionViolations,
  ipv6AddressFormat,
  ipv6AddressOptionViolations,
  ipv6NetworkFormat,
  ipv6NetworkOptionViolations,
  iriFormat,
  iriOptionViolations,
  isValidIpv4Network,
  isValidIpv6Network,
  parseIpv4Network,
  parseIpv6Network,
  tryParseIpv4Network,
  tryParseIpv6Network,
} from '../src/index.js';
import { EUI_64_FORMAT, thrownOf, uriFormat } from './support.js';

const BUCHER = 'bücher.example';
const ARABIC = 'مثال';

function v4(...networks: string[]): Ipv4Network[] {
  return networks.map(parseIpv4Network);
}

function v6(...networks: string[]): Ipv6Network[] {
  return networks.map(parseIpv6Network);
}

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('nothing was thrown');
}

function constraintOf(run: () => unknown): string {
  const error = thrownBy(run);
  if (
    error instanceof InternetAddressConstraintError ||
    error instanceof CidrConstraintError ||
    error instanceof HostNameConstraintError ||
    error instanceof IriConstraintError
  ) {
    expect(error).toBeInstanceOf(RangeError);
    return error.constraint;
  }
  throw error;
}

const PRIVATE_V4 = ipv4AddressFormat({
  within: v4('10.0.0.0/8', '192.168.0.0/16'),
  excluding: v4('10.1.0.0/16'),
});
const DOCUMENTATION_V6 = ipv6AddressFormat({
  within: v6('2001:db8::/32'),
  excluding: v6('2001:db8:1::/48'),
});
const SUBNET_V4 = ipv4NetworkFormat({
  minPrefix: 16,
  maxPrefix: 24,
  within: v4('10.0.0.0/8'),
  excluding: v4('10.1.0.0/16'),
});
const SUBNET_V6 = ipv6NetworkFormat({
  minPrefix: 32,
  maxPrefix: 64,
  within: v6('2001:db8::/32'),
  excluding: v6('2001:db8:1::/48'),
});
const ASCII_NAMES = hostNameFormat({ allowIdn: false });
const WEB = uriFormat({ schemes: ['http', 'HTTPS'], allowRelative: false, allowFragment: false });
const WEB_REFERENCE = iriFormat({ schemes: ['https'] });

function assertRefused(
  parser: {
    readonly read: (text: string) => unknown;
    readonly tryRead: (text: string) => unknown;
    readonly isValid: (text: string) => boolean;
  },
  text: string,
  constraint: CidrConstraint,
): void {
  expect(
    constraintOf(() => parser.read(text)),
    text,
  ).toBe(constraint);
  expect(parser.tryRead(text), text).toBeUndefined();
  expect(parser.isValid(text), text).toBe(false);
}

describe('an address parser', () => {
  it('admits an address within its networks and outside those excluded', () => {
    expect(PRIVATE_V4.read('10.2.3.4')).toBe(STANDARD_IPV4_ADDRESS_FORMAT.read('10.2.3.4'));
    expect(PRIVATE_V4.read('192.168.1.1')).toBe(STANDARD_IPV4_ADDRESS_FORMAT.read('192.168.1.1'));
    expect(constraintOf(() => PRIVATE_V4.read('172.16.0.1'))).toBe('WITHIN');
    expect(constraintOf(() => PRIVATE_V4.read('10.1.2.3'))).toBe('EXCLUDING');
    const syntax = thrownBy(() => PRIVATE_V4.read('10.0.0'));
    expect(syntax).toBeInstanceOf(InternetAddressSyntaxError);
    expect((syntax as InternetAddressSyntaxError).reason).toBe('UNEXPECTED_END');
    expect(DOCUMENTATION_V6.read('2001:db8::1')).toBe(
      STANDARD_IPV6_ADDRESS_FORMAT.read('2001:db8::1'),
    );
    expect(constraintOf(() => DOCUMENTATION_V6.read('fe80::1'))).toBe('WITHIN');
    expect(constraintOf(() => DOCUMENTATION_V6.read('2001:db8:1::5'))).toBe('EXCLUDING');
  });

  it('judges within before excluding', () => {
    const parser = ipv4AddressFormat({
      within: v4('192.168.0.0/16'),
      excluding: v4('10.0.0.0/8'),
    });
    expect(parser.isWritable(STANDARD_IPV4_ADDRESS_FORMAT.read('10.0.0.1'))).toBe(false);
    expect(
      thrownOf(() => parser.write(STANDARD_IPV4_ADDRESS_FORMAT.read('10.0.0.1'))),
    ).toMatchObject({ constraint: 'WITHIN' });
  });

  it('an unset within admits every address', () => {
    const parser = ipv4AddressFormat({ excluding: v4('10.0.0.0/8') });
    expect(parser.isValid('203.0.113.1')).toBe(true);
    expect(parser.isValid('10.9.9.9')).toBe(false);
    expect(ipv6AddressFormat().isValid('::')).toBe(true);
    expect(parser.options).toEqual({ excluding: ['10.0.0.0/8'] });
  });

  it('makes no parser of an empty within, which would admit nothing', () => {
    expect(ipv4AddressOptionViolations({ within: [] })).toEqual([
      {
        rule: 'EMPTY',
        option: 'within',
        message: 'within is empty, so the format would admit nothing',
      },
    ]);
    expect(() => ipv4AddressFormat({ within: [] })).toThrow(RangeError);
    expect(() => ipv6NetworkFormat({ within: [] })).toThrow(RangeError);
    expect(ipv4NetworkOptionViolations({ minPrefix: 8, within: [] }).map((v) => v.option)).toEqual([
      'within',
    ]);
  });

  it('reads an empty excluding as written, excluding nothing', () => {
    expect(ipv4AddressFormat({ excluding: [] }).isValid('10.0.0.1')).toBe(true);
    expect(ipv6NetworkFormat({ excluding: [] }).isValid('2001:db8::/32')).toBe(true);
  });

  it('isWritable and write judge an address value', () => {
    expect(PRIVATE_V4.isWritable(STANDARD_IPV4_ADDRESS_FORMAT.read('10.2.3.4'))).toBe(true);
    expect(PRIVATE_V4.isWritable(STANDARD_IPV4_ADDRESS_FORMAT.read('8.8.8.8'))).toBe(false);
    expect(
      thrownOf(() => PRIVATE_V4.write(STANDARD_IPV4_ADDRESS_FORMAT.read('8.8.8.8'))),
    ).toMatchObject({ constraint: 'WITHIN' });
    expect(PRIVATE_V4.isWritable(STANDARD_IPV4_ADDRESS_FORMAT.read('10.1.0.0'))).toBe(false);
    expect(
      thrownOf(() => PRIVATE_V4.write(STANDARD_IPV4_ADDRESS_FORMAT.read('10.1.0.0'))),
    ).toMatchObject({ constraint: 'EXCLUDING' });
    expect(DOCUMENTATION_V6.isWritable(STANDARD_IPV6_ADDRESS_FORMAT.read('::ffff:10.0.0.1'))).toBe(
      false,
    );
  });

  it('a constraint refusal carries the constraint, and not the value refused', () => {
    const address = thrownBy(() => PRIVATE_V4.read('172.16.0.1'));
    expect(address).toBeInstanceOf(InternetAddressConstraintError);
    expect(Object.keys(address as object).sort()).toEqual(['constraint', 'name']);
    const network = thrownBy(() => ipv4NetworkFormat().read('10.1.0.0/8'));
    expect(network).toBeInstanceOf(CidrConstraintError);
    expect(Object.keys(network as object).sort()).toEqual(['constraint', 'name']);
  });

  it('refuses a network of the other family', () => {
    const violations = ipv6AddressOptionViolations({
      excluding: v4('10.0.0.0/8') as unknown as Ipv6Network[],
    });
    expect(violations).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'excluding',
        index: 0,
        message: 'excluding holds 10.0.0.0/8, which is not an IPv6 network',
      },
    ]);
    expect(violations.every((violation) => Object.isFrozen(violation))).toBe(true);
    const thrown = thrownBy(() =>
      ipv6AddressFormat({ excluding: v4('10.0.0.0/8') as unknown as Ipv6Network[] }),
    );
    expect(thrown).toBeInstanceOf(RangeError);
    expect((thrown as Error).message.startsWith('excluding')).toBe(true);
    expect(ipv4AddressOptionViolations({ within: v4('10.0.0.0/8') })).toEqual([]);
  });

  it('is frozen, its options with it', () => {
    expect(Object.isFrozen(PRIVATE_V4)).toBe(true);
    expect(Object.isFrozen(PRIVATE_V4.options)).toBe(true);
    expect(Object.isFrozen(PRIVATE_V4.options.within)).toBe(true);
  });
});

describe('a network parser', () => {
  it('judges a network in order', () => {
    expect(SUBNET_V4.read('10.2.0.0/16')).toBe(parseIpv4Network('10.2.0.0/16'));
    assertRefused(SUBNET_V4, '10.2.0.1/16', 'ZERO_HOST_BITS');
    assertRefused(SUBNET_V4, '10.0.0.1/8', 'ZERO_HOST_BITS'); // and below minPrefix
    // The prefix length is judged before the networks it must lie within.
    const inside = ipv4NetworkFormat({ maxPrefix: 24, within: [parseIpv4Network('10.0.0.0/8')] });
    assertRefused(inside, '192.0.2.0/25', 'MAX_PREFIX');
    assertRefused(inside, '192.0.2.0/24', 'WITHIN');
    assertRefused(SUBNET_V4, '10.0.0.0/8', 'MIN_PREFIX'); // and overlapping 10.1.0.0/16
    assertRefused(SUBNET_V4, '10.2.0.0/25', 'MAX_PREFIX');
    assertRefused(SUBNET_V4, '172.16.0.0/16', 'WITHIN');
    assertRefused(SUBNET_V4, '10.1.0.0/16', 'EXCLUDING');
    assertRefused(SUBNET_V4, '10.1.2.0/24', 'EXCLUDING');
    assertRefused(SUBNET_V6, '2001:db8::1/32', 'ZERO_HOST_BITS');
    assertRefused(SUBNET_V6, '2001::/16', 'MIN_PREFIX');
    assertRefused(SUBNET_V6, '2001:db8::/96', 'MAX_PREFIX');
    assertRefused(SUBNET_V6, 'fe80::/32', 'WITHIN');
    assertRefused(SUBNET_V6, '2001:db8:1::/48', 'EXCLUDING');
  });

  it('excluding refuses overlap, not only containment', () => {
    const parser = ipv4NetworkFormat({ excluding: v4('10.1.0.0/16') });
    assertRefused(parser, '10.0.0.0/8', 'EXCLUDING');
    expect(parser.isValid('10.2.0.0/16')).toBe(true);
  });

  it('a parser of no options is ready to use', () => {
    expect(ipv4AddressFormat().read('192.0.2.1')).toBe('192.0.2.1');
    expect(ipv6AddressFormat().read('::ffff:192.0.2.1')).toBe('::ffff:192.0.2.1');
    expect(ipv4NetworkFormat().read('10.0.0.0/8')).toBe('10.0.0.0/8');
    expect(ipv6NetworkFormat().read('2001:db8::/32')).toBe('2001:db8::/32');
    expect(ipv4AddressFormat().options).toEqual({});
    expect(ipv6NetworkFormat().options).toEqual({});
    assertRefused(ipv6NetworkFormat(), '2001:db8::1/32', 'ZERO_HOST_BITS');
  });

  it('always judges host bits', () => {
    const unconstrained = ipv4NetworkFormat();
    assertRefused(unconstrained, '10.1.0.0/8', 'ZERO_HOST_BITS');
    expect(isValidIpv4Network('10.1.0.0/8')).toBe(true);
    expect('minPrefix' in unconstrained.options).toBe(false);
    expect('maxPrefix' in unconstrained.options).toBe(false);
    expect(SUBNET_V4.options.minPrefix).toBe(16);
    expect(SUBNET_V4.options.maxPrefix).toBe(24);
  });

  it('violation judges a network value', () => {
    expect(SUBNET_V4.isWritable(parseIpv4Network('10.2.3.0/24'))).toBe(true);
    expect(SUBNET_V4.isWritable(parseIpv4Network('10.2.3.1/24'))).toBe(false);
    expect(thrownOf(() => SUBNET_V4.write(parseIpv4Network('10.2.3.1/24')))).toMatchObject({
      constraint: 'ZERO_HOST_BITS',
    });
    expect(SUBNET_V6.isWritable(parseIpv6Network('fd00::/48'))).toBe(false);
    expect(thrownOf(() => SUBNET_V6.write(parseIpv6Network('fd00::/48')))).toMatchObject({
      constraint: 'WITHIN',
    });
  });

  it('judges syntax before the options', () => {
    const above = thrownBy(() => SUBNET_V4.read('10.0.0.0/33'));
    expect(above).toBeInstanceOf(CidrSyntaxError);
    expect((above as CidrSyntaxError).reason).toBe('PREFIX_ABOVE_WIDTH');
    expect((thrownBy(() => SUBNET_V4.read('10.0.0/8')) as CidrSyntaxError).reason).toBe('ADDRESS');
  });

  it('refuses incoherent options, and says every one', () => {
    const refused = (build: () => unknown): string => {
      const thrown = thrownBy(build);
      expect(thrown).toBeInstanceOf(RangeError);
      return (thrown as Error).message;
    };
    expect(refused(() => ipv4NetworkFormat({ minPrefix: -1 })).startsWith('minPrefix')).toBe(true);
    expect(refused(() => ipv4NetworkFormat({ maxPrefix: 33 })).startsWith('maxPrefix')).toBe(true);
    expect(refused(() => ipv6NetworkFormat({ maxPrefix: 129 })).startsWith('maxPrefix')).toBe(true);
    expect(
      refused(() => ipv4NetworkFormat({ minPrefix: 20, maxPrefix: 10 })).startsWith('minPrefix'),
    ).toBe(true);
    expect(ipv6NetworkFormat({ minPrefix: 0, maxPrefix: 128 }).options.maxPrefix).toBe(128);
    expect(ipv4NetworkFormat({ minPrefix: 7, maxPrefix: 7 }).options.minPrefix).toBe(7);
    expect(
      refused(() =>
        ipv4NetworkFormat({ within: v6('::/0') as unknown as Ipv4Network[] }),
      ).startsWith('within'),
    ).toBe(true);
    // Every violation, in order: each bound, the two against each other, then the lists.
    expect(
      ipv4NetworkOptionViolations({
        minPrefix: 40,
        maxPrefix: -1,
        within: v6('2001:db8::/32', '::/0') as unknown as Ipv4Network[],
        excluding: v6('fe80::/10') as unknown as Ipv4Network[],
      }),
    ).toEqual([
      {
        rule: 'OUT_OF_RANGE',
        option: 'minPrefix',
        message: 'minPrefix 40 is outside 0-32, the prefix lengths of an IPv4 network',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'maxPrefix',
        message: 'maxPrefix -1 is outside 0-32, the prefix lengths of an IPv4 network',
      },
      {
        rule: 'CONFLICT',
        option: 'minPrefix',
        other: 'maxPrefix',
        message: 'minPrefix 40 is above maxPrefix -1',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'within',
        index: 0,
        message: 'within holds 2001:db8::/32, which is not an IPv4 network',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'within',
        index: 1,
        message: 'within holds ::/0, which is not an IPv4 network',
      },
      {
        rule: 'OUT_OF_RANGE',
        option: 'excluding',
        index: 0,
        message: 'excluding holds fe80::/10, which is not an IPv4 network',
      },
    ]);
    expect(ipv6NetworkOptionViolations({ minPrefix: 32, maxPrefix: 64 })).toEqual([]);
    expect(ipv4NetworkOptionViolations({ minPrefix: 1.5 })[0]?.option).toBe('minPrefix');
  });

  it('is a TypeError for an option of the wrong type', () => {
    expect(() => ipv4NetworkFormat({ minPrefix: '8' as unknown as number })).toThrow(TypeError);
    expect(() => ipv4NetworkFormat({ within: '10.0.0.0/8' as unknown as Ipv4Network[] })).toThrow(
      TypeError,
    );
    expect(() => ipv4AddressFormat({ within: ['nope'] as unknown as Ipv4Network[] })).toThrow(
      TypeError,
    );
  });
});

describe('a host name parser', () => {
  it('allowIdn refuses an internationalized name in either form', () => {
    expect(ASCII_NAMES.read('Example.COM')).toBe(STANDARD_HOST_NAME_FORMAT.read('example.com'));
    expect(constraintOf(() => ASCII_NAMES.read(BUCHER))).toBe('ALLOW_IDN');
    expect(constraintOf(() => ASCII_NAMES.read('xn--bcher-kva.example'))).toBe('ALLOW_IDN');
    const syntax = thrownBy(() => ASCII_NAMES.read('example.com.'));
    expect(syntax).toBeInstanceOf(HostSyntaxError);
    expect((syntax as HostSyntaxError).reason).toBe('TRAILING_DOT');
    expect(ASCII_NAMES.options).toEqual({ allowIdn: false });
  });

  it('a constraint carries the constraint, and not the name refused', () => {
    const thrown = thrownBy(() => ASCII_NAMES.read('xn--bcher-kva.example'));
    expect(thrown).toBeInstanceOf(HostNameConstraintError);
    expect(Object.keys(thrown as object).sort()).toEqual(['constraint', 'name']);
    expect(ASCII_NAMES.isWritable(STANDARD_HOST_NAME_FORMAT.read(BUCHER))).toBe(false);
    expect(thrownOf(() => ASCII_NAMES.write(STANDARD_HOST_NAME_FORMAT.read(BUCHER)))).toMatchObject(
      { constraint: 'ALLOW_IDN' },
    );
    expect(ASCII_NAMES.isWritable(STANDARD_HOST_NAME_FORMAT.read('example.com'))).toBe(true);
    expect(ASCII_NAMES.isWritable(null as unknown as never)).toBe(false);
    expect(() => ASCII_NAMES.write(null as unknown as never)).toThrow(TypeError);
  });

  it('with no option set reads every host name', () => {
    expect(hostNameFormat().options).toEqual({ allowIdn: true });
    expect(hostNameFormat().read('xn--bcher-kva.example')).toBe(BUCHER);
    expect(hostNameFormat({ allowIdn: true }).isValid(BUCHER)).toBe(true);
    expect(() => hostNameFormat({ allowIdn: 'no' as unknown as boolean })).toThrow(TypeError);
    expect(Object.isFrozen(ASCII_NAMES)).toBe(true);
    expect(Object.isFrozen(ASCII_NAMES.options)).toBe(true);
  });
});

describe('a reference parser', () => {
  it('judges relative, then scheme, then fragment', () => {
    expect(constraintOf(() => WEB.read('foo/bar#x'))).toBe('ALLOW_RELATIVE');
    expect(constraintOf(() => WEB.read('ftp://example.com/#x'))).toBe('SCHEMES');
    expect(constraintOf(() => WEB.read('https://example.com/#x'))).toBe('ALLOW_FRAGMENT');
    expect(constraintOf(() => WEB.read('https://example.com/#'))).toBe('ALLOW_FRAGMENT');
    expect(WEB.read('https://example.com/a?b')).toBe(
      STANDARD_URI_FORMAT.read('https://example.com/a?b'),
    );
  });

  it('compares a scheme without ASCII case, and no scheme is outside every list', () => {
    expect(WEB.isValid('HTTP://example.com/')).toBe(true);
    expect(WEB.isValid('https://example.com/')).toBe(true);
    expect(WEB.isValid('hTtPs://example.com/')).toBe(true);
    expect(constraintOf(() => WEB_REFERENCE.read('foo/bar'))).toBe('SCHEMES');
    expect(constraintOf(() => WEB_REFERENCE.read('http://a.example/'))).toBe('SCHEMES');
    expect(WEB.options.schemes).toEqual(['http', 'HTTPS']);
    // Only A to Z fold: U+017F, which lower-cases to no ASCII letter and upper-cases to S, and
    // U+212A, the Kelvin sign, which lower-cases to k, name no ASCII scheme.
    expect(uriFormat({ schemes: ['ſ', 'K'] }).isValid('s:x')).toBe(false);
    expect(uriFormat({ schemes: ['ſ', 'K'] }).isValid('k:x')).toBe(false);
  });

  it('a constraint carries the constraint, and not the reference refused', () => {
    const thrown = thrownBy(() => WEB.read('ftp://example.com/'));
    expect(thrown).toBeInstanceOf(IriConstraintError);
    expect(Object.keys(thrown as object).sort()).toEqual(['constraint', 'name']);
    expect(WEB.isWritable(STANDARD_URI_FORMAT.read('foo'))).toBe(false);
    expect(thrownOf(() => WEB.write(STANDARD_URI_FORMAT.read('foo')))).toMatchObject({
      constraint: 'ALLOW_RELATIVE',
    });
    expect(WEB.isWritable(STANDARD_URI_FORMAT.read('http://h/'))).toBe(true);
    expect(WEB.isWritable(null as unknown as never)).toBe(false);
    expect(() => WEB.write(null as unknown as never)).toThrow(TypeError);
  });

  it('the grammar is an option, and the formats of each are typed apart', () => {
    expect(WEB.options.grammar).toBe('URI');
    expect(WEB_REFERENCE.options.grammar).toBe('IRI');
    const thrown = thrownBy(() => uriFormat().read('https://example.com/café'));
    expect(thrown).toBeInstanceOf(IriSyntaxError);
    expect((thrown as IriSyntaxError).reason).toBe('NON_ASCII');
    expect(iriFormat().read('https://example.com/café')).toBe('https://example.com/café');
  });

  it('with no option set reads every reference', () => {
    for (const [parser, grammar] of [
      [uriFormat(), 'URI'],
      [iriFormat(), 'IRI'],
    ] as const) {
      expect(parser.options).toEqual({
        grammar,
        minLength: 0,
        maxLength: 8192,
        allowRelative: true,
        allowFragment: true,
      });
      expect('schemes' in parser.options).toBe(false);
      expect(parser.isValid('foo/bar#x')).toBe(true);
      expect(parser.isValid('ftp://example.com/#')).toBe(true);
    }
  });

  it('makes no parser of an empty list of schemes, which would admit nothing', () => {
    for (const [violations, factory] of [
      [iriOptionViolations, uriFormat],
      [iriOptionViolations, iriFormat],
    ] as const) {
      expect(violations({ schemes: [], allowRelative: true })).toEqual([
        {
          rule: 'EMPTY',
          option: 'schemes',
          message: 'schemes is empty, so the format would admit nothing',
        },
      ]);
      expect(violations({ schemes: ['http'] })).toEqual([]);
      expect(() => factory({ schemes: [] })).toThrow(RangeError);
    }
  });

  it('is a TypeError for an option of the wrong type', () => {
    expect(() => uriFormat({ schemes: ['http', null as unknown as string] })).toThrow(TypeError);
    expect(() => uriFormat({ schemes: 'http' as unknown as string[] })).toThrow(TypeError);
    expect(() => iriFormat({ allowRelative: 0 as unknown as boolean })).toThrow(TypeError);
  });

  it('is frozen, its options with it, and keeps its own list of schemes', () => {
    const schemes = ['http'];
    const parser = uriFormat({ schemes });
    schemes.push('ftp');
    expect(parser.options.schemes).toEqual(['http']);
    expect(Object.isFrozen(parser)).toBe(true);
    expect(Object.isFrozen(parser.options)).toBe(true);
    expect(Object.isFrozen(parser.options.schemes)).toBe(true);
  });
});

interface EntryPoint {
  readonly name: string;
  readonly read: (text: string) => unknown;
  readonly tryRead: (text: string) => unknown;
  readonly isValid: (text: string) => boolean;
}

const ENTRY_POINTS: readonly EntryPoint[] = [
  {
    name: 'IPv4 address',
    read: STANDARD_IPV4_ADDRESS_FORMAT.read,
    tryRead: STANDARD_IPV4_ADDRESS_FORMAT.tryRead,
    isValid: STANDARD_IPV4_ADDRESS_FORMAT.isValid,
  },
  {
    name: 'IPv6 address',
    read: STANDARD_IPV6_ADDRESS_FORMAT.read,
    tryRead: STANDARD_IPV6_ADDRESS_FORMAT.tryRead,
    isValid: STANDARD_IPV6_ADDRESS_FORMAT.isValid,
  },
  {
    name: 'IPv4 network',
    read: parseIpv4Network,
    tryRead: tryParseIpv4Network,
    isValid: isValidIpv4Network,
  },
  {
    name: 'IPv6 network',
    read: parseIpv6Network,
    tryRead: tryParseIpv6Network,
    isValid: isValidIpv6Network,
  },
  {
    name: 'EUI-48',
    read: STANDARD_MAC_ADDRESS_FORMAT.read,
    tryRead: STANDARD_MAC_ADDRESS_FORMAT.tryRead,
    isValid: STANDARD_MAC_ADDRESS_FORMAT.isValid,
  },
  {
    name: 'EUI-64',
    read: EUI_64_FORMAT.read,
    tryRead: EUI_64_FORMAT.tryRead,
    isValid: EUI_64_FORMAT.isValid,
  },
  {
    name: 'host name',
    read: STANDARD_HOST_NAME_FORMAT.read,
    tryRead: STANDARD_HOST_NAME_FORMAT.tryRead,
    isValid: STANDARD_HOST_NAME_FORMAT.isValid,
  },
  {
    name: 'host',
    read: STANDARD_HOST_FORMAT.read,
    tryRead: STANDARD_HOST_FORMAT.tryRead,
    isValid: STANDARD_HOST_FORMAT.isValid,
  },
  {
    name: 'URI',
    read: STANDARD_URI_FORMAT.read,
    tryRead: STANDARD_URI_FORMAT.tryRead,
    isValid: STANDARD_URI_FORMAT.isValid,
  },
  {
    name: 'IRI',
    read: STANDARD_IRI_FORMAT.read,
    tryRead: STANDARD_IRI_FORMAT.tryRead,
    isValid: STANDARD_IRI_FORMAT.isValid,
  },
  {
    name: 'mailbox',
    read: STANDARD_MAILBOX_FORMAT.read,
    tryRead: STANDARD_MAILBOX_FORMAT.tryRead,
    isValid: STANDARD_MAILBOX_FORMAT.isValid,
  },
  { name: 'PRIVATE_V4', ...PRIVATE_V4 },
  { name: 'DOCUMENTATION_V6', ...DOCUMENTATION_V6 },
  { name: 'SUBNET_V4', ...SUBNET_V4 },
  { name: 'SUBNET_V6', ...SUBNET_V6 },
  { name: 'IPv4 address parser', ...ipv4AddressFormat() },
  { name: 'IPv6 address parser', ...ipv6AddressFormat() },
  { name: 'IPv4 network parser', ...ipv4NetworkFormat() },
  { name: 'IPv6 network parser', ...ipv6NetworkFormat() },
  { name: 'host name parser', ...hostNameFormat() },
  { name: 'ASCII_NAMES', ...ASCII_NAMES },
  { name: 'URI parser', ...uriFormat() },
  { name: 'IRI parser', ...iriFormat() },
  { name: 'WEB', ...WEB },
  { name: 'WEB_REFERENCE', ...WEB_REFERENCE },
];

const TEXTS: readonly string[] = [
  '10.2.3.4',
  '172.16.0.1',
  '10.1.2.3',
  '192.168.1.1',
  '10.0.0',
  '0177.0.0.1',
  '',
  '2001:db8::1',
  '2001:db8:1::5',
  'fe80::1',
  '::ffff:10.0.0.1',
  '1::2::3',
  '10.2.0.0/16',
  '10.2.0.1/16',
  '10.0.0.0/8',
  '10.2.0.0/25',
  '172.16.0.0/16',
  '10.1.0.0/16',
  '10.1.2.0/24',
  '10.0.0.0/33',
  '10.0.0/8',
  '2001:db8::/32',
  '2001:db8:1::/48',
  '2001:db8:2::/48',
  'fe80::/10',
  '2001:db8::1/32',
  'example.com',
  'Example.COM',
  BUCHER,
  'xn--bcher-kva.example',
  'BÜCHER.example',
  'example.com.',
  'a..b',
  '192.0.2.1',
  '127.0.0.1',
  '::1',
  '[::1]',
  '[::1',
  'fe80::1%eth0',
  '256.0.0.1',
  '_dmarc.example',
  `1abc.${ARABIC}`,
  'https://example.com/a?b#c',
  'HTTPS://example.com/',
  'ftp://example.com/',
  'foo/bar',
  '1a:b',
  'https://example.com/#',
  'http://a:b/',
  'https://example.com/café',
  'http://h/',
  'http://h/?',
  'urn:isbn:0451450523',
  '00-1B-63-84-45-E6',
  '00:1B:63:84:45:E6',
  '00-1B:63-84:45-E6',
  'AA:BB:CC:DD:EE',
  '02-00-5E-10-00-00-00-01',
  '02:00:5e:10:00:00:00:01',
  '02-00-5E:10-00-00-00-01',
  'ada@example.com',
  'a..b@c',
];

const REFUSALS = [
  InternetAddressSyntaxError,
  InternetAddressConstraintError,
  CidrSyntaxError,
  CidrConstraintError,
  MacAddressSyntaxError,
  HostSyntaxError,
  HostNameConstraintError,
  IriSyntaxError,
  IriConstraintError,
  MailboxSyntaxError,
];

describe('the forms that do not throw', () => {
  it.each(ENTRY_POINTS)('of $name agree with parse', (point) => {
    for (const text of TEXTS) {
      let parsed: unknown;
      let accepted = true;
      try {
        parsed = point.read(text);
      } catch (error) {
        expect(
          REFUSALS.some((refusal) => error instanceof refusal),
          `${point.name} ${text}`,
        ).toBe(true);
        accepted = false;
      }
      expect(point.isValid(text), `${point.name} ${text}`).toBe(accepted);
      expect(point.tryRead(text), `${point.name} ${text}`).toEqual(parsed);
    }
  });

  // Only `parse` throws for an argument of the wrong type: the other two answer for it.
  it.each(ENTRY_POINTS)('of $name answer undefined and false for what is not a string', (point) => {
    const notStrings: readonly unknown[] = [
      undefined,
      null,
      7,
      7n,
      true,
      {},
      [],
      ['10.0.0.0'],
      Symbol('text'),
      () => 'a',
    ];
    for (const no of notStrings) {
      const argument = no as string;
      expect(point.tryRead(argument)).toBeUndefined();
      expect(point.isValid(argument)).toBe(false);
      expect(() => point.read(argument)).toThrow(TypeError);
    }
  });
});
