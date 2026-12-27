import { describe, expect, it } from 'vitest';
import {
  MacAddressSyntaxError,
  type MacAddressSyntaxReason,
  STANDARD_MAC_ADDRESS_FORMAT,
} from '../src/index.js';
import { EUI_64_FORMAT } from './support.js';

type Refusal = readonly [string, MacAddressSyntaxReason, number];

function refusal(parse: () => unknown): MacAddressSyntaxError {
  try {
    parse();
  } catch (error) {
    if (error instanceof MacAddressSyntaxError) return error;
    throw error;
  }
  throw new Error('accepted');
}

/** Two fullwidth zeros, which are digits of no grammar here. */
const FULLWIDTH = '００';

describe('an EUI-48 address (RFC 9542)', () => {
  it('is six octets with one separator', () => {
    expect(Array.from(STANDARD_MAC_ADDRESS_FORMAT.read('aa-bb-cc-dd-ee-ff'))).toEqual([
      0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff,
    ]);
    expect(STANDARD_MAC_ADDRESS_FORMAT.isValid('AA:BB:CC:DD:EE:FF')).toBe(true);
    expect(Array.from(STANDARD_MAC_ADDRESS_FORMAT.read('ff-ff-ff-ff-ff-ff'))).toEqual([
      255, 255, 255, 255, 255, 255,
    ]);
  });

  it.each(['00-1B-63-84-45-E6', '00:1b:63:84:45:e6', '00:1B:63:84:45:e6'])(
    '%s reads the same octets by every form',
    (text) => {
      const expected = [0x00, 0x1b, 0x63, 0x84, 0x45, 0xe6];
      expect(Array.from(STANDARD_MAC_ADDRESS_FORMAT.read(text))).toEqual(expected);
      expect(Array.from(STANDARD_MAC_ADDRESS_FORMAT.tryRead(text) ?? [])).toEqual(expected);
      expect(STANDARD_MAC_ADDRESS_FORMAT.isValid(text)).toBe(true);
    },
  );

  const refused: readonly Refusal[] = [
    ['nope', 'DIGIT', 0],
    ['AA:BB:CC:DD:EE:FG', 'DIGIT', 16],
    [`${FULLWIDTH}:00:00:00:00:00`, 'DIGIT', 0],
    ['AA:B:CC:DD:EE:FF', 'DIGIT', 4],
    ['AA-BB:CC-DD:EE-FF', 'SEPARATOR', 5],
    ['AABBCCDDEEFF', 'SEPARATOR', 2],
    ['AA.BB.CC.DD.EE.FF', 'SEPARATOR', 2],
    ['', 'LENGTH', 0],
    ['AA:BB:CC:DD:EE', 'LENGTH', 14],
    ['AA:BB:CC:DD:EE:F', 'LENGTH', 16],
    ['AA:BB:CC:DD:EE:FF:', 'LENGTH', 17],
    ['AA:BB:CC:DD:EE:FFé', 'LENGTH', 17],
    // A text of the other width.
    ['02-00-5E-10-00-00-00-01', 'LENGTH', 17],
    ['02:00:5e:10:00:00:00:01', 'LENGTH', 17],
  ];

  it.each(refused)('%j is refused as %s at %i', (text, reason, index) => {
    const thrown = refusal(() => STANDARD_MAC_ADDRESS_FORMAT.read(text));
    expect([thrown.reason, thrown.index]).toEqual([reason, index]);
    expect(thrown).toBeInstanceOf(SyntaxError);
    expect(STANDARD_MAC_ADDRESS_FORMAT.isValid(text)).toBe(false);
    expect(STANDARD_MAC_ADDRESS_FORMAT.tryRead(text)).toBeUndefined();
  });
});

describe('an EUI-64 address (RFC 9542)', () => {
  it('is eight octets with one separator', () => {
    expect(Array.from(EUI_64_FORMAT.read('02-00-5E-FF-FE-00-53-01'))).toEqual([
      0x02, 0x00, 0x5e, 0xff, 0xfe, 0x00, 0x53, 0x01,
    ]);
    expect(EUI_64_FORMAT.isValid('02:00:5e:ff:fe:00:53:01')).toBe(true);
    expect(Array.from(EUI_64_FORMAT.read('ff-ff-ff-ff-ff-ff-ff-ff'))).toEqual(
      new Array(8).fill(255),
    );
  });

  it.each(['02-00-5E-10-00-00-00-AB', '02:00:5e:10:00:00:00:ab', '02:00:5E:10:00:00:00:aB'])(
    '%s reads the same octets by every form',
    (text) => {
      const expected = [0x02, 0x00, 0x5e, 0x10, 0x00, 0x00, 0x00, 0xab];
      expect(Array.from(EUI_64_FORMAT.read(text))).toEqual(expected);
      expect(Array.from(EUI_64_FORMAT.tryRead(text) ?? [])).toEqual(expected);
      expect(EUI_64_FORMAT.isValid(text)).toBe(true);
    },
  );

  const refused: readonly Refusal[] = [
    ['nope', 'DIGIT', 0],
    ['AA:BB:CC:DD:EE:FF:00:1G', 'DIGIT', 22],
    [`${FULLWIDTH}:00:00:00:00:00:00:00`, 'DIGIT', 0],
    ['AA:BB:CC:DD:EE:FF:0:11', 'DIGIT', 19],
    ['AA-BB-CC-DD-EE-FF-00:11', 'SEPARATOR', 20],
    ['AA:BB-CC:DD:EE:FF:00:11', 'SEPARATOR', 5],
    ['AABBCCDDEEFF0011', 'SEPARATOR', 2],
    ['AA.BB.CC.DD.EE.FF.00.11', 'SEPARATOR', 2],
    ['', 'LENGTH', 0],
    ['AA:BB:CC:DD:EE:FF:00', 'LENGTH', 20],
    ['AA:BB:CC:DD:EE:FF:00:1', 'LENGTH', 22],
    ['AA:BB:CC:DD:EE:FF:00:11:', 'LENGTH', 23],
    ['AA:BB:CC:DD:EE:FF:00:11é', 'LENGTH', 23],
    // A text of the other width.
    ['00-1B-63-84-45-E6', 'LENGTH', 17],
    ['00:1b:63:84:45:e6', 'LENGTH', 17],
  ];

  it.each(refused)('%j is refused as %s at %i', (text, reason, index) => {
    const thrown = refusal(() => EUI_64_FORMAT.read(text));
    expect([thrown.reason, thrown.index]).toEqual([reason, index]);
    expect(EUI_64_FORMAT.isValid(text)).toBe(false);
    expect(EUI_64_FORMAT.tryRead(text)).toBeUndefined();
  });

  it.each([
    '02-00-5E-FF:FE-00-53-01',
    '02-00-5E-FF-FE-00-53',
    '02005EFFFE005301',
    '0200.5EFF.FE00.5301',
    '02-00-5E-FF-FE-00-53-01-00',
    '02-00-5E-00-53-01',
  ])('%s is no EUI-64 address', (text) => {
    expect(EUI_64_FORMAT.isValid(text)).toBe(false);
  });
});

describe('an EUI refusal', () => {
  it('names the width in its message', () => {
    expect(refusal(() => EUI_64_FORMAT.read('00-1B-63-84-45-E6')).message).toBe(
      'not an EUI-64 address: expected 23 characters at index 17',
    );
    expect(refusal(() => STANDARD_MAC_ADDRESS_FORMAT.read('02-00-5E-10-00-00-00-01')).message).toBe(
      'not an EUI-48 address: expected 17 characters at index 17',
    );
  });

  it('is a TypeError for what is not a string, where a form throws', () => {
    expect(() => STANDARD_MAC_ADDRESS_FORMAT.read(null as unknown as string)).toThrow(TypeError);
    expect(() => EUI_64_FORMAT.read(undefined as unknown as string)).toThrow(TypeError);
    expect(STANDARD_MAC_ADDRESS_FORMAT.isValid(null as unknown as string)).toBe(false);
    expect(EUI_64_FORMAT.tryRead(null as unknown as string)).toBeUndefined();
    expect(EUI_64_FORMAT.isValid(7 as unknown as string)).toBe(false);
  });

  it('gives octets the caller may change', () => {
    const octets = STANDARD_MAC_ADDRESS_FORMAT.read('00-1B-63-84-45-E6');
    octets.fill(0);
    expect(Array.from(STANDARD_MAC_ADDRESS_FORMAT.read('00-1B-63-84-45-E6'))).toEqual([
      0, 0x1b, 0x63, 0x84, 0x45, 0xe6,
    ]);
  });
});

describe('an EUI written', () => {
  it("is RFC 9542's notation: upper case, a hyphen between octets", () => {
    expect(
      STANDARD_MAC_ADDRESS_FORMAT.write(Uint8Array.of(0x00, 0x00, 0x5e, 0x00, 0x53, 0x01)),
    ).toBe('00-00-5E-00-53-01');
    expect(EUI_64_FORMAT.write(Uint8Array.of(0x02, 0x00, 0x5e, 0x10, 0, 0, 0, 0x01))).toBe(
      '02-00-5E-10-00-00-00-01',
    );
    expect(STANDARD_MAC_ADDRESS_FORMAT.write(new Uint8Array(6).fill(0xff))).toBe(
      'FF-FF-FF-FF-FF-FF',
    );
  });

  it.each(['00:1b:63:84:45:e6', '00-1B-63-84-45-E6', 'aa-bb-cc-dd-ee-ff'])(
    'what is written of %s reads back to its octets',
    (text) => {
      const octets = STANDARD_MAC_ADDRESS_FORMAT.read(text);
      expect(
        Array.from(STANDARD_MAC_ADDRESS_FORMAT.read(STANDARD_MAC_ADDRESS_FORMAT.write(octets))),
      ).toEqual(Array.from(octets));
      expect(STANDARD_MAC_ADDRESS_FORMAT.write(octets)).toBe(
        text.toUpperCase().replaceAll(':', '-'),
      );
    },
  );

  it('refuses octets of another count, and what is no array of octets', () => {
    expect(() => STANDARD_MAC_ADDRESS_FORMAT.write(new Uint8Array(8))).toThrow(RangeError);
    expect(() => EUI_64_FORMAT.write(new Uint8Array(6))).toThrow(RangeError);
    expect(() =>
      STANDARD_MAC_ADDRESS_FORMAT.write([0, 0, 0, 0, 0, 0] as unknown as Uint8Array),
    ).toThrow(TypeError);
    expect(() => EUI_64_FORMAT.write('02-00-5E-10-00-00-00-01' as unknown as Uint8Array)).toThrow(
      TypeError,
    );
  });
});
