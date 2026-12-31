/**
 * RFC 3492's Punycode with IDNA's parameters (section 5): the bootstring encoding an A-label
 * carries its U-label in. Pure arithmetic over code points, with no table. Neither direction
 * applies IDNA's rules -- `xn--`, validity, case -- which are a host name's. Basic code points
 * are copied as given, so a caller folds case before decoding.
 *
 * Punycode here has at most 256 code points, read and written: a limit of the library's own, which
 * no option moves, above the 59 that an A-label holds after its `xn--` and above every sample of
 * section 7.1. Both directions take time that grows with the square of the text, and so never see
 * a longer one.
 *
 * A text that is no Punycode is refused with a reason and an index, as every format of the
 * library is, and a longer one as a limit, `TOO_LONG`, with its bound. The write refuses a longer
 * text, or one whose Punycode would be longer, as that limit, with no index, and a text holding a
 * lone surrogate as an `InternetTextError` of `CODE_POINT`; the quiet encoder answers `undefined`
 * for each. The arithmetic (section 6.4) is held to 2^31 - 1, the integer a port with a signed 32-bit `int`
 * computes in, so that the same texts overflow in every port, and a code point decoded past
 * U+10FFFF, or a surrogate, is refused, no text holding one.
 */

import { isLongerThanCodePoints } from '@ltr8/unicode-units';
import {
  InternetTextError,
  PunycodeLimitError,
  PunycodeSyntaxError,
  type PunycodeParserError,
  type PunycodeRefusal,
} from './errors.js';
import { requireString } from './text.js';

const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;
const MAX_INT = 0x7fffffff;
const MAX_CODE_POINT = 0x10ffff;
/** The most code points of Punycode read or written: the bound of the limit `TOO_LONG`. */
const MAX_CODE_POINTS = 256;

/** RFC 3492 §6.1's bias adaptation. */
function adapt(deltaIn: number, numPoints: number, first: boolean): number {
  let delta = Math.floor(first ? deltaIn / DAMP : deltaIn / 2);
  delta += Math.floor(delta / numPoints);
  let k = 0;
  while (delta > ((BASE - T_MIN) * T_MAX) / 2) {
    delta = Math.floor(delta / (BASE - T_MIN));
    k += BASE;
  }
  return k + Math.floor(((BASE - T_MIN + 1) * delta) / (delta + SKEW));
}

function digit(d: number): string {
  return String.fromCharCode(d < 26 ? 0x61 + d : 0x30 + d - 26);
}

function digitValue(code: number): number {
  if (code >= 0x61 && code <= 0x7a) return code - 0x61;
  if (code >= 0x41 && code <= 0x5a) return code - 0x41;
  if (code >= 0x30 && code <= 0x39) return code - 0x30 + 26;
  return -1;
}

function threshold(k: number, bias: number): number {
  if (k <= bias) return T_MIN;
  return Math.min(k - bias, T_MAX);
}

/**
 * `text`'s Punycode (RFC 3492, with section 5's parameters), or `undefined` where `text` or its
 * Punycode would pass the limit `TOO_LONG`, 256 code points, or where `text` holds a lone
 * surrogate, whose Punycode every read refuses: given a U-label, the part of its A-label after the
 * `xn--` prefix, which the caller adds. It judges in that order: `text`'s count of code points,
 * then a lone surrogate, before any of it is encoded, then the Punycode's length; each answers
 * `undefined`, with no reason. Basic code points are copied as given, in
 * whatever case, and `text` is encoded whole, so an `xn--` in it is encoded as four more basic code
 * points.
 *
 * Text all ASCII encodes to itself and the delimiter, `abc` to `abc-`, as RFC 3492 section 6.3
 * has it. That is no A-label's rest: an A-label is the form of a U-label, which holds a character
 * beyond ASCII (RFC 5890 section 2.3.2.1), so a caller encodes only a label that does.
 *
 * @throws TypeError if `text` is not a string
 */
export function encodePunycode(text: string): string | undefined {
  const encoded = encode(text);
  return encoded === WRITE_TOO_LONG || encoded === WRITE_CODE_POINT ? undefined : encoded;
}

/**
 * Writes `text` as Punycode, as {@link encodePunycode} does, and refuses where it answers
 * `undefined`, judged in the same order: `text`'s count of code points, then a lone surrogate,
 * before any of it is encoded, then the Punycode's length. Neither refusal holds anything of the
 * text.
 *
 * @returns the text's Punycode, the part of an A-label after its `xn--` prefix
 * @throws PunycodeLimitError of `TOO_LONG`, bound 256 and no index, if `text` has more than 256
 *   code points or its Punycode would have
 * @throws InternetTextError of `CODE_POINT` if `text` holds a lone surrogate
 * @throws TypeError if `text` is not a string
 */
export function writePunycode(text: string): string {
  const encoded = encode(text);
  if (encoded === WRITE_TOO_LONG) {
    throw new PunycodeLimitError('TOO_LONG', MAX_CODE_POINTS, undefined);
  }
  if (encoded === WRITE_CODE_POINT) {
    throw new InternetTextError('CODE_POINT');
  }
  return encoded;
}

/** Why a text has no Punycode written: no string Punycode is, since each is a symbol. */
const WRITE_TOO_LONG: unique symbol = Symbol('TOO_LONG');
const WRITE_CODE_POINT: unique symbol = Symbol('CODE_POINT');

/** `text`'s Punycode, or why it has none written, in the order {@link writePunycode} judges. */
function encode(text: string): string | typeof WRITE_TOO_LONG | typeof WRITE_CODE_POINT {
  requireString(text);
  // A code point is at most two units, so a longer text has more than 256 code points.
  if (text.length > 2 * MAX_CODE_POINTS) return WRITE_TOO_LONG;
  const input = Array.from(text, (c) => c.codePointAt(0) ?? 0);
  if (input.length > MAX_CODE_POINTS) return WRITE_TOO_LONG;
  // A lone surrogate has Punycode, which every read refuses for the code point it decodes to, so
  // it is not written: judged after the count and before any of the text is encoded.
  for (const codePoint of input) {
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) return WRITE_CODE_POINT;
  }
  let output = '';
  for (const codePoint of input) {
    if (codePoint < 0x80) output += String.fromCharCode(codePoint);
  }
  const basic = output.length;
  let handled = basic;
  if (basic > 0) output += '-';
  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;
  while (handled < input.length) {
    let m = MAX_INT;
    for (const codePoint of input) {
      if (codePoint >= n && codePoint < m) m = codePoint;
    }
    // Section 6.4's overflow does not arise: 257 times U+10FFFF is within 2^31 - 1.
    delta += (m - n) * (handled + 1);
    n = m;
    for (const codePoint of input) {
      if (codePoint < n) delta += 1;
      if (codePoint === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = threshold(k, bias);
          if (q < t) break;
          output += digit(t + ((q - t) % (BASE - t)));
          q = Math.floor((q - t) / (BASE - t));
        }
        output += digit(q);
        bias = adapt(delta, handled + 1, handled === basic);
        delta = 0;
        handled += 1;
      }
    }
    delta += 1;
    n += 1;
  }
  return output.length > MAX_CODE_POINTS ? WRITE_TOO_LONG : output;
}

/** What a decoding answers: the code points decoded, or why and where the text is refused. */
type Decoded = { readonly codePoints: readonly number[] } | PunycodeRefusal;

/**
 * RFC 3492 section 6.2's decoding, of a text no longer than it may be, read from the left: the
 * basic code points before the last `-`, where it is not the first character, then each integer's
 * digits. Every index is in UTF-16 units.
 */
function scan(encoded: string): Decoded {
  if (isLongerThanCodePoints(encoded, MAX_CODE_POINTS)) {
    return { limit: 'TOO_LONG', bound: MAX_CODE_POINTS, index: 0 };
  }
  const delimiter = encoded.lastIndexOf('-');
  const result: number[] = [];
  for (let i = 0; i < Math.max(delimiter, 0); i++) {
    const code = encoded.charCodeAt(i);
    if (code >= 0x80) return { reason: 'NOT_BASIC', index: i };
    result.push(code);
  }
  let n = INITIAL_N;
  let i = 0;
  let bias = INITIAL_BIAS;
  for (let read = delimiter > 0 ? delimiter + 1 : 0; read < encoded.length;) {
    const first = read;
    const oldI = i;
    let w = 1;
    for (let k = BASE; ; k += BASE) {
      if (read >= encoded.length) return { reason: 'TRUNCATED', index: encoded.length };
      const value = digitValue(encoded.charCodeAt(read));
      if (value < 0) return { reason: 'DIGIT', index: read };
      read += 1;
      if (value > Math.floor((MAX_INT - i) / w)) return { reason: 'OVERFLOW', index: first };
      i += value * w;
      const t = threshold(k, bias);
      if (value < t) break;
      if (w > Math.floor(MAX_INT / (BASE - t))) return { reason: 'OVERFLOW', index: first };
      w *= BASE - t;
    }
    const length = result.length;
    bias = adapt(i - oldI, length + 1, oldI === 0);
    if (Math.floor(i / (length + 1)) > MAX_INT - n) return { reason: 'OVERFLOW', index: first };
    n += Math.floor(i / (length + 1));
    i %= length + 1;
    if (n > MAX_CODE_POINT || (n >= 0xd800 && n <= 0xdfff)) {
      return { reason: 'CODE_POINT', index: first };
    }
    result.splice(i, 0, n);
    i += 1;
  }
  return { codePoints: result };
}

/** Whether a decoding is a refusal. */
function isRefusal(decoded: Decoded): decoded is PunycodeRefusal {
  return !('codePoints' in decoded);
}

/** The error a refusal is, which the raising read throws. */
function errorOf(refusal: PunycodeRefusal): PunycodeParserError {
  return 'limit' in refusal
    ? new PunycodeLimitError(refusal.limit, refusal.bound, refusal.index)
    : new PunycodeSyntaxError(refusal.reason, refusal.index);
}

/** Of at most {@link MAX_CODE_POINTS} code points, each of which took one to read. */
function textOf(codePoints: readonly number[]): string {
  return String.fromCodePoint(...codePoints);
}

/**
 * Reads Punycode: the part of an A-label after its `xn--` prefix, decoded to the U-label it
 * carries. Basic code points are copied as given, in whatever case, and the digits are read in
 * either. Given the whole A-label it decodes the prefix as basic code points like any other, so
 * `xn--bcher-kva` reads to `xn--b`, U+00CA, `cher`: another text. Text with no delimiter is read
 * as digits alone, so `abc` reads to U+0082 U+0081 U+0080, and a text whose only `-` is its first
 * reads it as a digit. Nothing of IDNA2008 is judged of the text read, which is a host name's.
 *
 * @returns the text decoded
 * @throws PunycodeSyntaxError if `encoded` is not Punycode
 * @throws PunycodeLimitError if `encoded` is more than 256 code points, whatever it holds
 * @throws TypeError if `encoded` is not a string
 */
export function parsePunycode(encoded: string): string {
  requireString(encoded, 'encoded');
  const decoded = scan(encoded);
  if (isRefusal(decoded)) {
    throw errorOf(decoded);
  }
  return textOf(decoded.codePoints);
}

/**
 * The text `encoded` decodes to as {@link parsePunycode} reads it, or `undefined` where it is not
 * Punycode; throws nothing but for what is no string.
 *
 * @throws TypeError if `encoded` is not a string
 */
export function decodePunycode(encoded: string): string | undefined {
  requireString(encoded, 'encoded');
  const decoded = scan(encoded);
  return isRefusal(decoded) ? undefined : textOf(decoded.codePoints);
}

/**
 * Why and where {@link parsePunycode} would refuse `encoded`, as data and without an error made,
 * or `undefined` where it would return the text. The answer is frozen, and is what the error of
 * {@link parsePunycode} states: the reason and index of a `PunycodeSyntaxError`, or the limit,
 * bound and index of a `PunycodeLimitError`.
 *
 * @throws TypeError if `encoded` is not a string
 */
export function punycodeRefusal(encoded: string): PunycodeRefusal | undefined {
  requireString(encoded, 'encoded');
  const decoded = scan(encoded);
  return isRefusal(decoded) ? Object.freeze(decoded) : undefined;
}
