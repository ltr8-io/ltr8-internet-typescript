import { joiningType } from '@ltr8/unicode-identifier';
import { describe, expect, it } from 'vitest';

import { BIDI_UNICODE_VERSION } from '../src/bidi-tables.js';
import { bidiClassIn } from '../src/bidi.js';
import { caseFold, derivedProperty } from '../src/derivedProperty.js';
import { isCombiningMark, isDecimalDigit, isUppercase } from '../src/idna.js';
import { idnaHasRightToLeft, type IdnaProperty } from '../src/index.js';

/**
 * What the library derives from the runtime, against the Unicode Character Database of the
 * runtime's version, and its Bidi_Class against that of every version supported. The data is the
 * `@unicode/unicode-*` packages', one for each version: a runtime of a version with none here is
 * not checked, and its tests say so as they skip.
 */
const VERSIONS = ['15.0', '15.1', '16.0', '17.0', '18.0'];
const HOST = process.versions.unicode ?? '';

async function load(version: string, path: string): Promise<unknown> {
  const module = (await import(`@unicode/unicode-${version}.0/${path}`)) as { default: unknown };
  return module.default;
}

/** The code points a property's file of `version` lists, as a question. */
async function pointsOf(version: string, path: string): Promise<(codePoint: number) => boolean> {
  const points = new Uint8Array(0x110000);
  for (const codePoint of (await load(version, `${path}/code-points.mjs`)) as number[]) {
    points[codePoint] = 1;
  }
  return (codePoint) => points[codePoint] === 1;
}

const hex = (codePoint: number): string => `U+${codePoint.toString(16).toUpperCase()}`;

/** The code points `holds` is false of, at most twenty, each with what `saying` adds. */
function failures(
  holds: (codePoint: number) => boolean,
  saying: (codePoint: number) => string = () => '',
): string[] {
  const found: string[] = [];
  for (let codePoint = 0; codePoint <= 0x10ffff && found.length < 20; codePoint++) {
    if (!holds(codePoint)) found.push(`${hex(codePoint)}${saying(codePoint)}`);
  }
  return found;
}

const known = VERSIONS.includes(HOST);

describe.skipIf(!known)(
  `the properties derived on a runtime of Unicode ${HOST}${known ? '' : ', which no package here is of'}`,
  () => {
    it('are General_Category, Uppercase and the joining type as the data has them', async () => {
      const unassigned = await pointsOf(HOST, 'General_Category/Unassigned');
      const mark = await pointsOf(HOST, 'General_Category/Mark');
      const digit = await pointsOf(HOST, 'General_Category/Decimal_Number');
      const uppercase = await pointsOf(HOST, 'Binary_Property/Uppercase');
      expect(
        failures((cp) => /^\p{Cn}$/u.test(String.fromCodePoint(cp)) === unassigned(cp)),
      ).toEqual([]);
      expect(failures((cp) => isCombiningMark(cp) === mark(cp))).toEqual([]);
      expect(failures((cp) => isDecimalDigit(cp) === digit(cp))).toEqual([]);
      expect(failures((cp) => isUppercase(cp) === uppercase(cp))).toEqual([]);

      for (const type of [
        'Dual_Joining',
        'Join_Causing',
        'Left_Joining',
        'Right_Joining',
        'Transparent',
      ]) {
        const joins = await pointsOf(HOST, `Joining_Type/${type}`);
        const name = type.toUpperCase();
        expect(
          failures((cp) => unassigned(cp) || (joiningType(cp) === name) === joins(cp)),
        ).toEqual([]);
      }
    });

    it('fold case as CaseFolding.txt does', async () => {
      const file = new Map<number, string>();
      for (const status of ['C', 'F']) {
        const folds = (await load(HOST, `Case_Folding/${status}/code-points.mjs`)) as ReadonlyMap<
          number,
          number | readonly number[]
        >;
        for (const [from, to] of folds) file.set(from, String.fromCodePoint(...[to].flat()));
      }
      expect(file.size).toBeGreaterThan(1500);
      expect(
        failures(
          (cp) => caseFold(String.fromCodePoint(cp)) === (file.get(cp) ?? String.fromCodePoint(cp)),
        ),
      ).toEqual([]);
    });

    it("are RFC 5892's, its categories asked of the data", async () => {
      const unassigned = await pointsOf(HOST, 'General_Category/Unassigned');
      const noncharacter = await pointsOf(HOST, 'Binary_Property/Noncharacter_Code_Point');
      const ignorable = await pointsOf(HOST, 'Binary_Property/Default_Ignorable_Code_Point');
      const space = await pointsOf(HOST, 'Binary_Property/White_Space');
      const letterDigits = await Promise.all(
        [
          'Lowercase_Letter',
          'Uppercase_Letter',
          'Other_Letter',
          'Decimal_Number',
          'Modifier_Letter',
          'Nonspacing_Mark',
          'Spacing_Mark',
        ].map((category) => pointsOf(HOST, `General_Category/${category}`)),
      );
      const blocks = await Promise.all(
        [
          'Combining_Diacritical_Marks_For_Symbols',
          'Musical_Symbols',
          'Ancient_Greek_Musical_Notation',
        ].map((block) => pointsOf(HOST, `Block/${block}`)),
      );
      // Section 2.9's Hangul_Syllable_Type L, V and T, as the Hangul of the grapheme breaks of
      // those names.
      const jamo = await Promise.all(
        ['L', 'V', 'T'].map((type) => pointsOf(HOST, `Grapheme_Cluster_Break/${type}`)),
      );
      const hangul = await pointsOf(HOST, 'Script/Hangul');
      const exceptions: readonly (readonly [IdnaProperty, readonly number[]])[] = [
        ['PVALID', [0xdf, 0x3c2, 0x6fd, 0x6fe, 0xf0b, 0x3007]],
        ['CONTEXTO', [0xb7, 0x375, 0x5f3, 0x5f4, 0x30fb]],
        ['CONTEXTO', Array.from({ length: 10 }, (_, digit) => 0x660 + digit)],
        ['CONTEXTO', Array.from({ length: 10 }, (_, digit) => 0x6f0 + digit)],
        [
          'DISALLOWED',
          [0x640, 0x7fa, 0x302e, 0x302f, 0x3031, 0x3032, 0x3033, 0x3034, 0x3035, 0x303b],
        ],
      ];
      const excepted = new Map(
        exceptions.flatMap(([value, points]) => points.map((cp) => [cp, value] as const)),
      );
      const derive = (cp: number): IdnaProperty => {
        const exception = excepted.get(cp);
        if (exception !== undefined) return exception;
        if (unassigned(cp) && !noncharacter(cp)) return 'UNASSIGNED';
        const character = String.fromCodePoint(cp);
        if (cp < 0x80) return /[-a-z0-9]/u.test(character) ? 'PVALID' : 'DISALLOWED';
        if (cp === 0x200c || cp === 0x200d) return 'CONTEXTJ';
        const unstable =
          caseFold(character.normalize('NFKC')).normalize('NFKC') !== character ||
          ignorable(cp) ||
          space(cp) ||
          noncharacter(cp) ||
          blocks.some((block) => block(cp)) ||
          (hangul(cp) && jamo.some((type) => type(cp)));
        return !unstable && letterDigits.some((category) => category(cp)) ? 'PVALID' : 'DISALLOWED';
      };
      expect(
        failures(
          (cp) => derivedProperty(cp) === derive(cp),
          (cp) => ` is ${derivedProperty(cp)}, and ${derive(cp)} of the data`,
        ),
      ).toEqual([]);
    });

    it('have a right-to-left character where Bidi_Class has R, AL or AN', async () => {
      const unassigned = await pointsOf(HOST, 'General_Category/Unassigned');
      const classes = await Promise.all(
        ['Right_To_Left', 'Arabic_Letter', 'Arabic_Number'].map((name) =>
          pointsOf(HOST, `Bidi_Class/${name}`),
        ),
      );
      expect(
        failures(
          (cp) =>
            unassigned(cp) ||
            idnaHasRightToLeft(String.fromCodePoint(cp)) === classes.some((has) => has(cp)),
        ),
      ).toEqual([]);
    });
  },
);

/** The classes in the order of the table's codes, zero being any other. */
const BIDI_CLASSES = [
  'Left_To_Right',
  'Right_To_Left',
  'Arabic_Letter',
  'Arabic_Number',
  'European_Number',
  'European_Separator',
  'Common_Separator',
  'European_Terminator',
  'Other_Neutral',
  'Boundary_Neutral',
  'Nonspacing_Mark',
];

describe('Bidi_Class, by one table and what a runtime answers', () => {
  it.each(VERSIONS)('is that of Unicode %s for every code point it assigns', async (version) => {
    const unassigned = await pointsOf(version, 'General_Category/Unassigned');
    const nonspacing = await pointsOf(version, 'General_Category/Nonspacing_Mark');
    const enclosing = await pointsOf(version, 'General_Category/Enclosing_Mark');
    const classes = (await load(version, 'Bidi_Class/index.mjs')) as ReadonlyMap<number, string>;
    expect(
      failures(
        (cp) =>
          unassigned(cp) ||
          bidiClassIn(version, cp, nonspacing(cp) || enclosing(cp)) ===
            BIDI_CLASSES.indexOf(classes.get(cp) ?? '') + 1,
        (cp) => ` is ${classes.get(cp) ?? 'of no class'}`,
      ),
    ).toEqual([]);
  });

  it('is by block, or by being a mark, for a character newer than the table', async () => {
    expect(BIDI_UNICODE_VERSION).toBe(VERSIONS.at(-1));
    const unassigned = await pointsOf(BIDI_UNICODE_VERSION, 'General_Category/Unassigned');
    const classOf = (codePoint: number, isMark: boolean): string | undefined => {
      expect(unassigned(codePoint), hex(codePoint)).toBe(true);
      return BIDI_CLASSES[bidiClassIn('99.0', codePoint, isMark) - 1];
    };
    expect(classOf(0x378, false)).toBe('Left_To_Right');
    expect(classOf(0x5ff, false)).toBe('Right_To_Left');
    expect(classOf(0x1ecbe, false)).toBe('Arabic_Letter');
    for (const codePoint of [0x378, 0x5ff, 0x1ecbe]) {
      expect(classOf(codePoint, true)).toBe('Nonspacing_Mark');
    }
  });
});
