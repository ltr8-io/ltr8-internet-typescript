/**
 * The Unicode version a host name is judged by, which is the runtime's: what it derives, and what
 * it refuses to derive from.
 */

import { describeHostUnicode, hostUnicodeVersion, isNfc } from '@ltr8/unicode-identifier';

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
 * Whether character data of `version` is new enough to judge by, `carried` false meaning data
 * older than every version the identifier library knows. That library answers the joining data too,
 * so a version it does not know is not judged by, whatever it is.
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
const NEW_ORDER = '́\u{10EFD}';

let hostJudges: boolean | undefined;

/**
 * Refuses to judge a label beyond ASCII on a runtime whose character data is older than
 * {@link OLDEST_UNICODE}. A runtime may take its character properties and its `normalize` from
 * different data, so each is asked, once, on the first label.
 *
 * @throws Error if the runtime's Unicode data is older than {@link OLDEST_UNICODE}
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

/**
 * The Unicode version a host name is judged by here, as `17.0`: the runtime's, as its character
 * properties have it. On a runtime newer than every version `@ltr8/unicode-identifier` knows it is
 * the newest of those, while the names are judged by the runtime's own data all the same.
 *
 * @throws Error if the runtime's Unicode data is older than the oldest version supported, where no
 *   host name beyond ASCII is judged
 */
export function idnaUnicodeVersion(): string {
  requireHostUnicode();
  return hostUnicodeVersion().version;
}

/** Why an unassigned code point is refused, as the end of a sentence naming it. */
export function unassignedHere(): string {
  return `is not assigned in ${describeHostUnicode()}, the version of this host's character data`;
}
