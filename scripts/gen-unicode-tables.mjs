#!/usr/bin/env node
/**
 * Generates the two tables a host name's judgement reads of what no runtime answers:
 *
 *   src/bidi-tables.ts            the Bidi_Class values RFC 5893's rule distinguishes
 *   src/normalization-table.ts    the characters new since 15.0 whose normalization matters
 *
 *     npm run gen:unicode      writes them
 *     npm run check:unicode    fails where they are not what this writes
 *
 * It reads the Unicode Character Database as the `@unicode/unicode-*` packages publish it, and the
 * combining classes, which those do not hold, from Unicode's own file in `test/data/`. Nothing is
 * the host's, so its output is the same everywhere. The versions are the packages `package.json`
 * pins, so a new one is added by pinning its package and adding its file of combining classes.
 *
 * **Bidi_Class** is one table for every version, the newest's:
 *
 * - A mark is not stored. Bidi_Class NSM is given to marks alone (General_Category Mn and Me),
 *   which the host answers, so what is stored is the few marks of another class. A mark's place in
 *   the table holds the class of what precedes it.
 * - A character whose class an earlier version had otherwise is listed with that class and the
 *   version that changed it.
 * - A code point the newest version does not assign is stored with the class Unicode gives it until
 *   one does, by its block: what a host of a later version most likely has.
 *
 * A class the rule does not name is zero.
 *
 * **The normalization table** lists, by the version that assigned it, each character with a
 * canonical combining class other than 0, or that a canonical decomposition decomposes or holds: a
 * `normalize` of an older version treats it as no more than a letter.
 *
 * `test/unicodeData.test.ts` holds both to each version's data.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import prettier from 'prettier';
import { EMITTED_RUNTIME, emitTable } from './valued-ranges.mjs';

const MAX_CODE_POINT = 0x10ffff;

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The versions a host name is judged by, the oldest first: those whose data is pinned. */
const VERSIONS = Object.keys(
  JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).devDependencies,
)
  .flatMap((name) => /^@unicode\/unicode-(\d+\.\d+)\.0$/.exec(name)?.[1] ?? [])
  .sort((a, b) => Number(a) - Number(b));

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

const bidiSource = `/**
 * Bidi_Class (UAX #9) for RFC 5893's Bidi rule, generated from Unicode ${newest.version}.
 *
 * GENERATED FILE — do not edit by hand. Regenerate with \`npm run gen:unicode\`.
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

/** The code points with a canonical combining class other than 0, which no version changes. */
const reordered = new Set();
const classFile = `test/data/DerivedCombiningClass-${newest.version}.0.txt`;
for (const line of readFileSync(join(REPO_ROOT, classFile), 'utf8').split('\n')) {
  const match = /^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*(\d+)/.exec(line);
  if (match === null || match[3] === '0') continue;
  const from = Number.parseInt(match[1], 16);
  const to = match[2] === undefined ? from : Number.parseInt(match[2], 16);
  // Between 0 and 230, the class of U+0301, a mark goes before it: what a probe shows.
  for (let cp = from; cp <= to; cp++) reordered.add({ cp, moves: Number(match[3]) < 230 });
}

/** The code points a canonical decomposition decomposes, and those it holds. */
const decomposed = new Set(
  [
    ...(
      await import(
        `@unicode/unicode-${newest.version}.0/Decomposition_Mapping/Canonical/code-points.mjs`
      )
    ).default,
  ].flat(2),
);

const normalized = data.slice(1).flatMap((version, i) => {
  const isNew = (/** @type {number} */ cp) =>
    data[i].unassigned.has(cp) && !version.unassigned.has(cp);
  const marks = [...reordered].filter(({ cp }) => isNew(cp));
  const points = new Set([...marks.map(({ cp }) => cp), ...[...decomposed].filter(isNew)]);
  if (points.size === 0) return [];
  const probe = marks.find(({ moves }) => moves)?.cp;
  if (probe === undefined) throw new Error(`Unicode ${version.version} has no mark to ask by`);
  return [{ version: version.version, probe, points: [...points].sort((a, b) => a - b) }];
});

const normalizationSource = `/**
 * The characters new since Unicode ${data[0].version} whose normalization matters, generated from Unicode
 * ${newest.version}.
 *
 * GENERATED FILE — do not edit by hand. Regenerate with \`npm run gen:unicode\`.
 */

/**
 * By the version that assigned them, the characters that have a canonical combining class other
 * than 0, or that a canonical decomposition decomposes or holds. \`unordered\` is a text that a
 * \`normalize\` of that version or later reorders, and one of an older version leaves.
 *
 * It ends at Unicode ${newest.version}: a runtime with the character properties of a later version over an
 * older \`normalize\` accepts text not in Normalization Form C where it holds a character new since.
 */
export const NORMALIZED_SINCE: readonly {
  readonly version: string;
  readonly unordered: string;
  readonly codePoints: readonly number[];
}[] = [
${normalized
  .map(
    ({ version, probe, points }) =>
      `  { version: '${version}', unordered: '\\u0301\\u{${probe.toString(16)}}', codePoints: [${points.map(hex).join(', ')}] },`,
  )
  .join('\n')}
];
`;

console.log(
  `Unicode ${newest.version}: ${String(runs.length)} Bidi_Class ranges, ` +
    `${String(normalized.reduce((sum, { points }) => sum + points.length, 0))} characters normalized`,
);
for (const [path, source] of [
  ['src/bidi-tables.ts', bidiSource],
  ['src/normalization-table.ts', normalizationSource],
]) {
  const output = join(REPO_ROOT, path);
  const formatted = await prettier.format(source, {
    ...(await prettier.resolveConfig(output)),
    filepath: output,
  });
  if (!process.argv.includes('--check')) {
    writeFileSync(output, formatted);
    console.log(`wrote ${path}`);
  } else if (readFileSync(output, 'utf8') === formatted) {
    console.log(`${path} is current`);
  } else {
    console.error(`${path} is not what its generator writes: run \`npm run gen:unicode\`.`);
    process.exitCode = 1;
  }
}

// A runtime newer than the data must not fail the build, nor pass without a word. GitHub shows the
// line as a warning of the job.
if (!VERSIONS.includes(process.versions.unicode)) {
  console.log(
    `::warning::This Node has Unicode ${process.versions.unicode}, and no package here holds its ` +
      'data, so test/unicodeData.test.ts and test/mixedHost.test.ts skip what they would compare.',
  );
}
