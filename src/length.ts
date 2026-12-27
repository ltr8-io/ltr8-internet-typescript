import {
  codePointLength,
  isLongerThanCodePoints,
  isShorterThanCodePoints,
} from '@ltr8/unicode-units';
import type { OptionViolation } from './addressFormat.js';

/** The lengths of a text a format is given, each of which may be left out. */
export interface LengthOptions {
  readonly minLength?: number;
  readonly maxLength?: number;
}

/**
 * The lengths a format admits a text of, as they are settled: code points of it as written,
 * `minLength` 0 where it is unset.
 */
export interface Lengths {
  readonly minLength: number;
  readonly maxLength: number;
}

/**
 * The option on a text's length that refuses one, in the order they are judged.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type LengthConstraint = 'MIN_LENGTH' | 'MAX_LENGTH';

/** What a format admits as its `maxLength`, and the one it has where it is given none. */
export interface LengthRange {
  readonly least: number;
  readonly usual: number;
  readonly most: number;
}

/** A reference's and a URI Template's, of which the empty text is each one. */
export const REFERENCE_LENGTHS: LengthRange = Object.freeze({
  least: 0,
  usual: 8192,
  most: 65_536,
});

/** A mailbox's under `allowDotAtomDomain`, where no standard bounds it. */
export const MAILBOX_LENGTHS: LengthRange = Object.freeze({ least: 1, usual: 1024, most: 8192 });

/**
 * The lengths no format is made with: `minLength` out of its range, `maxLength` out of its own, and
 * a least above the greatest, given or by default, where each is in range.
 *
 * @throws TypeError if a length is given and is not a number
 */
export function lengthViolations(
  options: LengthOptions,
  range: LengthRange,
): OptionViolation<keyof LengthOptions>[] {
  const found: OptionViolation<keyof LengthOptions>[] = [];
  const judge = (option: keyof LengthOptions, least: number): void => {
    const length: unknown = options[option];
    if (length === undefined) return;
    if (typeof length !== 'number') {
      throw new TypeError(`${option} must be a number`);
    }
    if (!(Number.isInteger(length) && length >= least && length <= range.most)) {
      found.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option,
          message: `${option} must be an integer of ${String(least)} to ${String(range.most)}`,
        }),
      );
    }
  };
  judge('minLength', 0);
  judge('maxLength', range.least);
  const { minLength, maxLength = range.usual } = options;
  if (found.length === 0 && minLength !== undefined && minLength > maxLength) {
    found.push(
      Object.freeze({
        rule: 'CONFLICT',
        option: 'minLength',
        other: 'maxLength',
        message: `minLength, ${String(minLength)}, is above maxLength, ${String(maxLength)}, and no text is of both`,
      }),
    );
  }
  return found;
}

/** The lengths of options that {@link lengthViolations} finds nothing in, each stated. */
export function settledLengths(
  { minLength, maxLength }: LengthOptions,
  { usual }: LengthRange,
): Lengths {
  // Adding 0 makes a length written -0 the zero every other is.
  return { minLength: (minLength ?? 0) + 0, maxLength: (maxLength ?? usual) + 0 };
}

/**
 * A text's length refused: the constraint, the text's length in code points, and the figure the
 * text was held to.
 */
export interface LengthRefusal {
  readonly constraint: LengthConstraint;
  readonly count: number;
  readonly bound: number;
}

/**
 * The first length `[from, to)` of `text` is not of, or `undefined`. The text is read no further
 * than the bound until it is refused, and then it is counted whole.
 */
export function lengthRefusal(
  text: string,
  from: number,
  to: number,
  { minLength, maxLength }: Lengths,
): LengthRefusal | undefined {
  if (isShorterThanCodePoints(text, from, to, minLength)) {
    return { constraint: 'MIN_LENGTH', count: codePointLength(text, from, to), bound: minLength };
  }
  return isLongerThanCodePoints(text, from, to, maxLength)
    ? { constraint: 'MAX_LENGTH', count: codePointLength(text, from, to), bound: maxLength }
    : undefined;
}

/** Whether `[from, to)` of `text` is of the lengths: no count is made. */
export function isOfLengths(text: string, from: number, to: number, lengths: Lengths): boolean {
  return (
    !isShorterThanCodePoints(text, from, to, lengths.minLength) &&
    !isLongerThanCodePoints(text, from, to, lengths.maxLength)
  );
}

/** What a text refused for a length is, in words, after the text itself. */
export function brokenLengthText(
  constraint: LengthConstraint,
  bound: number | undefined,
  count?: number,
): string {
  const said =
    constraint === 'MIN_LENGTH' ? 'is shorter than minLength' : 'is longer than maxLength';
  const held = bound === undefined ? said : `${said}, ${String(bound)} code points`;
  return count === undefined ? held : `${held}: it is ${String(count)}`;
}
