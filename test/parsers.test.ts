import { describe, expect, it } from 'vitest';
import {
  type CidrConstraint,
  CidrConstraintError,
  CidrSyntaxError,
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
  STANDARD_EUI_FORMAT,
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
import { EUI_64_FORMAT, refusalOf, thrownOf, uriFormat } from './support.js';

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
const ASCII_NAMES = hostNameFormat({ refuseIdn: true });
const WEB = uriFormat({ schemes: ['http', 'HTTPS'], refuseRelative: true, refuseFragment: true });

/** The reason and index `format` refuses `text` for, or `undefined` where it reads it. */
function syntaxOf(
  format: { readonly read: (text: string) => unknown },
  text: string,
): readonly [string | undefined, number | undefined] | undefined {
  const refused = refusalOf(format, text);
  return refused === undefined ? undefined : [refused.reason ?? refused.constraint, refused.index];
}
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
  it('refuseIdn refuses an internationalized name in either form, at the label', () => {
    expect(ASCII_NAMES.read('Example.COM')).toBe(STANDARD_HOST_NAME_FORMAT.read('example.com'));
    expect(syntaxOf(ASCII_NAMES, BUCHER)).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(ASCII_NAMES, 'xn--bcher-kva.example')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(ASCII_NAMES, 'a.b.XN--bcher-kva')).toEqual(['INTERNATIONALIZED_LABEL', 4]);
    expect(syntaxOf(ASCII_NAMES, 'a.Xn--bcher-kva')).toEqual(['INTERNATIONALIZED_LABEL', 2]);
    expect(syntaxOf(ASCII_NAMES, 'a.xN--b')).toEqual(['INTERNATIONALIZED_LABEL', 2]);
    expect(syntaxOf(ASCII_NAMES, 'a.\uD800b')).toEqual(['INTERNATIONALIZED_LABEL', 2]);
    expect(syntaxOf(ASCII_NAMES, '\uDC00')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(ASCII_NAMES.options).toEqual({ refuseIdn: true });
    const thrown = thrownBy(() => ASCII_NAMES.read(BUCHER));
    expect(thrown).toBeInstanceOf(HostSyntaxError);
    expect(Object.keys(thrown as object).sort()).toEqual(['detail', 'index', 'name', 'reason']);
  });

  it("refuseIdn judges a label before IDNA's rules, and after its size where that alone tells", () => {
    // IDNA's rules would refuse each of these otherwise.
    expect(syntaxOf(ASCII_NAMES, 'xn--a.example')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(STANDARD_HOST_NAME_FORMAT, 'xn--a.example')).toEqual([
      'CHARACTER_NOT_PERMITTED',
      0,
    ]);
    expect(syntaxOf(ASCII_NAMES, 'xn--.example')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(STANDARD_HOST_NAME_FORMAT, 'xn--.example')).toEqual(['NOT_AN_A_LABEL', 0]);
    expect(syntaxOf(ASCII_NAMES, 'B\u00DCCHER.example')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(STANDARD_HOST_NAME_FORMAT, 'B\u00DCCHER.example')).toEqual([
      'CHARACTER_NOT_PERMITTED',
      1,
    ]);
    expect(syntaxOf(ASCII_NAMES, 'u\u0308.a')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(ASCII_NAMES, `a.${ARABIC}1`)).toEqual(['INTERNATIONALIZED_LABEL', 2]);
    // A label of 59 characters with one beyond ASCII may be short enough; one of 60 is not.
    expect(syntaxOf(ASCII_NAMES, `${'a'.repeat(58)}\u00E9`)).toEqual([
      'INTERNATIONALIZED_LABEL',
      0,
    ]);
    expect(syntaxOf(ASCII_NAMES, '\u00E9'.repeat(60))).toEqual(['LABEL_TOO_LONG', 0]);
    expect(syntaxOf(ASCII_NAMES, `x.xn--${'a'.repeat(60)}`)).toEqual(['LABEL_TOO_LONG', 2]);
    // `--` in the third and fourth places is no A-label unless it begins `xn--`.
    expect(syntaxOf(ASCII_NAMES, 'ab--c.example')).toEqual(['RESERVED_HYPHENS', 2]);
    expect(syntaxOf(ASCII_NAMES, 'XY--c.example')).toEqual(['RESERVED_HYPHENS', 2]);
    expect(syntaxOf(ASCII_NAMES, 'xn-a.example')).toBeUndefined();
  });

  it('refuseIdn comes after the whole text and the labels before, and before the labels after', () => {
    expect(syntaxOf(ASCII_NAMES, 'b\u00FCcher.example.')).toEqual(['TRAILING_DOT', 14]);
    expect(syntaxOf(ASCII_NAMES, 'b\u00FCcher%41')).toEqual(['PERCENT_ENCODED', 6]);
    expect(syntaxOf(ASCII_NAMES, '')).toEqual(['EMPTY', 0]);
    expect(syntaxOf(ASCII_NAMES, 'b\u00FCcher..a')).toEqual(['INTERNATIONALIZED_LABEL', 0]);
    expect(syntaxOf(ASCII_NAMES, 'a..b\u00FCcher')).toEqual(['EMPTY_LABEL', 2]);
    expect(syntaxOf(ASCII_NAMES, '-a.b\u00FCcher')).toEqual(['LABEL_HYPHEN', 0]);
    expect(syntaxOf(ASCII_NAMES, 'a.b\u00FCcher.-a')).toEqual(['INTERNATIONALIZED_LABEL', 2]);
    expect(syntaxOf(ASCII_NAMES, 'a.9')).toEqual(['LAST_LABEL_DIGIT', 2]);
    // An empty label is judged in its place, with the option and without it.
    expect(syntaxOf(ASCII_NAMES, 'a_b..c')).toEqual(['LABEL_CHARACTER', 1]);
    expect(syntaxOf(STANDARD_HOST_NAME_FORMAT, 'a_b..c')).toEqual(['LABEL_CHARACTER', 1]);
  });

  it('refuseIdn refuses a write of a name with an internationalized label, as its U-label', () => {
    for (const spelled of [BUCHER, 'xn--bcher-kva.example', 'XN--BCHER-KVA.example']) {
      const name = STANDARD_HOST_NAME_FORMAT.read(`a.${spelled}`);
      expect(ASCII_NAMES.isWritable(name)).toBe(false);
      expect(thrownOf(() => ASCII_NAMES.write(name))).toMatchObject({
        reason: 'INTERNATIONALIZED_LABEL',
        index: 2,
      });
      expect(thrownOf(() => ASCII_NAMES.writeString(`a.${spelled}`))).toMatchObject({
        reason: 'INTERNATIONALIZED_LABEL',
        index: 2,
      });
    }
    expect(ASCII_NAMES.isWritable(STANDARD_HOST_NAME_FORMAT.read('example.com'))).toBe(true);
    expect(ASCII_NAMES.write(STANDARD_HOST_NAME_FORMAT.read('Example.com'))).toBe('example.com');
    expect(ASCII_NAMES.isWritable(null as unknown as never)).toBe(false);
    expect(() => ASCII_NAMES.write(null as unknown as never)).toThrow(TypeError);
  });

  it('with no option set reads every host name', () => {
    expect(hostNameFormat().options).toEqual({ refuseIdn: false });
    expect(hostNameFormat().read('xn--bcher-kva.example')).toBe(BUCHER);
    expect(hostNameFormat({ refuseIdn: false }).isValid(BUCHER)).toBe(true);
    expect(() => hostNameFormat({ refuseIdn: 'no' as unknown as boolean })).toThrow(TypeError);
    expect(Object.isFrozen(ASCII_NAMES)).toBe(true);
    expect(Object.isFrozen(ASCII_NAMES.options)).toBe(true);
  });
});

describe('a reference parser', () => {
  it('reads under refuseRelative and refuseFragment, then judges the scheme', () => {
    expect(syntaxOf(WEB, 'foo/bar#x')).toEqual(['MISSING_SCHEME', 0]);
    expect(syntaxOf(WEB, 'ftp://example.com/#x')).toEqual(['FRAGMENT', 18]);
    expect(constraintOf(() => WEB.read('ftp://example.com/'))).toBe('SCHEMES');
    expect(syntaxOf(WEB, 'https://example.com/#x')).toEqual(['FRAGMENT', 20]);
    expect(syntaxOf(WEB, 'https://example.com/#')).toEqual(['FRAGMENT', 20]);
    expect(WEB.read('https://example.com/a?b')).toBe(
      STANDARD_URI_FORMAT.read('https://example.com/a?b'),
    );
  });

  it('refuseRelative refuses no scheme at 0, once the delimiters are found, before any component', () => {
    const absolute = iriFormat({ refuseRelative: true });
    for (const text of ['a', '//example.com/', '#f', '', 'ht tp://x', '?q', '//[::1/', 'a:b/c:d']) {
      expect(syntaxOf(absolute, text), text).toEqual(
        text === 'a:b/c:d' ? undefined : ['MISSING_SCHEME', 0],
      );
    }
    expect(syntaxOf(STANDARD_IRI_FORMAT, 'ht tp://x')).toEqual(['COLON_IN_FIRST_SEGMENT', 5]);
    // A scheme's place that is none: a digit first, or a `:` after the hierarchical part.
    expect(syntaxOf(absolute, '1a:b')).toEqual(['MISSING_SCHEME', 0]);
    expect(syntaxOf(absolute, 'a?b:c')).toEqual(['MISSING_SCHEME', 0]);
    expect(syntaxOf(absolute, 's:a b')).toEqual(['CHARACTER', 3]);
    // Under the URI grammar a character beyond ASCII is judged before it, wherever it stands.
    expect(syntaxOf(uriFormat({ refuseRelative: true }), 'a/\u00E9')).toEqual(['NON_ASCII', 2]);
    expect(syntaxOf(absolute, 'a/\u00E9')).toEqual(['MISSING_SCHEME', 0]);
    expect(syntaxOf(iriFormat({ refuseRelative: false }), 'a')).toBeUndefined();
  });

  it('refuseFragment refuses at the first #, after every fault before it and before every after', () => {
    for (const grammar of ['URI', 'IRI'] as const) {
      const whole = iriFormat({ grammar, refuseFragment: true });
      expect(syntaxOf(whole, 's:#'), grammar).toEqual(['FRAGMENT', 2]);
      expect(syntaxOf(whole, '#'), grammar).toEqual(['FRAGMENT', 0]);
      expect(syntaxOf(whole, 's:a#b#c'), grammar).toEqual(['FRAGMENT', 3]);
      expect(syntaxOf(whole, 's:?q#'), grammar).toEqual(['FRAGMENT', 4]);
      expect(syntaxOf(whole, 's:a#b c'), grammar).toEqual(['FRAGMENT', 3]);
      expect(syntaxOf(whole, 's:a#%4'), grammar).toEqual(['FRAGMENT', 3]);
      expect(syntaxOf(whole, 's:a b#c'), grammar).toEqual(['CHARACTER', 3]);
      expect(syntaxOf(whole, 's:?a b#c'), grammar).toEqual(['CHARACTER', 4]);
      expect(syntaxOf(whole, '//[::1#'), grammar).toEqual(['UNCLOSED_IP_LITERAL', 2]);
      expect(syntaxOf(whole, 's:a?b'), grammar).toBeUndefined();
    }
    // The URI grammar refuses a character beyond ASCII first, wherever it is; the IRI's reads it.
    expect(syntaxOf(uriFormat({ refuseFragment: true }), 's:#\u00E9')).toEqual(['NON_ASCII', 3]);
    expect(syntaxOf(iriFormat({ refuseFragment: true }), 's:#\u00E9')).toEqual(['FRAGMENT', 2]);
    expect(syntaxOf(iriFormat({ refuseFragment: true }), 's:#\uFDD0')).toEqual(['FRAGMENT', 2]);
    expect(syntaxOf(iriFormat({ refuseFragment: false }), 's:#')).toBeUndefined();
  });

  it('refuses for the two before any constraint but a length', () => {
    const both = iriFormat({ refuseRelative: true, refuseFragment: true });
    expect(syntaxOf(both, '#f')).toEqual(['MISSING_SCHEME', 0]);
    const listed = iriFormat({ schemes: ['https'], refuseFragment: true });
    expect(syntaxOf(listed, '#f')).toEqual(['FRAGMENT', 0]);
    expect(syntaxOf(listed, 'http:a#')).toEqual(['FRAGMENT', 6]);
    expect(syntaxOf(listed, 'http:a')).toEqual(['SCHEMES', undefined]);
    expect(syntaxOf(iriFormat({ maxLength: 2, refuseRelative: true }), 'abc')).toEqual([
      'MAX_LENGTH',
      undefined,
    ]);
  });

  it('writes a reference as its text is read under the two', () => {
    const both = iriFormat({ refuseRelative: true, refuseFragment: true });
    expect(thrownOf(() => both.write(STANDARD_IRI_FORMAT.read('a#b')))).toMatchObject({
      reason: 'MISSING_SCHEME',
      index: 0,
    });
    expect(thrownOf(() => both.write(STANDARD_IRI_FORMAT.read('s:a#b')))).toMatchObject({
      reason: 'FRAGMENT',
      index: 3,
    });
    expect(thrownOf(() => both.writeString('s:#'))).toMatchObject({ reason: 'FRAGMENT', index: 2 });
    expect(both.isWritable(STANDARD_IRI_FORMAT.read('s:a#b'))).toBe(false);
    expect(both.isWritable(STANDARD_IRI_FORMAT.read('s:a'))).toBe(true);
    expect(both.isWritableString('a')).toBe(false);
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
    expect(WEB.isWritable(STANDARD_URI_FORMAT.read('ftp:foo'))).toBe(false);
    expect(thrownOf(() => WEB.write(STANDARD_URI_FORMAT.read('ftp:foo')))).toMatchObject({
      constraint: 'SCHEMES',
    });
    const syntax = thrownBy(() => WEB.read('foo'));
    expect(syntax).toBeInstanceOf(IriSyntaxError);
    expect(Object.keys(syntax as object).sort()).toEqual(['detail', 'index', 'name', 'reason']);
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
        refuseRelative: false,
        refuseFragment: false,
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
      expect(violations({ schemes: [], refuseRelative: false })).toEqual([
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
    expect(() => iriFormat({ refuseRelative: 0 as unknown as boolean })).toThrow(TypeError);
    expect(() => iriFormat({ refuseFragment: 'yes' as unknown as boolean })).toThrow(TypeError);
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
    read: STANDARD_EUI_FORMAT.read,
    tryRead: STANDARD_EUI_FORMAT.tryRead,
    isValid: STANDARD_EUI_FORMAT.isValid,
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
