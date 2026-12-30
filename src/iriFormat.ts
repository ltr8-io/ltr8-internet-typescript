/**
 * The format of URI and IRI references: it reads one under one grammar, `IRI` by default or
 * `URI`, judges it against the options, and writes it as its text. The text's length is judged
 * first, `minLength` and then `maxLength`, before any of it is read, so a text refused for it may be
 * a reference or not. The text is then read, `refuseRelative` refusing one with no scheme and
 * `refuseFragment` one with a fragment, an empty one included, each as syntax in its place among
 * the grammar's reasons. The reference read must then have a scheme of `schemes` where that list is
 * given, so a reference with no scheme is outside every list. A scheme is compared without ASCII
 * case, as RFC 3986 section 3.1 compares one.
 */

import type { OptionViolation } from './addressFormat.js';
import {
  IriConstraintError,
  IriSyntaxError,
  type IriConstraint,
  type IriGrammar,
  type IriSyntaxReason,
} from './errors.js';
import {
  flagOption,
  optionsOf,
  readsOf,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  type Mode,
} from './format.js';
import {
  asciiLowercase,
  hierarchicalEnd,
  iriBoundaries,
  iriDetail,
  isIriFault,
  readReference,
  schemeEnd,
  type Iri,
  type IriHostKind,
  type Uri,
} from './iri.js';
import {
  isOfLengths,
  lengthRefusal,
  lengthViolations,
  REFERENCE_LENGTHS,
  settledLengths,
  type LengthConstraint,
} from './length.js';
import { requireString } from './text.js';

/** A reference's constraint on what it holds, which a read hands with the scheme's end. */
export type IriHoldsConstraint = Exclude<IriConstraint, LengthConstraint>;

/**
 * Makes the value of a reference a read admits, from the text and the boundaries of its
 * components, each an index into `text`, `undefined` where the component is absent:
 *
 * - the scheme is `[from, schemeEnd)`, `schemeEnd` its `:`;
 * - an authority is present exactly when `hostFrom` is not `undefined`; its userinfo ends at
 *   `userinfoEnd`, its `@`; its host is `[hostFrom, hostTo)`, an IP literal without its brackets,
 *   of the form `hostKind`, `undefined` where there is no authority; its port follows the `:` at
 *   `portAt` up to `pathFrom`;
 * - the path is `[pathFrom, end)`, which may be empty, `end` the first of `queryAt`, `fragmentAt`
 *   and `to` present;
 * - the query follows the `?` at `queryAt` up to the fragment's `#` or `to`;
 * - the fragment follows the `#` at `fragmentAt` up to `to`.
 *
 * Called once for a text admitted, after the options are judged, and never for one refused; it
 * must not answer `null` or `undefined`.
 */
export type IriValue<T> = (
  text: string,
  from: number,
  to: number,
  schemeEnd: number | undefined,
  userinfoEnd: number | undefined,
  hostFrom: number | undefined,
  hostTo: number | undefined,
  hostKind: IriHostKind | undefined,
  portAt: number | undefined,
  pathFrom: number,
  queryAt: number | undefined,
  fragmentAt: number | undefined,
) => T;

/**
 * What a read of an {@link IriFormat} throws in place of a text it refuses. Each method is handed
 * the very text the read was given and the range, then the format, then why and its figures, and
 * answers the error to throw. No method has a default.
 */
export interface IriReadRefusal {
  /** The error for `[from, to)` of `text`, which the grammar refuses for `reason` at `index`. */
  syntax(
    text: string,
    from: number,
    to: number,
    format: IriFormat,
    reason: IriSyntaxReason,
    index: number,
  ): Error;
  /**
   * The error for a text whose length, `count` code points, breaks `constraint`, the option
   * `bound`. The count is made only once the read has refused.
   */
  length(
    text: string,
    from: number,
    to: number,
    format: IriFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ): Error;
  /**
   * The error for a reference that breaks `constraint`; its scheme, where it has one, is
   * `[from, schemeEnd)`, and `schemeEnd` is `undefined` where it has none.
   */
  constraint(
    text: string,
    from: number,
    to: number,
    format: IriFormat,
    constraint: IriHoldsConstraint,
    schemeEnd: number | undefined,
  ): Error;
}

/**
 * What a write of an {@link IriFormat} throws in place of what it refuses. `syntax` and
 * `constraint` are handed the text written, the caller's own or the reference's, which is its
 * text; `length` is handed no text, which may be large, but the count and the bound.
 */
export interface IriWriteRefusal {
  syntax(text: string, format: IriFormat, reason: IriSyntaxReason, index: number): Error;
  length(format: IriFormat, constraint: LengthConstraint, count: number, bound: number): Error;
  constraint(
    text: string,
    format: IriFormat,
    constraint: IriHoldsConstraint,
    schemeEnd: number | undefined,
  ): Error;
}

/**
 * The error of a syntax refusal of `range` under the format's grammar, its detail found again from
 * it under the format's options.
 */
function iriSyntaxError(
  range: string,
  format: IriFormat,
  reason: IriSyntaxReason,
  index: number,
): IriSyntaxError {
  const { grammar, refuseRelative, refuseFragment } = format.options;
  const iri = grammar === 'IRI';
  const read = readReference(range, iri, refuseRelative, refuseFragment);
  const detail =
    isIriFault(read) && read.reason === reason
      ? iriDetail(iri, { ...read, index })
      : 'is not a reference';
  return new IriSyntaxError(grammar, reason, index, detail);
}

/**
 * The refusal a format reads with where it is given none: an {@link IriSyntaxError} of the
 * format's grammar, its detail found again from the range it is handed, or an
 * {@link IriConstraintError}, a length's with the bound and the count, holding nothing of the text.
 */
export const IRI_READ_REFUSAL: IriReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    format: IriFormat,
    reason: IriSyntaxReason,
    index: number,
  ) => iriSyntaxError(sliced(text, from, to), format, reason, index),
  length: (
    _text: string,
    _from: number,
    _to: number,
    _format: IriFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ) => new IriConstraintError(constraint, bound, count),
  constraint: (
    _text: string,
    _from: number,
    _to: number,
    _format: IriFormat,
    constraint: IriHoldsConstraint,
    schemeEnd: number | undefined,
  ) => new IriConstraintError(constraint, schemeEnd === undefined),
});

/** The refusal a format writes with where it is given none, holding nothing of the value. */
export const IRI_WRITE_REFUSAL: IriWriteRefusal = Object.freeze({
  syntax: (text: string, format: IriFormat, reason: IriSyntaxReason, index: number) =>
    iriSyntaxError(text, format, reason, index),
  length: (_format: IriFormat, constraint: LengthConstraint, count: number, bound: number) =>
    new IriConstraintError(constraint, bound, count),
  constraint: (
    _text: string,
    _format: IriFormat,
    constraint: IriHoldsConstraint,
    schemeEnd: number | undefined,
  ) => new IriConstraintError(constraint, schemeEnd === undefined),
});

/**
 * The options of a format of references, each at its default where it is left out. A list is the
 * set it holds: an empty `schemes` admits no reference, so no format is made with it.
 */
export interface IriFormatOptions {
  /** The grammar a text is read under: `IRI`, the default, RFC 3987's, or `URI`, RFC 3986's. */
  readonly grammar?: IriGrammar;
  /**
   * The least length of a text admitted, in code points of the text as it is written: an integer
   * of 0 or more and no more than {@link maxLength}. Default 0.
   */
  readonly minLength?: number;
  /**
   * The greatest length of a text admitted, in code points of the text as it is written: an
   * integer of 0 to 65,536. Default 8,192. Both figures are the library's own and no standard's.
   * A lone surrogate counts one, as a surrogate pair does.
   */
  readonly maxLength?: number;
  /** The schemes a reference must have one of; unset, every reference is admitted. */
  readonly schemes?: readonly string[];
  /**
   * Whether a relative reference, one with no scheme, is refused, as `MISSING_SCHEME` at 0; false,
   * the default, reads one.
   */
  readonly refuseRelative?: boolean;
  /**
   * Whether a reference with a fragment, an empty one included, is refused, as `FRAGMENT` at its
   * `#`; false, the default, reads one.
   */
  readonly refuseFragment?: boolean;
  /** What a read throws in place of a text it refuses. Default {@link IRI_READ_REFUSAL}. */
  readonly readRefusal?: IriReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link IRI_WRITE_REFUSAL}. */
  readonly writeRefusal?: IriWriteRefusal;
}

/** The options a format holds, frozen: each in force, `schemes` only where it is given. */
export interface ResolvedIriFormatOptions {
  readonly grammar: IriGrammar;
  readonly minLength: number;
  readonly maxLength: number;
  readonly schemes?: readonly string[];
  readonly refuseRelative: boolean;
  readonly refuseFragment: boolean;
}

/**
 * Reads a reference under one grammar and writes it: made by {@link iriFormat}, `R` a {@link Uri}
 * where the grammar is `URI`. It is frozen, holds no state of a read, and its functions need no
 * `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given. Nothing is rewritten, so `read` and `readString` answer the
 * same text, branded and plain. A write answers the reference's text.
 */
export interface IriFormat<R extends Iri = Iri> {
  /** The options the format holds. */
  readonly options: ResolvedIriFormatOptions;
  /**
   * The reference the text over `[from, to)` is, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default an `IriSyntaxError` or an
   *   `IriConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => R;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => R | undefined;
  /** What `value` makes of the text and its components' boundaries. */
  readonly readValue: <T>(text: string, value: IriValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: IriValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a reference: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The reference's text, where the format reads it: a reference read under another grammar or
   * other options may be refused, as its text would be.
   *
   * @throws what the format's write refusal answers
   * @throws TypeError if `iri` is not an `Iri`: a string the IRI grammar refuses
   */
  readonly write: (iri: Iri) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the reference. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (iri: Iri) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

type IriOption = 'minLength' | 'maxLength' | 'schemes';

/** The options of a reference format but its refusals. */
const IRI_OPTIONS = [
  'grammar',
  'minLength',
  'maxLength',
  'schemes',
  'refuseRelative',
  'refuseFragment',
] as const;

/** The options of 1.0 a reference format took and takes no more. */
const REMOVED_IRI_OPTIONS = ['allowRelative', 'allowFragment'] as const;

/** The schemes given, `undefined` where they are unset, each a string. */
function givenSchemes(options: IriFormatOptions): readonly string[] | undefined {
  const given: unknown = options.schemes;
  if (given === undefined) return undefined;
  if (!Array.isArray(given)) {
    throw new TypeError('schemes must be an array of strings');
  }
  for (const scheme of given as readonly unknown[]) {
    requireString(scheme, 'a scheme');
  }
  return given as readonly string[];
}

function grammarOf(options: IriFormatOptions): IriGrammar {
  const grammar: unknown = options.grammar ?? 'IRI';
  if (grammar !== 'IRI' && grammar !== 'URI') {
    const message = "grammar must be 'IRI' or 'URI'";
    throw typeof grammar === 'string' ? new RangeError(message) : new TypeError(message);
  }
  return grammar;
}

function optionViolations(options: IriFormatOptions): OptionViolation<IriOption>[] {
  options = optionsOf(options, IRI_OPTIONS, REMOVED_IRI_OPTIONS);
  grammarOf(options);
  const lengths = lengthViolations(options, REFERENCE_LENGTHS);
  const schemes = givenSchemes(options);
  flagOption(options.refuseRelative, 'refuseRelative', false);
  flagOption(options.refuseFragment, 'refuseFragment', false);
  return schemes?.length === 0
    ? [
        ...lengths,
        Object.freeze({
          rule: 'EMPTY',
          option: 'schemes',
          message: 'schemes is empty, so the format would admit nothing',
        }),
      ]
    : lengths;
}

/**
 * Every reason `options` makes no reference format: a length out of its range, a `minLength` above
 * `maxLength`, given or by default, and an empty `schemes`. Empty where a format can be made. The
 * options are the same under either grammar; the refusals are not judged.
 *
 * @throws TypeError if `options` is not an object, an option is of the wrong type, or
 *   `allowRelative` or `allowFragment`, options no more, is given
 */
export function iriOptionViolations(
  options: IriFormatOptions = {},
): readonly OptionViolation<IriOption>[] {
  return Object.freeze(optionViolations(options));
}

/** `iri`, which must be an IRI as a read answers one. */
function checkedIri(iri: Iri): Iri {
  if (!isIriValue(iri)) {
    throw new TypeError('iri must be an Iri');
  }
  return iri;
}

/** Whether `iri` is an IRI reference, as every `Iri` is: the IRI grammar admits it. */
export function isIriValue(iri: unknown): iri is Iri {
  return typeof iri === 'string' && !isIriFault(readReference(iri, true));
}

const METHODS = ['syntax', 'length', 'constraint'] as const;

/**
 * A format of references under one grammar that may refuse a relative one, a scheme, a fragment
 * or a text of some lengths. With no option it reads every IRI reference of at most 8,192 code
 * points, as {@link STANDARD_IRI_FORMAT} does; with `grammar: 'URI'` every URI reference, as
 * {@link STANDARD_URI_FORMAT} does.
 *
 * @throws RangeError at the first of {@link iriOptionViolations}
 * @throws TypeError if `options` is not an object, an option is of the wrong type, a refusal is not
 *   an object whose every method is a function, or `allowRelative` or `allowFragment`, options no
 *   more, is given
 */
export function iriFormat(options: IriFormatOptions & { readonly grammar: 'URI' }): IriFormat<Uri>;
export function iriFormat(options?: IriFormatOptions): IriFormat;
export function iriFormat(options: IriFormatOptions = {}): IriFormat {
  options = optionsOf(
    options,
    [...IRI_OPTIONS, 'readRefusal', 'writeRefusal'],
    REMOVED_IRI_OPTIONS,
  );
  const first = optionViolations(options)[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const grammar = grammarOf(options);
  const iri = grammar === 'IRI';
  const lengths = settledLengths(options, REFERENCE_LENGTHS);
  const given = givenSchemes(options);
  const schemes = given === undefined ? undefined : Object.freeze([...given]);
  const folded = schemes?.map(asciiLowercase);
  const refuseRelative = flagOption(options.refuseRelative, 'refuseRelative', false);
  const refuseFragment = flagOption(options.refuseFragment, 'refuseFragment', false);
  const readRefusal = refusalOption('readRefusal', options.readRefusal, METHODS, IRI_READ_REFUSAL);
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    METHODS,
    IRI_WRITE_REFUSAL,
  );

  /** The option the reference `range` breaks, with its scheme's end, or `undefined`. */
  function broken(range: string): { constraint: IriHoldsConstraint; end: number } | undefined {
    // No scheme is looked for where no option asks for one.
    if (folded === undefined) return undefined;
    const end = schemeEnd(range, hierarchicalEnd(range));
    return end < 0 || !folded.includes(asciiLowercase(range.slice(0, end)))
      ? { constraint: 'SCHEMES', end }
      : undefined;
  }

  /** An index of the range moved into the text, `undefined` where the range has none, -1. */
  const at = (index: number, from: number): number | undefined =>
    index < 0 ? undefined : from + index;

  function judged(text: string, from: number, to: number, mode: Mode): string | typeof REFUSED {
    if (mode === 'quiet') {
      if (!isOfLengths(text, from, to, lengths)) return REFUSED;
    } else {
      const length = lengthRefusal(text, from, to, lengths);
      if (length !== undefined) {
        const { constraint, count, bound } = length;
        throw mode === 'read'
          ? readRefusal.length(text, from, to, format, constraint, count, bound)
          : writeRefusal.length(format, constraint, count, bound);
      }
    }
    const range = sliced(text, from, to);
    const read = readReference(range, iri, refuseRelative, refuseFragment);
    if (isIriFault(read)) {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(text, from, to, format, read.reason, from + read.index)
        : writeRefusal.syntax(text, format, read.reason, read.index);
    }
    const why = broken(range);
    if (why === undefined) return range;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.constraint(text, from, to, format, why.constraint, at(why.end, from))
      : writeRefusal.constraint(text, format, why.constraint, at(why.end, 0));
  }

  const reads = readsOf(
    judged,
    (range) => range as Iri,
    (value, range, text, from, to) => {
      const b = iriBoundaries(range);
      return (value as IriValue<unknown>)(
        text,
        from,
        to,
        at(b.schemeEnd, from),
        at(b.userinfoEnd, from),
        at(b.hostFrom, from),
        at(b.hostTo, from),
        b.hostKind,
        at(b.portAt, from),
        from + b.pathFrom,
        at(b.queryAt, from),
        at(b.fragmentAt, from),
      );
    },
  );

  const format: IriFormat = Object.freeze({
    options: Object.freeze({
      grammar,
      ...lengths,
      ...(schemes === undefined ? {} : { schemes }),
      refuseRelative,
      refuseFragment,
    }),
    ...(reads as Pick<
      IriFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(value: Iri): string {
      judged(checkedIri(value), 0, value.length, 'write');
      return value;
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(value: Iri): boolean {
      return isIriValue(value) && judged(value, 0, value.length, 'quiet') !== REFUSED;
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of every IRI reference of at most 8,192 code points, and the library's refusals. */
export const STANDARD_IRI_FORMAT: IriFormat = iriFormat();

/** The format of every URI reference of at most 8,192 code points, and the library's refusals. */
export const STANDARD_URI_FORMAT: IriFormat<Uri> = iriFormat({ grammar: 'URI' });
