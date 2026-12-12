/**
 * The Unicode version a host name is judged by, which is the runtime's: what it derives, and what
 * it refuses to derive from.
 */

import { hostUnicodeVersion, isNfc, UNICODE_VERSIONS } from '@ltr8/unicode-identifier';
import { NORMALIZED_SINCE } from './normalization-table.js';

/** The oldest Unicode version a host name is judged by. */
export const OLDEST_UNICODE = '15.0';

/** `15.1` as the pair `[15, 1]`, for an ordering. */
function versionParts(version: string): readonly [number, number] {
  const [major = '0', minor = '0'] = version.split('.');
  return [Number(major), Number(minor)];
}

/** Whether Unicode `version` came before Unicode `other`. */
export function isBefore(version: string, other: string): boolean {
  const [major, minor] = versionParts(version);
  const [otherMajor, otherMinor] = versionParts(other);
  return major < otherMajor || (major === otherMajor && minor < otherMinor);
}

/**
 * Whether character data is new enough to judge by. `carried` false is data older than every
 * version the identifier library knows, whose tables answer the joining types and the virama
 * class: a runtime it knows nothing of is not judged by, be it of {@link OLDEST_UNICODE} or later.
 */
export function judgesAt(detected: {
  readonly version: string;
  readonly carried: boolean;
}): boolean {
  return detected.carried && !isBefore(detected.version, OLDEST_UNICODE);
}

/**
 * A mark new in Unicode {@link OLDEST_UNICODE}, after one it is ordered before: a `normalize` of
 * an older version leaves the two as they are.
 */
const NEW_ORDER = '\u0301\u{10EFD}';

let hostJudges: boolean | undefined;

/**
 * Refuses to judge a label beyond ASCII on a runtime whose character data is older than
 * {@link OLDEST_UNICODE}. A runtime may take its character properties and its `normalize` from
 * different data, so each is asked, once, on the first label.
 *
 * @throws Error if the runtime's Unicode data is older than {@link OLDEST_UNICODE}, or than every
 *   version the identifier library carries
 */
export function requireHostUnicode(): void {
  hostJudges ??= judgesAt(hostUnicodeVersion()) && !isNfc(NEW_ORDER);
  if (!hostJudges) {
    throw new Error(
      `this host's Unicode data is older than Unicode ${OLDEST_UNICODE}, or than every version ` +
        '@ltr8/unicode-identifier carries, so a label beyond ASCII is not judged here',
    );
  }
}

let unnormalized: ReadonlySet<number> | undefined;

/**
 * Whether `normalize` here knows how `codePoint` is ordered and composed, if it is. One of an older
 * version than the runtime's character properties, which JavaScriptCore has where it is newer than
 * the system it runs on, leaves such a character as it is, and would pass text that is not in
 * Normalization Form C. The character is then judged as one the runtime does not assign, so a name
 * without one is judged as on any other runtime.
 */
export function isNormalizedHere(codePoint: number): boolean {
  unnormalized ??= new Set(
    NORMALIZED_SINCE.flatMap(({ unordered, codePoints }) => (isNfc(unordered) ? codePoints : [])),
  );
  return !unnormalized.has(codePoint);
}

/**
 * The Unicode version a host name is judged by here, as `17.0`: the runtime's, as its character
 * properties have it. A runtime newer than every version the installed `@ltr8/unicode-identifier`
 * knows is judged by its own data too, and this answers the newest of those versions.
 *
 * @throws Error where no host name beyond ASCII is judged: if the runtime's Unicode data is older
 *   than 15.0, or than every version that library carries
 */
export function idnaUnicodeVersion(): string {
  requireHostUnicode();
  return hostUnicodeVersion().version;
}

const UNASSIGNED = /^\p{Cn}$/u;

/** Why an unassigned code point is refused, as the end of a sentence naming it. */
export function unassignedHere(codePoint: number): string {
  if (!UNASSIGNED.test(String.fromCodePoint(codePoint))) {
    return "is of a later Unicode than this host's `normalize`, which cannot order or compose it";
  }
  const { version } = hostUnicodeVersion();
  // The identifier library answers a runtime newer than its data as the newest of it.
  const later = version === UNICODE_VERSIONS.at(-1) ? ' or later' : '';
  return `is not assigned in this host's character data, of Unicode ${version}${later}`;
}
