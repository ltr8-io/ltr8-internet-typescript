/**
 * IDNA2008's derived property (RFC 5892 section 3), derived from the runtime's character data: the
 * RFC defines an algorithm over Unicode properties and IANA publishes no table of its result after
 * Unicode 12.0. Every property it reads is one a regular expression answers, so a code point is
 * judged by the Unicode version of the runtime's character properties.
 */

import { isNormalizedHere } from './hostUnicode.js';

/**
 * RFC 5892's derived property value of a code point:
 *
 * - `PVALID`: protocol-valid, permitted in a U-label anywhere.
 * - `CONTEXTJ`: a join control, permitted only where Appendix A's rule for it holds.
 * - `CONTEXTO`: permitted only where Appendix A's rule for it holds.
 * - `DISALLOWED`: never permitted in a U-label.
 * - `UNASSIGNED`: not assigned at the runtime's Unicode version, or new in it and unknown to a
 *   `normalize` of an older one, so not permitted there.
 */
export type IdnaProperty = 'PVALID' | 'CONTEXTJ' | 'CONTEXTO' | 'DISALLOWED' | 'UNASSIGNED';

const UNASSIGNED = /^\p{Cn}$/u;
const NONCHARACTER = /^\p{Noncharacter_Code_Point}$/u;
/**
 * Section 2.2's Unstable, what a compatibility normalization or the case fold changes, and the
 * default ignorables of section 2.3. One property of the runtime's holds both, where `normalize`
 * and the case mappings can be of another version than its properties.
 */
const UNSTABLE = /^\p{Changes_When_NFKC_Casefolded}$/u;
const LETTER_DIGIT = /^[\p{Ll}\p{Lu}\p{Lo}\p{Nd}\p{Lm}\p{Mn}\p{Mc}]$/u;

/** RFC 5892 section 2.6's Exceptions, which come before every derived category. */
function exception(codePoint: number): IdnaProperty | undefined {
  switch (codePoint) {
    case 0x00df:
    case 0x03c2:
    case 0x06fd:
    case 0x06fe:
    case 0x0f0b:
    case 0x3007:
      return 'PVALID';
    case 0x00b7:
    case 0x0375:
    case 0x05f3:
    case 0x05f4:
    case 0x30fb:
      return 'CONTEXTO';
    case 0x0640:
    case 0x07fa:
    case 0x302e:
    case 0x302f:
    case 0x3031:
    case 0x3032:
    case 0x3033:
    case 0x3034:
    case 0x3035:
    case 0x303b:
      return 'DISALLOWED';
    default:
      return (codePoint >= 0x0660 && codePoint <= 0x0669) ||
        (codePoint >= 0x06f0 && codePoint <= 0x06f9)
        ? 'CONTEXTO'
        : undefined;
  }
}

/** Section 2.4's IgnorableBlocks and section 2.9's OldHangulJamo, which no version moves. */
function inDisallowedBlock(codePoint: number): boolean {
  return (
    (codePoint >= 0x20d0 && codePoint <= 0x20ff) ||
    (codePoint >= 0x1d100 && codePoint <= 0x1d1ff) ||
    (codePoint >= 0x1d200 && codePoint <= 0x1d24f) ||
    (codePoint >= 0x1100 && codePoint <= 0x11ff) ||
    (codePoint >= 0xa960 && codePoint <= 0xa97c) ||
    (codePoint >= 0xd7b0 && codePoint <= 0xd7c6) ||
    (codePoint >= 0xd7cb && codePoint <= 0xd7fb)
  );
}

/**
 * The derived property of a code point, the first of section 3's categories it falls in, in that
 * section's order. ASCII is section 2.5's LDH alone.
 */
export function derivedProperty(codePoint: number): IdnaProperty {
  if (codePoint < 0x80) {
    const ldh =
      (codePoint >= 0x61 && codePoint <= 0x7a) ||
      (codePoint >= 0x30 && codePoint <= 0x39) ||
      codePoint === 0x2d;
    return ldh ? 'PVALID' : 'DISALLOWED';
  }
  const exceptional = exception(codePoint);
  if (exceptional !== undefined) return exceptional;
  const character = String.fromCodePoint(codePoint);
  if (UNASSIGNED.test(character)) {
    return NONCHARACTER.test(character) ? 'DISALLOWED' : 'UNASSIGNED';
  }
  if (!isNormalizedHere(codePoint)) return 'UNASSIGNED';
  if (codePoint === 0x200c || codePoint === 0x200d) return 'CONTEXTJ';
  // No White_Space of section 2.3 is a LetterDigit.
  return LETTER_DIGIT.test(character) && !UNSTABLE.test(character) && !inDisallowedBlock(codePoint)
    ? 'PVALID'
    : 'DISALLOWED';
}
