#!/usr/bin/env node
/**
 * Generates `src/bidi-tables.ts`: the Bidi_Class values RFC 5893's Bidi rule distinguishes, which
 * ECMAScript has no property escape for, so no runtime answers them.
 *
 *     npm run gen:bidi                writes the table
 *     npm run gen:bidi -- --check     fails where the table is not what this writes
 *
 * It reads the Unicode Character Database as the `@unicode/unicode-*` packages publish it, dev
 * dependencies pinned in `package.json`, and nothing of the host's, so its output is the same
 * everywhere. A new Unicode version is one more package and one more entry of `VERSIONS`.
 *
 * One table serves every version, and it is the newest's:
 *
 * - **A mark is not stored.** Bidi_Class NSM is given to marks alone (General_Category Mn and Me),
 *   which the host answers, so what is stored is the few marks of another class. A mark's place in
 *   the table holds the class of what precedes it.
 * - **A character whose class an earlier version had otherwise** is listed with that class and the
 *   version that changed it.
 * - **A code point the newest version does not assign** is stored with the class Unicode gives it
 *   until one does, by its block: what a host of a later version most likely has.
 *
 * `test/unicodeData.test.ts` holds the result to each version's data. A class the rule does not
 * name is zero.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import prettier from 'prettier';
import { EMITTED_RUNTIME, emitTable } from './valued-ranges.mjs';

const MAX_CODE_POINT = 0x10ffff;

/** The versions a host name is judged by, the oldest first. */
const VERSIONS = ['15.0', '15.1', '16.0', '17.0', '18.0'];

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_PATH = join(REPO_ROOT, 'src/bidi-tables.ts');

/** The classes the rule names, by short alias and the data package's name; codes are 1-based. */
const CLASSES = [
  ['L', 'Left_To_Right'],
  ['R', 'Right_To_Left'],
  ['AL', 'Arabic_Letter'],
  ['AN', 'Arabic_Number'],
  ['EN', 'European_Number'],
  ['ES', 'European_Separator'],
  ['CS', 'Common_Separator'],
  ['ET', 'European_Terminator'],
  ['ON', 'Other_Neutral'],
  ['BN', 'Boundary_Neutral'],
  ['NSM', 'Nonspacing_Mark'],
];
const CODES = new Map(CLASSES.map(([, long], i) => [long, i + 1]));
const NSM = CODES.get('Nonspacing_Mark');

/**
 * One version's class codes, its assigned code points and its marks.
 *
 * @param {string} version
 */
async function load(version) {
  const root = `@unicode/unicode-${version}.0`;
  const classes = (await import(`${root}/Bidi_Class/index.mjs`)).default;
  const points = async (/** @type {string} */ category) =>
    (await import(`${root}/General_Category/${category}/code-points.mjs`)).default;
  const codes = new Uint8Array(MAX_CODE_POINT + 1);
  for (let cp = 0; cp <= MAX_CODE_POINT; cp++) {
    const name = classes.get(cp);
    if (name === undefined) throw new Error(`no Bidi_Class for U+${cp.toString(16)}`);
    codes[cp] = CODES.get(name) ?? 0;
  }
  return {
    version,
    codes,
    unassigned: new Set(await points('Unassigned')),
    marks: new Set([...(await points('Nonspacing_Mark')), ...(await points('Enclosing_Mark'))]),
  };
}

const data = await Promise.all(VERSIONS.map(load));
const newest = data.at(-1);

/** The marks of a class other than NSM in the newest version, which the table answers. */
const otherMarks = [...newest.marks].filter((cp) => newest.codes[cp] !== NSM).sort((a, b) => a - b);

/**
 * What a host of `version` is answered by the table and the rule for a mark.
 *
 * @param {number} cp
 * @param {Awaited<ReturnType<typeof load>>} version
 */
function answered(cp, version) {
  return version.marks.has(cp) && !otherMarks.includes(cp) ? NSM : newest.codes[cp];
}

/** Where that is not the version's own class: the code point, that class, and what changed it. */
const changed = new Map();
for (const [i, version] of data.entries()) {
  for (let cp = 0; cp <= MAX_CODE_POINT; cp++) {
    if (version.unassigned.has(cp) || answered(cp, version) === version.codes[cp]) continue;
    const until = data[i + 1]?.version;
    const before = changed.get(cp);
    if (until === undefined || (before !== undefined && before.code !== version.codes[cp])) {
      throw new Error(`U+${cp.toString(16)} changed class more than this table can say`);
    }
    changed.set(cp, { code: version.codes[cp], until });
  }
}

/** @type {Array<[number, number, number]>} */
const runs = [];
for (let cp = 0; cp <= MAX_CODE_POINT; cp++) {
  const last = runs.at(-1);
  const adjacent = last !== undefined && last[1] === cp - 1;
  let code = newest.codes[cp];
  if (code === NSM) code = adjacent ? last[2] : 0;
  if (adjacent && last[2] === code) last[1] = cp;
  else if (code !== 0) runs.push([cp, cp, code]);
}

const hex = (/** @type {number} */ cp) => `0x${cp.toString(16)}`;
const constants = CLASSES.map(
  ([short, long], i) =>
    `/** \`${short}\`, ${long.replaceAll('_', ' ')}. */\nexport const BIDI_${short} = ${String(i + 1)};`,
).join('\n');

const source = `/**
 * Bidi_Class (UAX #9) for RFC 5893's Bidi rule, generated from Unicode ${newest.version}.
 *
 * GENERATED FILE — do not edit by hand. Regenerate with \`npm run gen:bidi\`.
 *
 * Only the eleven classes RFC 5893 §2 names are stored; any other class is zero.
 */

/** The Unicode version {@link bidiTableCode} describes. */
export const BIDI_UNICODE_VERSION = '${newest.version}';

${constants}

/** The marks, of General_Category Mn or Me, whose class is not NSM but {@link bidiTableCode}'s. */
export const BIDI_OTHER_MARKS: ReadonlySet<number> = /* @__PURE__ */ new Set([${otherMarks.map(hex).join(', ')}]);

/**
 * The characters of another class in a version before the table's: the code point, its class there,
 * and the version that changed it.
 */
export const BIDI_CHANGED: ReadonlyMap<number, readonly [code: number, until: string]> = /* @__PURE__ */ new Map([
${[...changed]
  .sort(([a], [b]) => a - b)
  .map(([cp, c]) => `  [${hex(cp)}, [BIDI_${CLASSES[c.code - 1][0]}, '${c.until}']],`)
  .join('\n')}
]);

${EMITTED_RUNTIME}

${emitTable({ constant: 'BIDI_CLASS', label: 'Bidi_Class, for the classes RFC 5893 names', runs })}
/**
 * \`codePoint\`'s Bidi_Class in the table's version as one of the \`BIDI_*\` constants, or zero when it
 * is a class the Bidi rule does not name. Of a mark whose class is NSM it answers nothing.
 */
export function bidiTableCode(codePoint: number): number {
  return valueAt(BIDI_CLASS, codePoint);
}
`;

const formatted = await prettier.format(source, {
  ...(await prettier.resolveConfig(OUTPUT_PATH)),
  filepath: OUTPUT_PATH,
});
console.log(`Unicode ${newest.version}: ${String(runs.length)} Bidi_Class ranges`);
if (process.argv.includes('--check')) {
  if (readFileSync(OUTPUT_PATH, 'utf8') !== formatted) {
    console.error('src/bidi-tables.ts is not what its generator writes: run `npm run gen:bidi`.');
    process.exit(1);
  }
  console.log('src/bidi-tables.ts is current');
} else {
  writeFileSync(OUTPUT_PATH, formatted);
  console.log(`wrote ${OUTPUT_PATH}`);
}
