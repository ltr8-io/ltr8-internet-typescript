/**
 * Bidi_Class (UAX #9) for RFC 5893's Bidi rule, generated from Unicode 18.0.
 *
 * GENERATED FILE — do not edit by hand. Regenerate with `npm run gen:unicode`.
 *
 * Only the eleven classes RFC 5893 §2 names are stored; any other class is zero.
 */

/** The Unicode version {@link bidiTableCode} describes. */
export const BIDI_UNICODE_VERSION = '18.0';

/** `L`, Left To Right. */
export const BIDI_L = 1;
/** `R`, Right To Left. */
export const BIDI_R = 2;
/** `AL`, Arabic Letter. */
export const BIDI_AL = 3;
/** `AN`, Arabic Number. */
export const BIDI_AN = 4;
/** `EN`, European Number. */
export const BIDI_EN = 5;
/** `ES`, European Separator. */
export const BIDI_ES = 6;
/** `CS`, Common Separator. */
export const BIDI_CS = 7;
/** `ET`, European Terminator. */
export const BIDI_ET = 8;
/** `ON`, Other Neutral. */
export const BIDI_ON = 9;
/** `BN`, Boundary Neutral. */
export const BIDI_BN = 10;
/** `NSM`, Nonspacing Mark. */
export const BIDI_NSM = 11;

/** The marks, of General_Category Mn or Me, whose class is not NSM but {@link bidiTableCode}'s. */
export const BIDI_OTHER_MARKS: ReadonlySet<number> = /* @__PURE__ */ new Set([
  0xcbf, 0xcc6, 0x1b3a, 0x1b3c, 0x1b42, 0x11a07, 0x11a08, 0x11c3f,
]);

/**
 * The characters of another class in a version before the table's: the code point, its class there,
 * and the version that changed it.
 */
export const BIDI_CHANGED: ReadonlyMap<number, readonly [code: number, until: string]> =
  /* @__PURE__ */ new Map([
    [0x1b3a, [BIDI_NSM, '18.0']],
    [0x1b3c, [BIDI_NSM, '18.0']],
    [0x1b42, [BIDI_NSM, '18.0']],
    [0x1d6c1, [BIDI_L, '16.0']],
    [0x1d6fb, [BIDI_L, '16.0']],
    [0x1d735, [BIDI_L, '16.0']],
    [0x1d76f, [BIDI_L, '16.0']],
    [0x1d7a9, [BIDI_L, '16.0']],
  ]);

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Decodes a base64 string to bytes without `atob` or `Buffer`, which this package may not assume. */
function fromBase64(text: string): Uint8Array {
  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i++) {
    lookup[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  const sextet = (index: number): number => lookup[text.charCodeAt(index)] ?? -1;

  let padding = 0;
  while (padding < 2 && text.charCodeAt(text.length - 1 - padding) === 0x3d /* '=' */) padding++;

  const bytes = new Uint8Array((text.length >> 2) * 3 - padding);
  let out = 0;
  for (let i = 0; i < text.length; i += 4) {
    const a = sextet(i);
    const b = sextet(i + 1);
    const c = sextet(i + 2);
    const d = sextet(i + 3);
    const chunk = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    if (out < bytes.length) bytes[out++] = (chunk >> 16) & 0xff;
    if (out < bytes.length) bytes[out++] = (chunk >> 8) & 0xff;
    if (out < bytes.length) bytes[out++] = chunk & 0xff;
  }
  return bytes;
}

/**
 * Expands a `(gap, width, value)` varint table into a flat `[start, end, value, ...]` array of
 * inclusive ranges. A truncated table yields a short one rather than a crash at module load.
 */
function decodeTable(encoded: string): Uint32Array {
  const bytes = fromBase64(encoded);
  const triples: number[] = [];
  let i = 0;
  let previousEnd = -1;

  const readVarint = (): number => {
    let result = 0;
    let shift = 0;
    for (;;) {
      const byte = bytes[i++];
      if (byte === undefined) return result >>> 0;
      result |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result >>> 0;
      shift += 7;
    }
  };

  while (i < bytes.length) {
    const gap = readVarint();
    const width = readVarint();
    const value = readVarint();
    const start = previousEnd + 1 + gap;
    const end = start + width;
    triples.push(start, end, value);
    previousEnd = end;
  }
  return Uint32Array.from(triples);
}

/** Binary search over a flat `[start, end, value, ...]` array; zero for a code point in no range. */
function valueAt(table: Uint32Array, codePoint: number): number {
  let low = 0;
  let high = Math.floor(table.length / 3) - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const start = table[mid * 3];
    const end = table[mid * 3 + 1];
    const value = table[mid * 3 + 2];
    if (start === undefined || end === undefined || value === undefined) return 0;

    if (codePoint < start) {
      high = mid - 1;
    } else if (codePoint > end) {
      low = mid + 1;
    } else {
      return value;
    }
  }
  return 0;
}

/** Bidi_Class, for the classes RFC 5893 names: 549 ranges, 1750 bytes encoded. */
const BIDI_CLASS = /* @__PURE__ */ decodeTable(
  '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',
);

/**
 * `codePoint`'s Bidi_Class in the table's version as one of the `BIDI_*` constants, or zero when it
 * is a class the Bidi rule does not name. Of a mark whose class is NSM it answers nothing.
 */
export function bidiTableCode(codePoint: number): number {
  return valueAt(BIDI_CLASS, codePoint);
}
