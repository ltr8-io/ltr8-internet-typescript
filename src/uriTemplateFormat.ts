/**
 * The format of URI Templates: it reads one by RFC 6570 section 2's grammar at Level 4, judges its
 * length first, `minLength` and then `maxLength`, before any of it is read, then its level against
 * `maxLevel`, and writes it as its text.
 */

import type { OptionViolation } from './addressFormat.js';
import {
  UriTemplateConstraintError,
  UriTemplateSyntaxError,
  type UriTemplateSyntaxReason,
} from './errors.js';
import {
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
  REFERENCE_LENGTHS,
  settledLengths,
  type LengthConstraint,
} from './length.js';
import {
  isTemplateFault,
  readTemplate,
  templateOf,
  type Read,
  type UriTemplate,
  type UriTemplateLevel,
} from './uriTemplate.js';

/**
 * Makes the value of a template a read admits, from the range of the text it spans and its level,
 * as `UriTemplate.level` says it. Called once for a text admitted, and never for one refused; it
 * must not answer `null` or `undefined`. It is named apart from `UriTemplateValue`, which is a
 * variable's value in an expansion.
 */
export type UriTemplateValueFunction<T> = (
  text: string,
  from: number,
  to: number,
  level: UriTemplateLevel,
) => T;

/**
 * What a read of a {@link UriTemplateFormat} throws in place of a text it refuses. Each method is
 * handed the very text the read was given and the range, then the format, then why and its
 * figures, and answers the error to throw. No method has a default.
 */
export interface UriTemplateReadRefusal {
  /** The error for `[from, to)` of `text`, which is no template, for `reason` at `index`. */
  syntax(
    text: string,
    from: number,
    to: number,
    format: UriTemplateFormat,
    reason: UriTemplateSyntaxReason,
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
    format: UriTemplateFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ): Error;
  /** The error for a template of `level`, above `bound`, the format's `maxLevel`. */
  bound(
    text: string,
    from: number,
    to: number,
    format: UriTemplateFormat,
    constraint: 'MAX_LEVEL',
    level: UriTemplateLevel,
    bound: UriTemplateLevel,
  ): Error;
}

/**
 * What a write of a {@link UriTemplateFormat} throws in place of what it refuses. `syntax` and
 * `bound` are handed the text written, the caller's own or the template's; `length` is handed no
 * text, which may be large, but the count and the bound.
 */
export interface UriTemplateWriteRefusal {
  syntax(
    text: string,
    format: UriTemplateFormat,
    reason: UriTemplateSyntaxReason,
    index: number,
  ): Error;
  length(
    format: UriTemplateFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ): Error;
  bound(
    text: string,
    format: UriTemplateFormat,
    constraint: 'MAX_LEVEL',
    level: UriTemplateLevel,
    bound: UriTemplateLevel,
  ): Error;
}

/**
 * The refusal a format reads with where it is given none: a {@link UriTemplateSyntaxError}, or a
 * {@link UriTemplateConstraintError} with the level and the maximum, or a length's bound and
 * count, holding nothing of the text.
 */
export const URI_TEMPLATE_READ_REFUSAL: UriTemplateReadRefusal = Object.freeze({
  syntax: (
    _text: string,
    _from: number,
    _to: number,
    _format: UriTemplateFormat,
    reason: UriTemplateSyntaxReason,
    index: number,
  ) => new UriTemplateSyntaxError(reason, index),
  length: (
    _text: string,
    _from: number,
    _to: number,
    _format: UriTemplateFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ) => new UriTemplateConstraintError(constraint, bound, count),
  bound: (
    _text: string,
    _from: number,
    _to: number,
    _format: UriTemplateFormat,
    constraint: 'MAX_LEVEL',
    level: UriTemplateLevel,
    bound: UriTemplateLevel,
  ) => new UriTemplateConstraintError(constraint, level, bound),
});

/** The refusal a format writes with where it is given none, holding nothing of the value. */
export const URI_TEMPLATE_WRITE_REFUSAL: UriTemplateWriteRefusal = Object.freeze({
  syntax: (
    _text: string,
    _format: UriTemplateFormat,
    reason: UriTemplateSyntaxReason,
    index: number,
  ) => new UriTemplateSyntaxError(reason, index),
  length: (
    _format: UriTemplateFormat,
    constraint: LengthConstraint,
    count: number,
    bound: number,
  ) => new UriTemplateConstraintError(constraint, bound, count),
  bound: (
    _text: string,
    _format: UriTemplateFormat,
    constraint: 'MAX_LEVEL',
    level: UriTemplateLevel,
    bound: UriTemplateLevel,
  ) => new UriTemplateConstraintError(constraint, level, bound),
});

/** The options of a format of templates, each at its default where it is left out. */
export interface UriTemplateFormatOptions {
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
  /** The highest level of section 1.2 admitted, 1 to 4; default 4, every template. */
  readonly maxLevel?: number;
  /** What a read throws in place of a text it refuses. Default {@link URI_TEMPLATE_READ_REFUSAL}. */
  readonly readRefusal?: UriTemplateReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link URI_TEMPLATE_WRITE_REFUSAL}. */
  readonly writeRefusal?: UriTemplateWriteRefusal;
}

/** The options a format holds, frozen: each in force. */
export interface ResolvedUriTemplateFormatOptions {
  readonly minLength: number;
  readonly maxLength: number;
  readonly maxLevel: UriTemplateLevel;
}

/**
 * Reads a URI Template and writes it: made by {@link uriTemplateFormat}. It is frozen, holds no
 * state of a read, and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given. `read` answers the template, frozen plain data of its text, its
 * level and its variables' names; `readString` its text as given, which is the template's `text`.
 * A write answers the template's text.
 */
export interface UriTemplateFormat {
  /** The options the format holds. */
  readonly options: ResolvedUriTemplateFormatOptions;
  /**
   * The template the text over `[from, to)` is, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default a `UriTemplateSyntaxError` or a
   *   `UriTemplateConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => UriTemplate;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => UriTemplate | undefined;
  /** What `value` makes of the range and the level, where {@link read} would read it. */
  readonly readValue: <T>(
    text: string,
    value: UriTemplateValueFunction<T>,
    from?: number,
    to?: number,
  ) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: UriTemplateValueFunction<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a template: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The template's text, where the format reads it. The template is judged by its shape: an
   * object whose `text` is a template of its `level` and its `variables`, wherever it was made.
   *
   * @throws what the format's write refusal answers
   * @throws TypeError if `template` is no such object
   */
  readonly write: (template: UriTemplate) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the template. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (template: UriTemplate) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

type UriTemplateOption = 'minLength' | 'maxLength' | 'maxLevel';

function optionViolations(options: UriTemplateFormatOptions): OptionViolation<UriTemplateOption>[] {
  options = optionsOf(options, ['minLength', 'maxLength', 'maxLevel']);
  const lengths = lengthViolations(options, REFERENCE_LENGTHS);
  const maxLevel: unknown = options.maxLevel;
  if (maxLevel === undefined) return lengths;
  if (typeof maxLevel !== 'number') {
    throw new TypeError('maxLevel must be a number');
  }
  return Number.isInteger(maxLevel) && maxLevel >= 1 && maxLevel <= 4
    ? lengths
    : [
        ...lengths,
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option: 'maxLevel',
          message: `maxLevel ${String(maxLevel)} is outside 1-4, the levels of RFC 6570`,
        }),
      ];
}

/**
 * Every reason `options` makes no template format: a length out of its range, a `minLength` above
 * `maxLength`, given or by default, and a `maxLevel` that is not an integer of 1 to 4. Empty where
 * a format can be made. The refusals are not judged.
 *
 * @throws TypeError if `options` is not an object, or an option is given and is not a number
 */
export function uriTemplateOptionViolations(
  options: UriTemplateFormatOptions = {},
): readonly OptionViolation<UriTemplateOption>[] {
  return Object.freeze(optionViolations(options));
}

/** The text of `template`, which must be a template as a read answers one. */
function checkedTemplate(template: UriTemplate): string {
  const text = templateText(template);
  if (text === undefined) {
    throw new TypeError('template must be a UriTemplate');
  }
  return text;
}

/**
 * The text of `template` where it is a template by its shape, or `undefined`: an object whose
 * `text` is a string the grammar reads, of at most 65,536 code points, to the `level` and the
 * `variables` it holds. Each field is read once, and the variables by index over one read of
 * their `length`, a hole being `undefined`; no iterator of the caller's is called. What the
 * caller's own getters throw passes through.
 */
function templateText(template: unknown): string | undefined {
  if (typeof template !== 'object' || template === null) return undefined;
  const { text, level, variables } = template as Partial<Record<string, unknown>>;
  if (typeof text !== 'string' || !Array.isArray(variables)) return undefined;
  if (!isOfLengths(text, 0, text.length, { minLength: 0, maxLength: REFERENCE_LENGTHS.most })) {
    return undefined;
  }
  const read = readTemplate(text);
  if (isTemplateFault(read) || read.level !== level) return undefined;
  const names = variables as readonly unknown[];
  const count = names.length;
  if (count !== read.variables.length) return undefined;
  for (let i = 0; i < count; i++) {
    if (names[i] !== read.variables[i]) return undefined;
  }
  return text;
}

/**
 * Whether `template` is a template by its shape: an object whose `text` is a string the grammar
 * reads, of at most 65,536 code points, to the `level` and the `variables` it holds.
 */
export function isUriTemplateValue(template: unknown): template is UriTemplate {
  return templateText(template) !== undefined;
}

const METHODS = ['syntax', 'length', 'bound'] as const;

/**
 * A format of URI Templates that refuses one above a level, or a text of some lengths. With no
 * option it reads every template of at most 8,192 code points, as
 * {@link STANDARD_URI_TEMPLATE_FORMAT} does.
 *
 * @throws RangeError at the first of {@link uriTemplateOptionViolations}
 * @throws TypeError if `options` is not an object, an option is given and is not a number, or a
 *   refusal is not an object whose every method is a function
 */
export function uriTemplateFormat(options: UriTemplateFormatOptions = {}): UriTemplateFormat {
  options = optionsOf(options, [
    'minLength',
    'maxLength',
    'maxLevel',
    'readRefusal',
    'writeRefusal',
  ]);
  const first = optionViolations(options)[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const lengths = settledLengths(options, REFERENCE_LENGTHS);
  const maxLevel = (options.maxLevel ?? 4) as UriTemplateLevel;
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    METHODS,
    URI_TEMPLATE_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    METHODS,
    URI_TEMPLATE_WRITE_REFUSAL,
  );

  function judged(text: string, from: number, to: number, mode: Mode): Read | typeof REFUSED {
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
    const read = readTemplate(sliced(text, from, to));
    if (isTemplateFault(read)) {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(text, from, to, format, read.reason, from + read.index)
        : writeRefusal.syntax(text, format, read.reason, read.index);
    }
    if (read.level <= maxLevel) return read;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.bound(text, from, to, format, 'MAX_LEVEL', read.level, maxLevel)
      : writeRefusal.bound(text, format, 'MAX_LEVEL', read.level, maxLevel);
  }

  const reads = readsOf(
    judged,
    (read, text, from, to) => templateOf(sliced(text, from, to), read),
    (value, read, text, from, to) =>
      (value as UriTemplateValueFunction<unknown>)(text, from, to, read.level),
  );

  const format: UriTemplateFormat = Object.freeze({
    options: Object.freeze({ ...lengths, maxLevel }),
    ...(reads as Pick<
      UriTemplateFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(template: UriTemplate): string {
      const text = checkedTemplate(template);
      judged(text, 0, text.length, 'write');
      return text;
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(template: UriTemplate): boolean {
      const text = templateText(template);
      return text !== undefined && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of every template of at most 8,192 code points, and the library's refusals. */
export const STANDARD_URI_TEMPLATE_FORMAT: UriTemplateFormat = uriTemplateFormat();
