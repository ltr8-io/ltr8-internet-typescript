/**
 * The format of host names: it reads a name as `HostName` describes one, judges it against
 * `allowIdn`, and writes it as its canonical text, its U-labels with ASCII's letters lowercase.
 */

import {
  HostNameConstraintError,
  HostSyntaxError,
  type HostNameConstraint,
  type HostSyntaxReason,
} from './errors.js';
import { isRefusal, judgeHostName, type HostName } from './hostName.js';
import {
  flagOption,
  isAsciiText,
  moved,
  movedDetail,
  optionsOf,
  readsOf,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  type Mode,
} from './format.js';

/**
 * Makes the value of a host name a read admits, from the range of the text it spans and its kind.
 * Where `idn` is false every label is letters, digits and hyphens, and the name's canonical text
 * is the range with ASCII's letters lowercase; where it is true a label is a U-label or an A-label.
 * Given at the read, it is called once, after the text and the options are judged, and never for
 * a text refused. It must not answer `null` or `undefined`.
 */
export type HostNameValue<T> = (text: string, from: number, to: number, idn: boolean) => T;

/**
 * What a read of a {@link HostNameFormat} throws in place of a text it refuses. Each method is
 * handed the very text the read was given and the range, then the format, then why, and answers
 * the error to throw. It is called only where a read refuses. No method has a default: a caller
 * that answers some kinds as the library does spreads {@link HOST_NAME_READ_REFUSAL}.
 */
export interface HostNameReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is not a host name, for `reason` at `index`, an
   * index into `text`; `undefined` where the reason names no place (`NAME_TOO_LONG`).
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: HostNameFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ): Error;
  /** The error for `[from, to)` of `text`, a host name, which breaks `constraint`. */
  constraint(
    text: string,
    from: number,
    to: number,
    format: HostNameFormat,
    constraint: HostNameConstraint,
  ): Error;
}

/**
 * What a write of a {@link HostNameFormat} throws in place of what it refuses. It is handed text,
 * never the value: the caller's own text of a `writeString`, and of a write of a name the name's
 * canonical text, which the name is.
 */
export interface HostNameWriteRefusal {
  /** The error for `text`, written as given, which the read refuses for `reason` at `index`. */
  syntax(
    text: string,
    format: HostNameFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ): Error;
  /** The error for `text`, a host name, which breaks `constraint`. */
  constraint(text: string, format: HostNameFormat, constraint: HostNameConstraint): Error;
}

/**
 * The error of a host name's syntax refusal of `range`: the reason and index handed, and the
 * detail and IDNA2008 violation the judgement of the range gives, which hold nothing of it.
 */
export function hostNameSyntaxError(
  range: string,
  reason: HostSyntaxReason,
  index: number | undefined,
  from = 0,
): HostSyntaxError {
  const judged = judgeHostName(range);
  const fault = isRefusal(judged) && judged.reason === reason ? judged : undefined;
  return new HostSyntaxError(
    'a host name',
    reason,
    index,
    fault === undefined ? 'is not a host name' : movedDetail(fault.detail, from),
    fault?.idnaViolation,
  );
}

/**
 * The refusal a format reads with where it is given none: a {@link HostSyntaxError}, its detail
 * and IDNA2008 violation found again from the range it is handed, or a
 * {@link HostNameConstraintError}, holding nothing of the text. The detail names a label by its
 * index in the text, as the error's index is.
 */
export const HOST_NAME_READ_REFUSAL: HostNameReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    _format: HostNameFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ) => hostNameSyntaxError(sliced(text, from, to), reason, index, from),
  constraint: (
    _text: string,
    _from: number,
    _to: number,
    _format: HostNameFormat,
    constraint: HostNameConstraint,
  ) => new HostNameConstraintError(constraint),
});

/** The refusal a format writes with where it is given none, holding nothing of the value. */
export const HOST_NAME_WRITE_REFUSAL: HostNameWriteRefusal = Object.freeze({
  syntax: (
    text: string,
    _format: HostNameFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ) => hostNameSyntaxError(text, reason, index),
  constraint: (_text: string, _format: HostNameFormat, constraint: HostNameConstraint) =>
    new HostNameConstraintError(constraint),
});

/** The options of a format of host names, each at its default where it is left out. */
export interface HostNameFormatOptions {
  /**
   * Whether a name may hold an internationalized label, written as a U-label or an A-label
   * alike; true, the default, admits one.
   */
  readonly allowIdn?: boolean;
  /** What a read throws in place of a text it refuses. Default {@link HOST_NAME_READ_REFUSAL}. */
  readonly readRefusal?: HostNameReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link HOST_NAME_WRITE_REFUSAL}. */
  readonly writeRefusal?: HostNameWriteRefusal;
}

/** The options a format holds, frozen: each in force. */
export interface ResolvedHostNameFormatOptions {
  readonly allowIdn: boolean;
}

/**
 * Reads a host name and writes it: made by {@link hostNameFormat}. It is frozen, holds no state of
 * a read, and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given, counted from its start. `read` answers the name, its canonical
 * text, so every spelling of one name reads to one value; `readString` answers the text as given.
 * They coincide where the text is already the name's canonical text. A write of a name answers its
 * canonical text; `writeString` writes a text as given, the A-label form among them.
 */
export interface HostNameFormat {
  /** The options the format holds. */
  readonly options: ResolvedHostNameFormatOptions;
  /**
   * The host name the text over `[from, to)` spells, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default a `HostSyntaxError` or a
   *   `HostNameConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   * @throws Error if a label is beyond ASCII and the runtime's Unicode data is too old to judge it
   */
  readonly read: (text: string, from?: number, to?: number) => HostName;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => HostName | undefined;
  /** What `value` makes of the range and kind of the name, where {@link read} would read it. */
  readonly readValue: <T>(text: string, value: HostNameValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: HostNameValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a name: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The name's canonical text, which it is, where the options admit it.
   *
   * @throws what the write refusal's `constraint` answers
   * @throws TypeError if `name` is not a `HostName`: a string that is no name's canonical text
   */
  readonly write: (name: HostName) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the name. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (name: HostName) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

const METHODS = ['syntax', 'constraint'] as const;

/** Whether `name` is a host name's canonical text, as a `HostName` is. */
export function isHostNameValue(name: unknown): name is HostName {
  if (typeof name !== 'string') return false;
  const judged = judgeHostName(name);
  return !isRefusal(judged) && judged.unicode === name;
}

/**
 * A format of host names that may refuse an internationalized one. With no option it reads every
 * host name, as {@link STANDARD_HOST_NAME_FORMAT} does. No combination of options is incoherent.
 *
 * @throws TypeError if `options` is not an object, `allowIdn` is not a boolean, or a refusal is not
 *   an object whose every method is a function
 */
export function hostNameFormat(options: HostNameFormatOptions = {}): HostNameFormat {
  options = optionsOf(options, ['allowIdn', 'readRefusal', 'writeRefusal']);
  const allowIdn = flagOption(options.allowIdn, 'allowIdn', true);
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    METHODS,
    HOST_NAME_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    METHODS,
    HOST_NAME_WRITE_REFUSAL,
  );

  /** The name's canonical text and kind, or the refusal thrown, or {@link REFUSED}. */
  function judged(
    text: string,
    from: number,
    to: number,
    mode: Mode,
  ): { readonly unicode: string; readonly idn: boolean } | typeof REFUSED {
    const name = judgeHostName(sliced(text, from, to));
    if (isRefusal(name)) {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(text, from, to, format, name.reason, moved(name.index, from))
        : writeRefusal.syntax(text, format, name.reason, name.index);
    }
    if (allowIdn || !name.idn) return name;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.constraint(text, from, to, format, 'ALLOW_IDN')
      : writeRefusal.constraint(text, format, 'ALLOW_IDN');
  }

  function checkedName(name: HostName): HostName {
    if (!isHostNameValue(name)) {
      throw new TypeError('name must be a HostName');
    }
    return name;
  }

  const reads = readsOf(
    judged,
    (name) => name.unicode as HostName,
    (value, name, text, from, to) => (value as HostNameValue<unknown>)(text, from, to, name.idn),
  );

  const format: HostNameFormat = Object.freeze({
    options: Object.freeze({ allowIdn }),
    ...(reads as Pick<
      HostNameFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(name: HostName): string {
      checkedName(name);
      if (!allowIdn && !isAsciiText(name)) {
        throw writeRefusal.constraint(name, format, 'ALLOW_IDN');
      }
      return name;
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(name: HostName): boolean {
      return isHostNameValue(name) && (allowIdn || isAsciiText(name));
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of every host name: no option set, and the library's refusals. */
export const STANDARD_HOST_NAME_FORMAT: HostNameFormat = hostNameFormat();
