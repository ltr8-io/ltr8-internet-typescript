/**
 * The format of mailboxes: it reads one as `Mailbox` describes it, under options that widen what
 * one may be, and writes it as its text. Where `allowDotAtomDomain` is set the text's length is
 * judged first, `minLength` and then `maxLength`, before any of it is read; without it RFC 5321
 * bounds both sides, and no length is judged.
 */

import {
  MailboxConstraintError,
  type MailboxConstraint,
  type MailboxSyntaxReason,
} from './errors.js';
import {
  flagOption,
  moved,
  optionsOf,
  readsOf,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  type Mode,
} from './format.js';
import {
  isOfLengths,
  lengthRefusal,
  lengthViolations,
  MAILBOX_LENGTHS,
  settledLengths,
  type Lengths,
} from './length.js';
import { mailboxSyntaxError, scan, type Mailbox } from './mailbox.js';

/**
 * Makes the value of a mailbox a read admits, from the range of the text it spans and the index
 * of its `@`: its local part is `[from, at)` and its domain `(at, to)`. Called once for a text
 * admitted, and never for one refused; it must not answer `null` or `undefined`.
 */
export type MailboxValue<T> = (text: string, from: number, to: number, at: number) => T;

/**
 * What a read of a {@link MailboxFormat} throws in place of a text it refuses. Each method is
 * handed the very text the read was given and the range, then the format, then why and its
 * figures, and answers the error to throw. No method has a default.
 */
export interface MailboxReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is no mailbox under the options, for `reason` at
   * `index`, an index into `text`; `undefined` where the reason names no place
   * (`LOCAL_PART_TOO_LONG`, `DOMAIN_TOO_LONG`).
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: MailboxFormat,
    reason: MailboxSyntaxReason,
    index: number | undefined,
  ): Error;
  /**
   * The error for a text whose length, `count` code points, breaks `constraint`, the option
   * `bound`. The count is made only once the read has refused.
   */
  length(
    text: string,
    from: number,
    to: number,
    format: MailboxFormat,
    constraint: MailboxConstraint,
    count: number,
    bound: number,
  ): Error;
}

/**
 * What a write of a {@link MailboxFormat} throws in place of what it refuses. `syntax` is handed
 * the text written, the caller's own or the mailbox's, which is its text; `length` is handed no
 * text, which may be large, but the count and the bound.
 */
export interface MailboxWriteRefusal {
  syntax(
    text: string,
    format: MailboxFormat,
    reason: MailboxSyntaxReason,
    index: number | undefined,
  ): Error;
  length(format: MailboxFormat, constraint: MailboxConstraint, count: number, bound: number): Error;
}

/**
 * The refusal a format reads with where it is given none: a `MailboxSyntaxError`, the domain's own
 * refusal its cause where the domain is no host name, found again from the range it is handed, or
 * a {@link MailboxConstraintError} with the bound and the count, holding nothing of the text.
 */
export const MAILBOX_READ_REFUSAL: MailboxReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    format: MailboxFormat,
    reason: MailboxSyntaxReason,
    index: number | undefined,
  ) =>
    mailboxSyntaxError(
      sliced(text, from, to),
      reason,
      index,
      format.options.allowDotAtomDomain,
      format.options.allowInternationalized,
    ),
  length: (
    _text: string,
    _from: number,
    _to: number,
    _format: MailboxFormat,
    constraint: MailboxConstraint,
    count: number,
    bound: number,
  ) => new MailboxConstraintError(constraint, bound, count),
});

/** The refusal a format writes with where it is given none, holding nothing of the value. */
export const MAILBOX_WRITE_REFUSAL: MailboxWriteRefusal = Object.freeze({
  syntax: (
    text: string,
    format: MailboxFormat,
    reason: MailboxSyntaxReason,
    index: number | undefined,
  ) =>
    mailboxSyntaxError(
      text,
      reason,
      index,
      format.options.allowDotAtomDomain,
      format.options.allowInternationalized,
    ),
  length: (_format: MailboxFormat, constraint: MailboxConstraint, count: number, bound: number) =>
    new MailboxConstraintError(constraint, bound, count),
});

/**
 * The options of a format of mailboxes, each at its default where it is left out. The two flags
 * widen what is read; the two lengths are admitted with `allowDotAtomDomain` alone.
 */
export interface MailboxFormatOptions {
  /**
   * The least length of a text admitted, in code points of the text as it is written: an integer
   * of 0 or more and no more than {@link maxLength}. Default 0.
   */
  readonly minLength?: number;
  /**
   * The greatest length of a text admitted, in code points of the text as it is written: an
   * integer of 1 to 8,192. Default 1,024. Both figures are the library's own and no standard's.
   * A lone surrogate counts one, as a surrogate pair does.
   */
  readonly maxLength?: number;
  /**
   * Whether the domain may be any `dot-atom-text`, as RFC 5322 section 3.4.1's `addr-spec`
   * writes it, where a host name is otherwise required, and neither side is held to the length RFC
   * 5321 gives it, the whole text being held to {@link maxLength}; false by default.
   */
  readonly allowDotAtomDomain?: boolean;
  /**
   * Whether a mailbox may be internationalized (RFC 6531): `atext` also any character beyond
   * US-ASCII but a surrogate standing alone, and a host-name domain's labels U-labels as well as
   * A-labels; false by default.
   */
  readonly allowInternationalized?: boolean;
  /** What a read throws in place of a text it refuses. Default {@link MAILBOX_READ_REFUSAL}. */
  readonly readRefusal?: MailboxReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link MAILBOX_WRITE_REFUSAL}. */
  readonly writeRefusal?: MailboxWriteRefusal;
}

/**
 * The options a format holds, frozen: each in force. Without `allowDotAtomDomain` no length is
 * judged, but RFC 5321's bounds on the two sides keep every mailbox read within 318 code points,
 * so `minLength` 0 and `maxLength` 1,024 hold there too.
 */
export interface ResolvedMailboxFormatOptions {
  readonly minLength: number;
  readonly maxLength: number;
  readonly allowDotAtomDomain: boolean;
  readonly allowInternationalized: boolean;
}

/**
 * Reads a mailbox and writes it: made by {@link mailboxFormat}. It is frozen, holds no state of a
 * read, and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given. A mailbox is its text as written, so `read` and `readString`
 * answer the same text, branded and plain. A write answers the mailbox's text.
 */
export interface MailboxFormat {
  /** The options the format holds. */
  readonly options: ResolvedMailboxFormatOptions;
  /**
   * The mailbox the text over `[from, to)` is, as written.
   *
   * @throws what the format's read refusal answers, by default a `MailboxSyntaxError` or a
   *   `MailboxConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => Mailbox;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => Mailbox | undefined;
  /** What `value` makes of the range and the `@`, where {@link read} would read it. */
  readonly readValue: <T>(text: string, value: MailboxValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: MailboxValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a mailbox: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The mailbox's text, where the format reads it: a mailbox read under wider options may be
   * refused, as its text would be.
   *
   * @throws what the format's write refusal answers
   * @throws TypeError if `mailbox` is not a `Mailbox` under any options
   */
  readonly write: (mailbox: Mailbox) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the mailbox. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (mailbox: Mailbox) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** The most code points a mailbox holds under any options. */
const MOST = MAILBOX_LENGTHS.most;

/** `mailbox`, which must be a mailbox as a read answers one. */
function checkedMailbox(mailbox: Mailbox): Mailbox {
  if (!isMailboxValue(mailbox)) {
    throw new TypeError('mailbox must be a Mailbox');
  }
  return mailbox;
}

/** Whether `mailbox` is a mailbox under the widest options, as every `Mailbox` is. */
export function isMailboxValue(mailbox: unknown): mailbox is Mailbox {
  return (
    typeof mailbox === 'string' &&
    isOfLengths(mailbox, 0, mailbox.length, { minLength: 0, maxLength: MOST }) &&
    typeof scan(mailbox, true, true) === 'number'
  );
}

const METHODS = ['syntax', 'length'] as const;

/**
 * A format of mailboxes under options that widen what one may be. With no option set it reads RFC
 * 5321's mailbox, as {@link STANDARD_MAILBOX_FORMAT} does.
 *
 * @throws RangeError if a length is out of its range, `minLength` is above `maxLength`, given or by
 *   default, or either is given without `allowDotAtomDomain`, where the standards bound both sides
 * @throws TypeError if `options` is not an object, an option is not of its type, or a refusal is
 *   not an object whose every method is a function
 */
export function mailboxFormat(options: MailboxFormatOptions = {}): MailboxFormat {
  options = optionsOf(options, [
    'allowDotAtomDomain',
    'allowInternationalized',
    'minLength',
    'maxLength',
    'readRefusal',
    'writeRefusal',
  ]);
  const allowDotAtomDomain = flagOption(options.allowDotAtomDomain, 'allowDotAtomDomain', false);
  const allowInternationalized = flagOption(
    options.allowInternationalized,
    'allowInternationalized',
    false,
  );
  const firstLength = lengthViolations(options, MAILBOX_LENGTHS)[0];
  if (firstLength !== undefined) {
    throw new RangeError(firstLength.message);
  }
  if (!allowDotAtomDomain) {
    for (const option of ['minLength', 'maxLength'] as const) {
      if (options[option] !== undefined) {
        throw new RangeError(
          `${option} is set without allowDotAtomDomain, and a mailbox is then bounded by RFC 5321`,
        );
      }
    }
  }
  const lengths = settledLengths(options, MAILBOX_LENGTHS);
  /** The lengths judged: none where RFC 5321 bounds the sides. */
  const judgedLengths: Lengths | undefined = allowDotAtomDomain ? lengths : undefined;
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    METHODS,
    MAILBOX_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    METHODS,
    MAILBOX_WRITE_REFUSAL,
  );

  /** The index of the `@` in the range, or the refusal thrown, or {@link REFUSED}. */
  function judged(text: string, from: number, to: number, mode: Mode): number | typeof REFUSED {
    if (judgedLengths !== undefined) {
      if (mode === 'quiet') {
        if (!isOfLengths(text, from, to, judgedLengths)) return REFUSED;
      } else {
        const length = lengthRefusal(text, from, to, judgedLengths);
        if (length !== undefined) {
          const { constraint, count, bound } = length;
          throw mode === 'read'
            ? readRefusal.length(text, from, to, format, constraint, count, bound)
            : writeRefusal.length(format, constraint, count, bound);
        }
      }
    }
    const scanned = scan(sliced(text, from, to), allowDotAtomDomain, allowInternationalized);
    if (typeof scanned === 'number') return from + scanned;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.syntax(text, from, to, format, scanned.reason, moved(scanned.index, from))
      : writeRefusal.syntax(text, format, scanned.reason, scanned.index);
  }

  const reads = readsOf(
    judged,
    (_at, text, from, to) => sliced(text, from, to) as Mailbox,
    (value, at, text, from, to) => (value as MailboxValue<unknown>)(text, from, to, at),
  );

  const format: MailboxFormat = Object.freeze({
    options: Object.freeze({ ...lengths, allowDotAtomDomain, allowInternationalized }),
    ...(reads as Pick<
      MailboxFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(mailbox: Mailbox): string {
      judged(checkedMailbox(mailbox), 0, mailbox.length, 'write');
      return mailbox;
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(mailbox: Mailbox): boolean {
      return isMailboxValue(mailbox) && judged(mailbox, 0, mailbox.length, 'quiet') !== REFUSED;
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of RFC 5321's mailbox: no option set, and the library's refusals. */
export const STANDARD_MAILBOX_FORMAT: MailboxFormat = mailboxFormat();
