import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NORMALIZED_SINCE } from '../src/normalization-table.js';
import type * as Library from '../src/index.js';
import { refusalOf, type Refused } from './support.js';
import {
  combiningClasses,
  failures,
  HOST,
  HOST_IS_KNOWN,
  pointsOf,
  VERSIONS,
} from './unicodeData.js';

/**
 * A runtime whose `normalize` and case mappings are of an older Unicode than its character
 * properties, as JavaScriptCore's are where it is newer than its system. This runtime is made one:
 * each is asked of the runs of a text between the characters the older version does not assign,
 * which is what a version makes of a character it does not know.
 */
const OLDER = HOST_IS_KNOWN ? VERSIONS.slice(0, VERSIONS.indexOf(HOST)) : [];

const before = (version: string, other: string): boolean => Number(version) < Number(other);

function holdTo(isUnknown: (codePoint: number) => boolean): void {
  const prototype = String.prototype;
  for (const name of ['normalize', 'toLowerCase', 'toUpperCase'] as const) {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on a string below
    const host: (this: string, form?: string) => string = prototype[name];
    vi.spyOn(prototype, name).mockImplementation(function (this: string, form?: string) {
      let out = '';
      let run = '';
      for (const character of this) {
        if (isUnknown(character.codePointAt(0) ?? 0)) {
          out += host.call(run, form) + character;
          run = '';
        } else {
          run += character;
        }
      }
      return out + host.call(run, form);
    });
  }
}

/** Numbers from 0, below the bound given, the same in every run. */
function sequence(): (bound: number) => number {
  let state = 1;
  return (bound) => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return Math.floor((state / 2 ** 32) * bound);
  };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe.each(OLDER)(`properties of Unicode ${HOST} over a normalize of Unicode %s`, (older) => {
  /** The characters such a `normalize` does not know, and would order or compose. */
  const unknown = new Set(
    NORMALIZED_SINCE.filter(
      ({ version }) => before(older, version) && !before(HOST, version),
    ).flatMap(({ codePoints }) => codePoints),
  );
  /** Names of characters unknown, or new, or of marks and letters every version has. */
  const pools: readonly (readonly number[])[] = [
    [...unknown],
    [0x61, 0x2d, 0xe9, 0x65, 0x4f8b, 0x5d0, 0x628, 0x200c, 0x378],
    [0x301, 0x307, 0x316, 0x323, 0x94d, 0x93c],
    NORMALIZED_SINCE.flatMap(({ codePoints }) => codePoints),
  ].filter((pool) => pool.length > 0);
  const next = sequence();
  const names = Array.from({ length: 20_000 }, () =>
    Array.from({ length: 1 + next(5) }, () => {
      const pool = pools[next(pools.length)] ?? [];
      return pool[next(pool.length)] ?? 0;
    }),
  );

  let whole: typeof Library;
  let mixed: typeof Library;
  /** What this runtime, all of one version, answers of `names`. */
  let answers: readonly (Refused | undefined)[];

  beforeEach(async () => {
    whole = await import('../src/index.js');
    const { STANDARD_HOST_NAME_FORMAT } = whole;
    answers = names.map((points) =>
      refusalOf(STANDARD_HOST_NAME_FORMAT, String.fromCodePoint(...points)),
    );
    vi.resetModules();
    holdTo(await pointsOf(older, 'General_Category/Unassigned'));
    mixed = await import('../src/index.js');
  });

  it('judges each code point as a runtime of one version does, but for those unknown', () => {
    expect(
      failures(
        (cp) =>
          mixed.idnaProperty(cp) === (unknown.has(cp) ? 'UNASSIGNED' : whole.idnaProperty(cp)),
      ),
    ).toEqual([]);
  });

  it('refuses a name for a character unknown, and judges every other as that runtime does', () => {
    let refused = 0;
    let read = 0;
    for (const [i, points] of names.entries()) {
      const name = String.fromCodePoint(...points);
      if (points.some((cp) => unknown.has(cp))) {
        expect(mixed.STANDARD_HOST_NAME_FORMAT.isValid(name), JSON.stringify(points)).toBe(false);
        refused++;
      } else {
        expect(refusalOf(mixed.STANDARD_HOST_NAME_FORMAT, name), JSON.stringify(points)).toEqual(
          answers[i],
        );
        if (answers[i] === undefined) read++;
      }
    }
    expect(read).toBeGreaterThan(100);
    expect(refused > 100).toBe(unknown.size > 0);
  });

  /** Names a `normalize` of the version before that given passes, or whose case it does not know. */
  const NAMES: readonly (readonly [string, string, Library.HostSyntaxReason, number])[] = [
    ['16.0', '\u{105D2}\u0307.example', 'CHARACTER_NOT_PERMITTED', 0],
    ['16.0', 'a\u{113CE}', 'CHARACTER_NOT_PERMITTED', 1],
    // A mark of the version is no mark here, as where no property has it.
    ['16.0', '\u0897b', 'CHARACTER_NOT_PERMITTED', 0],
    ['17.0', 'b\u1ACF\u0316.example', 'CHARACTER_NOT_PERMITTED', 1],
    ['17.0', '\u1ACFb', 'CHARACTER_NOT_PERMITTED', 0],
    // Capitals and a letter with a compatibility decomposition, which the properties refuse.
    ['17.0', 'a\uA7CE', 'CHARACTER_NOT_PERMITTED', 1],
    ['17.0', 'a\u{16EA0}', 'CHARACTER_NOT_PERMITTED', 1],
    ['17.0', 'a\uA7F1', 'CHARACTER_NOT_PERMITTED', 1],
  ];

  it('refuses what only a newer normalize or case mapping would show', () => {
    for (const [version, name, reason, index] of NAMES) {
      if (!before(older, version) || before(HOST, version)) continue;
      expect(refusalOf(mixed.STANDARD_HOST_NAME_FORMAT, name), name).toMatchObject({
        reason,
        index,
      });
    }
    expect(mixed.STANDARD_HOST_NAME_FORMAT.read('xn--bcher-kva.example')).toBe(
      'b\u00FCcher.example',
    );
  });

  it('says which of the two does not know a character', () => {
    const [first] = unknown;
    expect(mixed.idnaCharacterViolation('a\u0378')?.message).toContain('is not assigned in');
    if (first === undefined) return;
    expect(mixed.idnaCharacterViolation(`a${String.fromCodePoint(first)}`)).toMatchObject({
      rule: 'UNASSIGNED_CHARACTER',
      message: expect.stringContaining("than this host's `normalize`") as string,
    });
  });

  it('joins nothing across a character unknown', () => {
    // U+0897, a mark that is transparent to joining, and U+113D0, a virama, both new in 16.0.
    for (const [mark, label] of [
      [0x897, '\u0628\u0897\u200C\u0628'],
      [0x113d0, '\u{113D0}\u200D'],
    ] as const) {
      expect(whole.idnaPermitted(label, 2)).toBe(!before(HOST, '16.0'));
      expect(mixed.idnaPermitted(label, 2)).toBe(!before(HOST, '16.0') && !unknown.has(mark));
    }
  });
});

describe.skipIf(!HOST_IS_KNOWN)('the characters whose normalization matters', () => {
  it(`are those normalize of Unicode ${HOST} orders, decomposes or composes`, async () => {
    const isOld = await pointsOf(VERSIONS[0] ?? '', 'General_Category/Unassigned');
    const isUnassigned = await pointsOf(HOST, 'General_Category/Unassigned');
    const listed = new Set(NORMALIZED_SINCE.flatMap(({ codePoints }) => codePoints));
    const classes = combiningClasses();
    const held = new Set<number>();
    for (let cp = 0; cp <= 0x10ffff; cp++) {
      const character = String.fromCodePoint(cp);
      const parts = character.normalize('NFD');
      if (parts !== character) for (const part of parts) held.add(part.codePointAt(0) ?? 0).add(cp);
    }
    const isNew = (cp: number): boolean => isOld(cp) && !isUnassigned(cp);
    expect(
      failures((cp) => !isNew(cp) || listed.has(cp) === (classes[cp] !== 0 || held.has(cp))),
    ).toEqual([]);
    // The runtime's own order agrees with the file of classes: 1 to 229 go before U+0301, of 230,
    // and 221 and above go after U+0316, of 220.
    expect(
      failures((cp) => {
        if (!isNew(cp) || held.has(cp)) return true;
        const mark = String.fromCodePoint(cp);
        const moves =
          `\u0301${mark}`.normalize('NFC') !== `\u0301${mark}` ||
          `${mark}\u0316`.normalize('NFC') !== `${mark}\u0316`;
        return moves === (classes[cp] !== 0);
      }),
    ).toEqual([]);
  });

  it('are asked for by a text that version and no older one reorders', () => {
    for (const { version, unordered } of NORMALIZED_SINCE) {
      expect(unordered.normalize('NFC') !== unordered, version).toBe(!before(HOST, version));
    }
  });
});
