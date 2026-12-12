/**
 * IDNA2008's derived property (RFC 5892 section 3), derived from the runtime's character data: the
 * RFC defines an algorithm over Unicode properties and IANA publishes no table of its result after
 * Unicode 12.0. Every property it reads is one a regular expression, `normalize` or the case
 * mappings answer, so a code point is judged by the Unicode version the runtime carries.
 */

/**
 * RFC 5892's derived property value of a code point:
 *
 * - `PVALID`: protocol-valid, permitted in a U-label anywhere.
 * - `CONTEXTJ`: a join control, permitted only where Appendix A's rule for it holds.
 * - `CONTEXTO`: permitted only where Appendix A's rule for it holds.
 * - `DISALLOWED`: never permitted in a U-label.
 * - `UNASSIGNED`: not assigned at the runtime's Unicode version, so not permitted until a version
 *   assigns it.
 */
export type IdnaProperty = 'PVALID' | 'CONTEXTJ' | 'CONTEXTO' | 'DISALLOWED' | 'UNASSIGNED';

const UNASSIGNED = /^\p{Cn}$/u;
const NONCHARACTER = /^\p{Noncharacter_Code_Point}$/u;
const IGNORABLE = /^[\p{Default_Ignorable_Code_Point}\p{White_Space}]$/u;
const LETTER_DIGIT = /^[\p{Ll}\p{Lu}\p{Lo}\p{Nd}\p{Lm}\p{Mn}\p{Mc}]$/u;

/**
 * `CaseFolding.txt`'s full fold (statuses C and F) of `text`, by the runtime's case mappings: each
 * code point in upper case and then in lower, but for the capital sharp s, whose full fold is `ss`,
 * the dotless i, which the file leaves alone, and Cherokee, which the file folds to its capitals.
 * `unicodeData.test.ts` holds it to the file, which a new version may give a further exception.
 */
export function caseFold(text: string): string {
  let out = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint === 0x0131 || (codePoint >= 0x13a0 && codePoint <= 0x13f5)) {
      out += character;
    } else if (codePoint === 0x1e9e) {
      out += 'ss';
    } else if (codePoint >= 0x13f8 && codePoint <= 0x13fd) {
      out += String.fromCodePoint(codePoint - 8);
    } else if (codePoint >= 0xab70 && codePoint <= 0xabbf) {
      out += String.fromCodePoint(codePoint - 0xab70 + 0x13a0);
    } else {
      out += character.toUpperCase().toLowerCase();
    }
  }
  return out;
}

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

/** Section 2.2's Unstable: what a compatibility normalization or the case fold changes. */
function isUnstable(character: string): boolean {
  return caseFold(character.normalize('NFKC')).normalize('NFKC') !== character;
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
  if (codePoint === 0x200c || codePoint === 0x200d) return 'CONTEXTJ';
  // The last two categories both lead to DISALLOWED, so the cheap question is asked first.
  if (!LETTER_DIGIT.test(character)) return 'DISALLOWED';
  return inDisallowedBlock(codePoint) || IGNORABLE.test(character) || isUnstable(character)
    ? 'DISALLOWED'
    : 'PVALID';
}
