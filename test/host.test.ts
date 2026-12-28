import { describe, expect, it } from 'vitest';
import {
  HostSyntaxError,
  type HostSyntaxReason,
  type IdnaRule,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  hostKind,
  hostNameAscii,
  isIdnHostName,
} from '../src/index.js';

const BUCHER = 'bücher.example';
/** Arabic for "example". */
const ARABIC = 'مثال';
const ZWJ = '\u200D';

function refusal(parse: () => unknown): HostSyntaxError {
  try {
    parse();
  } catch (error) {
    if (error instanceof HostSyntaxError) return error;
    throw error;
  }
  throw new Error('accepted');
}

function refused(text: string): string {
  return refusal(() => STANDARD_HOST_NAME_FORMAT.read(text)).detail;
}

describe('a host name (RFC 1123 and IDNA2008)', () => {
  it('an LDH name is itself, in lower case', () => {
    const name = STANDARD_HOST_NAME_FORMAT.read('Api.Example.COM');
    expect(name).toBe('api.example.com');
    expect(hostNameAscii(name)).toBe('api.example.com');
    expect(isIdnHostName(name)).toBe(false);
    expect(STANDARD_HOST_NAME_FORMAT.read('api.example.com')).toBe(name);
  });

  it('a U-label and its A-label are one name', () => {
    const unicode = STANDARD_HOST_NAME_FORMAT.read(BUCHER);
    const ascii = STANDARD_HOST_NAME_FORMAT.read('xn--bcher-kva.example');
    expect(ascii).toBe(unicode);
    expect(ascii).toBe(BUCHER);
    expect(hostNameAscii(unicode)).toBe('xn--bcher-kva.example');
    expect(isIdnHostName(unicode)).toBe(true);
    expect(isIdnHostName(ascii)).toBe(true);
  });

  it('an A-label folds ASCII case', () => {
    expect(STANDARD_HOST_NAME_FORMAT.read('XN--BCHER-KVA.Example')).toBe(BUCHER);
  });

  it('reads a Thai name, which is its own A-label form read back', () => {
    const thai = STANDARD_HOST_NAME_FORMAT.read('ตัวอย่าง.ไทย');
    expect(hostNameAscii(thai).startsWith('xn--')).toBe(true);
    expect(STANDARD_HOST_NAME_FORMAT.read(hostNameAscii(thai))).toBe(thai);
  });

  it('an Arabic name meets the Bidi rule', () => {
    expect(isIdnHostName(STANDARD_HOST_NAME_FORMAT.read(`${ARABIC}.example`))).toBe(true);
    expect(refused(`1abc.${ARABIC}`)).toBe(
      'holds right-to-left text, and its label at index 0 breaks the Bidi rule: its first ' +
        'character is neither left-to-right nor right-to-left, which a label of a name holding ' +
        'right-to-left text must begin with (RFC 5893 §2 rule 1)',
    );
  });

  it('uppercase beyond ASCII is refused, the character named by its index alone', () => {
    expect(refused('B\u00DCCHER.example')).toBe(
      'has a label at index 0 that holds at index 1 of the U-label an uppercase character, and ' +
        'a host name has no uppercase beyond ASCII',
    );
  });

  it('a fullwidth spelling is refused', () => {
    expect(refused('\uFF45xample.com')).toBe(
      'has a label at index 0 that holds at index 0 of the U-label a character that IDNA2008 ' +
        'does not permit in a host name (RFC 5892)',
    );
  });

  it('a decomposed U-label is refused', () => {
    expect(refused('bu\u0308cher.example')).toBe(
      'has a label at index 0 that is not in Normalization Form C',
    );
  });

  it('refuses at each boundary an operator meets', () => {
    expect(refused('example.com.')).toBe(
      'ends with a dot, and a host name carries no trailing dot',
    );
    expect(refused('b%C3%BCcher.example')).toBe(
      'is percent-encoded, which is URI syntax rather than a host name -- write the characters ' +
        'themselves',
    );
    expect(refused('192.0.2.1')).toBe(
      "ends in a label beginning with a digit, and a host name's last label begins with a " +
        'letter -- a dotted-quad is an IPv4 address, not a host name',
    );
    expect(refused('_dmarc.example.com')).toBe(
      'has a label at index 0 that holds a character other than a letter, a digit or a hyphen',
    );
    expect(refused('example-.com')).toBe(
      'has a label at index 0 that begins or ends with a hyphen',
    );
    expect(refused('ab--cd.example')).toBe(
      'has a label at index 0 that has hyphens in its third and fourth places, which are ' +
        'reserved for A-labels (RFC 5890 §2.3.1)',
    );
    expect(refused('a..b')).toBe('has an empty label -- two dots together, or a leading dot');
    expect(refused('')).toBe('is empty, and a host name has at least one label');
  });

  it('counts lengths in the A-label form', () => {
    expect(refused(`${'a'.repeat(64)}.example`)).toBe(
      'has a label at index 0 that is 64 octets as an A-label, and a label is at most 63 octets',
    );
    expect(STANDARD_HOST_NAME_FORMAT.isValid(`${'a'.repeat(63)}.example`)).toBe(true);
    const long = `${`${'a'.repeat(63)}.`.repeat(3)}${'a'.repeat(61)}`;
    expect(hostNameAscii(STANDARD_HOST_NAME_FORMAT.read(long))).toHaveLength(253);
    expect(refused(`${long}a`)).toBe('is 254 octets as A-labels, and a host name is at most 253');
  });

  it('refuses a fake A-label', () => {
    expect(refused('xn--abc.example')).toBe(
      'has an A-label at index 0 whose U-label holds at index 0 of the U-label a character that ' +
        'IDNA2008 does not permit in a host name (RFC 5892)',
    );
    expect(refused('xn--example-.example')).toBe(
      "has a label at index 0 that begins 'xn--' and is not an A-label: its rest does not " +
        'decode to an internationalized label',
    );
  });

  it('contextual characters follow their rules', () => {
    expect(STANDARD_HOST_NAME_FORMAT.isValid(`क्${ZWJ}ष.example`)).toBe(true);
    expect(refused(`a${ZWJ}b.example`)).toBe(
      'has a label at index 0 that holds at index 1 of the U-label a character where RFC ' +
        "5892's contextual rule for it does not hold",
    );
  });

  it('a digit may lead any label but the last', () => {
    expect(STANDARD_HOST_NAME_FORMAT.read('3com.example')).toBe('3com.example');
    expect(STANDARD_HOST_NAME_FORMAT.read('localhost')).toBe('localhost');
    expect(STANDARD_HOST_NAME_FORMAT.read('a.example')).not.toBe(
      STANDARD_HOST_NAME_FORMAT.read('b.example'),
    );
  });

  it('the forms that do not throw agree with parse', () => {
    expect(STANDARD_HOST_NAME_FORMAT.tryRead('Example.COM')).toBe('example.com');
    expect(STANDARD_HOST_NAME_FORMAT.tryRead('example.com.')).toBeUndefined();
    expect(STANDARD_HOST_NAME_FORMAT.isValid('example.com.')).toBe(false);
    expect(() => STANDARD_HOST_NAME_FORMAT.read(null as unknown as string)).toThrow(TypeError);
    expect(STANDARD_HOST_NAME_FORMAT.tryRead(null as unknown as string)).toBeUndefined();
    expect(STANDARD_HOST_NAME_FORMAT.isValid(undefined as unknown as string)).toBe(false);
  });
});

describe('a host', () => {
  it('is one of three members', () => {
    expect(hostKind(STANDARD_HOST_FORMAT.read('localhost'))).toBe('HOST_NAME');
    expect(STANDARD_HOST_FORMAT.read('127.0.0.1')).toBe('127.0.0.1');
    expect(hostKind(STANDARD_HOST_FORMAT.read('127.0.0.1'))).toBe('IPV4');
    expect(STANDARD_HOST_FORMAT.read('::1')).toBe('::1');
    expect(hostKind(STANDARD_HOST_FORMAT.read('::1'))).toBe('IPV6');
  });

  it('an IPv6 address compares by its octets', () => {
    expect(STANDARD_HOST_FORMAT.read('0:0:0:0:0:0:0:1')).toBe(STANDARD_HOST_FORMAT.read('::1'));
    expect(STANDARD_HOST_FORMAT.read('0:0:0:0:0:0:0:1')).toBe('::1');
  });

  it('brackets are a second spelling, written back bare', () => {
    expect(STANDARD_HOST_FORMAT.read('[::1]')).toBe(STANDARD_HOST_FORMAT.read('::1'));
    expect(STANDARD_HOST_FORMAT.read('[::1]')).toBe('::1');
  });

  it('the families never meet', () => {
    expect(STANDARD_HOST_FORMAT.read('::ffff:127.0.0.1')).not.toBe(
      STANDARD_HOST_FORMAT.read('127.0.0.1'),
    );
    expect(STANDARD_HOST_FORMAT.read('127.0.0.1')).not.toBe(STANDARD_HOST_FORMAT.read('localhost'));
  });

  it('a name compares by name', () => {
    expect(STANDARD_HOST_FORMAT.read(BUCHER)).toBe(
      STANDARD_HOST_FORMAT.read('xn--bcher-kva.example'),
    );
  });

  it('says why a text is none of the three', () => {
    const detail = (text: string): string => refusal(() => STANDARD_HOST_FORMAT.read(text)).detail;
    const zone = 'carries a zone identifier, which is local to one machine and not part of a host';
    const ipv6 = "is not an IPv6 address, and a host holding ':' or '[' must be one";
    expect(detail('fe80::1%eth0')).toBe(zone);
    expect(detail('[fe80::1%25eth0]')).toBe(zone);
    expect(detail('[::1')).toBe(ipv6);
    expect(detail('1::2::3')).toBe(ipv6);
    expect(detail('256.0.0.1')).toBe(
      "is not an IPv4 address, and a host name's last label begins with a letter",
    );
    expect(detail('_bad.example')).toBe(
      'has a label at index 0 that holds a character other than a letter, a digit or a hyphen',
    );
  });

  it('the forms that do not throw agree with parse', () => {
    expect(STANDARD_HOST_FORMAT.tryRead('[::1]')).toBe('::1');
    expect(STANDARD_HOST_FORMAT.tryRead('[::1')).toBeUndefined();
    expect(STANDARD_HOST_FORMAT.isValid('256.0.0.1')).toBe(false);
    expect(STANDARD_HOST_FORMAT.isValid('Example.COM')).toBe(true);
    expect(() => STANDARD_HOST_FORMAT.read(7 as unknown as string)).toThrow(TypeError);
    expect(STANDARD_HOST_FORMAT.tryRead(7 as unknown as string)).toBeUndefined();
    expect(STANDARD_HOST_FORMAT.isValid(null as unknown as string)).toBe(false);
  });
});

describe('a host refusal', () => {
  type Refusal = readonly [
    form: 'name' | 'host',
    text: string,
    reason: HostSyntaxReason,
    index: number | undefined,
    rule?: IdnaRule,
  ];

  const refusals: readonly Refusal[] = [
    ['name', '', 'EMPTY', 0],
    ['name', 'a%41.b', 'PERCENT_ENCODED', 1],
    ['name', 'example.com.', 'TRAILING_DOT', 11],
    ['name', 'a..b', 'EMPTY_LABEL', 2],
    ['name', '.a', 'EMPTY_LABEL', 0],
    ['name', 'a.xn--example-.b', 'NOT_AN_A_LABEL', 2],
    ['name', 'ok.a_b', 'LABEL_CHARACTER', 4],
    ['name', 'ok.a b', 'LABEL_CHARACTER', 4],
    ['name', 'x.-a', 'LABEL_HYPHEN', 2],
    ['name', 'x.a-', 'LABEL_HYPHEN', 3],
    ['name', 'x.é-', 'LABEL_HYPHEN', 3],
    ['name', 'x.xn----9fa', 'LABEL_HYPHEN', 2],
    ['name', 'x.ab--cd', 'RESERVED_HYPHENS', 4],
    ['name', 'x.ab--é', 'RESERVED_HYPHENS', 4],
    ['name', 'x.bücher', 'NOT_NFC', 2],
    ['name', 'x.̈a', 'LEADING_COMBINING_MARK', 2],
    ['name', 'x.abÜ', 'CHARACTER_NOT_PERMITTED', 4, 'DISALLOWED_CHARACTER'],
    ['name', 'x.xn--wca', 'CHARACTER_NOT_PERMITTED', 2, 'DISALLOWED_CHARACTER'],
    ['name', `a${ZWJ}b.example`, 'CHARACTER_NOT_PERMITTED', 1, 'CHARACTER_OUT_OF_CONTEXT'],
    ['name', 'a͸.example', 'CHARACTER_NOT_PERMITTED', 1, 'UNASSIGNED_CHARACTER'],
    ['name', `x.${'a'.repeat(64)}`, 'LABEL_TOO_LONG', 2],
    ['name', 'a.1b', 'LAST_LABEL_DIGIT', 2],
    ['name', '192.0.2.1', 'LAST_LABEL_DIGIT', 8],
    ['name', `x.1abc.${ARABIC}`, 'BIDI_RULE', 2, 'BIDI_RULE_1'],
    ['name', `${`${'a'.repeat(63)}.`.repeat(3)}${'a'.repeat(62)}`, 'NAME_TOO_LONG', undefined],
    ['host', 'fe80::1%eth0', 'ZONE_IDENTIFIER', 7],
    ['host', '[fe80::1%25eth0]', 'ZONE_IDENTIFIER', 8],
    ['host', '1::2::3', 'NOT_IPV6', 5],
    ['host', '[1::2::3]', 'NOT_IPV6', 6],
    ['host', '[::1', 'NOT_IPV6', 4],
    ['host', '[::1]x', 'NOT_IPV6', 5],
    ['host', '::1]', 'NOT_IPV6', 3],
    ['host', '256.0.0.1', 'NOT_IPV4', 2],
    ['host', '1.2.3', 'NOT_IPV4', 5],
    ['host', '_bad.example', 'LABEL_CHARACTER', 0],
  ];

  const cases = refusals.map(([form, text, reason, index, rule]) => ({
    form,
    text,
    reason,
    index,
    rule,
  }));

  it.each(cases)('as a $form, $text is refused as $reason at $index', (refused) => {
    const { form, text, reason, index, rule } = refused;
    const thrown = refusal(() =>
      form === 'host' ? STANDARD_HOST_FORMAT.read(text) : STANDARD_HOST_NAME_FORMAT.read(text),
    );
    expect([thrown.reason, thrown.index, thrown.idnaViolation?.rule]).toEqual([
      reason,
      index,
      rule,
    ]);
    // A refusal that names no place has no index, and never one of -1.
    expect('index' in thrown).toBe(index !== undefined);
    expect('idnaViolation' in thrown).toBe(rule !== undefined);
    expect(thrown).toBeInstanceOf(SyntaxError);
    expect(
      form === 'host'
        ? STANDARD_HOST_FORMAT.isValid(text)
        : STANDARD_HOST_NAME_FORMAT.isValid(text),
    ).toBe(false);
    expect(
      form === 'host'
        ? STANDARD_HOST_FORMAT.tryRead(text)
        : STANDARD_HOST_NAME_FORMAT.tryRead(text),
    ).toBeUndefined();
  });

  it('every reason is reached', () => {
    const all: readonly HostSyntaxReason[] = [
      'EMPTY',
      'PERCENT_ENCODED',
      'TRAILING_DOT',
      'EMPTY_LABEL',
      'NOT_AN_A_LABEL',
      'LABEL_CHARACTER',
      'LABEL_HYPHEN',
      'RESERVED_HYPHENS',
      'NOT_NFC',
      'LEADING_COMBINING_MARK',
      'CHARACTER_NOT_PERMITTED',
      'LABEL_TOO_LONG',
      'LAST_LABEL_DIGIT',
      'BIDI_RULE',
      'NAME_TOO_LONG',
      'ZONE_IDENTIFIER',
      'NOT_IPV6',
      'NOT_IPV4',
    ];
    expect([...new Set(refusals.map((entry) => entry[2]))].sort()).toEqual([...all].sort());
  });

  it('a host refuses as a host name does', () => {
    for (const [form, text, reason] of refusals) {
      if (form === 'name' && !text.includes(':') && !/^[0-9.]+$/u.test(text)) {
        expect(refusal(() => STANDARD_HOST_FORMAT.read(text)).reason, text).toBe(reason);
      }
    }
  });

  it('the IDNA violation indexes the U-label', () => {
    const violation = refusal(() => STANDARD_HOST_NAME_FORMAT.read('x.xn--wca')).idnaViolation;
    expect(violation).toEqual({
      rule: 'DISALLOWED_CHARACTER',
      index: 0,
      message: 'the character at index 0 is DISALLOWED, never permitted in a U-label (RFC 5892)',
    });
  });

  it('the IDNA violation is frozen wherever the error is made', () => {
    // The host's own error, or the one a host and port's and a mailbox's error holds as its cause.
    const held = (make: () => unknown): HostSyntaxError => {
      try {
        make();
      } catch (error) {
        const cause: unknown = error instanceof Error ? error.cause : undefined;
        if (error instanceof HostSyntaxError) return error;
        if (cause instanceof HostSyntaxError) return cause;
        throw error;
      }
      throw new Error('nothing was thrown');
    };
    const bidi = `${ARABIC}.a${ARABIC}`;
    const ways: readonly (readonly [string, () => unknown])[] = [
      ['a host name read', () => STANDARD_HOST_NAME_FORMAT.read('x.xn--wca')],
      ['a host name read of a range', () => STANDARD_HOST_NAME_FORMAT.read('(x.xn--wca)', 1, 10)],
      ['a host name write', () => STANDARD_HOST_NAME_FORMAT.writeString('x.xn--wca')],
      ['a host name read for the Bidi rule', () => STANDARD_HOST_NAME_FORMAT.read(bidi)],
      ['a host read', () => STANDARD_HOST_FORMAT.read('x.xn--wca')],
      ['a host write', () => STANDARD_HOST_FORMAT.writeString('x.xn--wca')],
      ['a host and port read', () => STANDARD_HOST_PORT_FORMAT.read('x.xn--wca:80')],
      ['a mailbox domain read', () => STANDARD_MAILBOX_FORMAT.read('a@x.xn--wca')],
    ];
    for (const [way, make] of ways) {
      const violation = held(make).idnaViolation;
      expect(violation, way).toBeDefined();
      expect(Object.isFrozen(violation), way).toBe(true);
    }
    // A caller's own error freezes a copy, and leaves the object it is given as it was.
    const given = { rule: 'DISALLOWED_CHARACTER' as const, index: 0, message: "a caller's words" };
    const made = new HostSyntaxError('a host name', 'CHARACTER_NOT_PERMITTED', 0, 'words', given);
    expect(made.idnaViolation).toEqual(given);
    expect(Object.isFrozen(made.idnaViolation)).toBe(true);
    expect(Object.isFrozen(given)).toBe(false);
  });

  it('an index counts UTF-16 units', () => {
    // The label after a supplementary character begins at unit 3, code point 2.
    const thrown = refusal(() => STANDARD_HOST_NAME_FORMAT.read('\u{1F600}.a_b'));
    expect([thrown.reason, thrown.index]).toEqual(['CHARACTER_NOT_PERMITTED', 0]);
    const later = refusal(() => STANDARD_HOST_NAME_FORMAT.read('\u{20000}.a_b'));
    expect([later.reason, later.index]).toEqual(['LABEL_CHARACTER', 4]);
  });
});
