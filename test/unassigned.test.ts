import { describe, expect, it } from 'vitest';
import { isBefore } from '../src/hostUnicode.js';
import * as library from '../src/index.js';
import { refusalOf } from './support.js';

/**
 * A U-label that holds a code point the runtime's Unicode version does not assign is judged in the
 * order of every other, so the code point is its refusal only where no rule before it is broken.
 * U+0378 is assigned by no version so far.
 */
const NEW = '\u0378';
const BEH = '\u0628';
const ZWNJ = '\u200C';

/** A name, and its reason, its index in UTF-16 units, and the index of its label. */
const REFUSED: readonly (readonly [string, library.HostSyntaxReason, number, number])[] = [
  [`é${NEW}.example`, 'NOT_NFC', 0, 0],
  [`${NEW}é.example`, 'NOT_NFC', 0, 0],
  [`x.é${NEW}`, 'NOT_NFC', 2, 2],
  [`\u{11131}\u{11127}${NEW}.example`, 'NOT_NFC', 0, 0],
  [`ab--${NEW}.example`, 'RESERVED_HYPHENS', 2, 0],
  [`-${NEW}.example`, 'LABEL_HYPHEN', 0, 0],
  [`${NEW}-.example`, 'LABEL_HYPHEN', 1, 0],
  [`́${NEW}.example`, 'LEADING_COMBINING_MARK', 0, 0],
  // A mark after the code point is in order there, and composes with nothing across it.
  [`e${NEW}́.example`, 'CHARACTER_NOT_PERMITTED', 1, 0],
  [`b́${NEW}̖.example`, 'CHARACTER_NOT_PERMITTED', 2, 0],
  [`a${NEW}.example`, 'CHARACTER_NOT_PERMITTED', 1, 0],
  // The first from the left, whichever rule it breaks.
  [`Ü${NEW}.example`, 'CHARACTER_NOT_PERMITTED', 0, 0],
  [`${NEW}Ü.example`, 'CHARACTER_NOT_PERMITTED', 0, 0],
  // ZWNJ before a code point that joins nothing, and one that comes after it.
  [`${BEH}${ZWNJ}${NEW}`, 'CHARACTER_NOT_PERMITTED', 1, 0],
  [`${BEH}${ZWNJ}${NEW}${BEH}`, 'CHARACTER_NOT_PERMITTED', 1, 0],
  [`${BEH}${NEW}${ZWNJ}${BEH}`, 'CHARACTER_NOT_PERMITTED', 1, 0],
];

describe('a U-label that holds an unassigned code point', () => {
  it('is judged in the order of every U-label, by every format that holds a name', () => {
    const mailbox = library.mailboxFormat({ allowInternationalized: true });
    for (const [text, reason, index, labelIndex] of REFUSED) {
      const named = { reason, index };
      expect(refusalOf(library.STANDARD_HOST_NAME_FORMAT, text), text).toMatchObject(named);
      expect(refusalOf(library.STANDARD_HOST_FORMAT, text), text).toMatchObject(named);
      expect(refusalOf(library.STANDARD_HOST_PORT_FORMAT, `${text}:80`), text).toMatchObject({
        reason: 'HOST',
        index,
        cause: named,
      });
      expect(refusalOf(mailbox, `a@${text}`), text).toMatchObject({
        reason: 'DOMAIN',
        index: index + 2,
        cause: named,
      });
      expect(() => library.STANDARD_HOST_NAME_FORMAT.read(text), text).toThrow(
        expect.objectContaining(named) as Error,
      );
      expect(library.STANDARD_HOST_NAME_FORMAT.isValid(text), text).toBe(false);
      expect(library.STANDARD_HOST_FORMAT.isValid(text), text).toBe(false);
      expect(library.STANDARD_HOST_PORT_FORMAT.isValid(`${text}:80`), text).toBe(false);
      expect(mailbox.isValid(`a@${text}`), text).toBe(false);

      // The same of the label written as an A-label, at the label's start.
      const ascii = text
        .split('.')
        .map((label) =>
          /^[\0-\x7F]*$/u.test(label) ? label : `xn--${library.encodePunycode(label) ?? ''}`,
        )
        .join('.');
      expect(refusalOf(library.STANDARD_HOST_NAME_FORMAT, ascii), ascii).toMatchObject({
        reason,
        index: labelIndex,
      });
    }
  });

  it("names the code point's own rule where it is the one refused", () => {
    const rule = (text: string) =>
      refusalOf(library.STANDARD_HOST_NAME_FORMAT, text)?.idnaViolation?.rule;
    expect(rule(`a${NEW}`)).toBe('UNASSIGNED_CHARACTER');
    expect(rule(`Ü${NEW}`)).toBe('DISALLOWED_CHARACTER');
    expect(rule(`${BEH}${ZWNJ}${NEW}`)).toBe('CHARACTER_OUT_OF_CONTEXT');
    expect(rule(`é${NEW}`)).toBeUndefined();
  });

  it('is judged as any other by a runtime of the version that assigns it', () => {
    const is17 = !isBefore(library.idnaUnicodeVersion(), '17.0');
    // U+1ACF, a mark ordered after the one it stands before here, and U+088F, a letter that joins.
    const unordered = refusalOf(library.STANDARD_HOST_NAME_FORMAT, 'b\u1ACF\u0316.example');
    const joined = refusalOf(library.STANDARD_HOST_NAME_FORMAT, `${BEH}${ZWNJ}\u088F`);
    if (is17) {
      expect(unordered).toMatchObject({ reason: 'NOT_NFC', index: 0 });
      expect(joined).toBeUndefined();
    } else {
      expect(unordered).toMatchObject({ reason: 'CHARACTER_NOT_PERMITTED', index: 1 });
      expect(joined?.idnaViolation?.rule).toBe('CHARACTER_OUT_OF_CONTEXT');
    }
  });
});

describe("a U-label that breaks two rules is refused for the first in the hub's order", () => {
  it.each([
    ['-e\u0301', 'NOT_NFC', 0],
    ['ab--e\u0301', 'NOT_NFC', 0],
    ['\u0340a', 'NOT_NFC', 0],
    ['\u0301-', 'LABEL_HYPHEN', 1],
    ['\u0301b--\u00E9', 'RESERVED_HYPHENS', 2],
    ['-a--\u00E9', 'RESERVED_HYPHENS', 2],
  ] as const)('%j is %s at %i', (label, reason, index) => {
    expect(refusalOf(library.STANDARD_HOST_NAME_FORMAT, label)).toMatchObject({ reason, index });
  });
});
