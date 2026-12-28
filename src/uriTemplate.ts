/**
 * URI Templates (RFC 6570), all four levels: a text of literals and `{...}` expressions, read
 * once, and expanded with variables' values into a URI reference's text.
 *
 * **Read by section 2's grammar at Level 4**, as section 2 recommends even of a processor of a
 * lesser level, and the template's level is the lowest of section 1.2's that holds it.
 *
 * **Expansion is section 3.2.1's**, normative where Appendix A's hints differ, with section 2.3's
 * values: a string, a list of strings, or an associative array of names and strings, whose order is
 * the caller's, so it is a `Map`. A value is never normalized (section 1.6 leaves NFC to the
 * caller) and never judged: an expansion is always US-ASCII, and is not promised to be a URI
 * reference (a literal may be `[`, and `{+x}` passes reserved characters), unless a reference
 * format is given to judge it. Matching, the reverse of expansion, is not done: section 1.4 says
 * regular expressions suit it better.
 */

import { codePointLength, isLongerThanCodePoints, nextCodePointIndex } from '@ltr8/unicode-units';
import { isIprivate, isUcschar, type Iri, type Uri } from './iri.js';
import type { IriFormat } from './iriFormat.js';
import {
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  UriTemplateSyntaxError,
  type UriTemplateSyntaxReason,
} from './errors.js';
import { REFERENCE_LENGTHS } from './length.js';
import { requireString } from './text.js';

/** A level of RFC 6570 section 1.2: what a template's expressions need of a processor. */
export type UriTemplateLevel = 1 | 2 | 3 | 4;

/**
 * A URI Template, read: frozen plain data. Two are the same template exactly when their `text`
 * is: the text is kept as written, and nothing else in it is a choice.
 */
export interface UriTemplate {
  /** The template's text, as written. */
  readonly text: string;
  /**
   * The lowest level of section 1.2 holding the template: 1 for `{var}` alone, 2 where an
   * expression has the `+` or `#` operator, 3 where one has another operator or more than one
   * variable, 4 where one has a prefix or explode modifier. A template with no expression is
   * level 1.
   */
  readonly level: UriTemplateLevel;
  /** The names of the variables the template expands, in the order of first use, each once. */
  readonly variables: readonly string[];
}

/**
 * A variable's value (section 2.3): a string, a list of strings, or an associative array of
 * names and strings, in the `Map`'s order. A name mapped to `undefined` is an undefined pair,
 * left out of the expansion. An empty list, an empty array and one whose every name is mapped to
 * `undefined` are undefined, as `undefined` is.
 */
export type UriTemplateValue = string | readonly string[] | ReadonlyMap<string, string | undefined>;

/**
 * The variables an expansion reads, each looked up by its name as the template writes it: a
 * `Map`, an object's own properties, or a function. A name with no value, or `undefined`, is
 * undefined.
 */
export type UriTemplateVariables =
  | ReadonlyMap<string, UriTemplateValue | undefined>
  | Readonly<Record<string, UriTemplateValue | undefined>>
  | ((name: string) => UriTemplateValue | undefined);

/** An expression's operator (section 2.2), `''` where it has none. */
type Operator = '' | '+' | '#' | '.' | '/' | ';' | '?' | '&';

/** A variable of an expression, as section 2.3 and 2.4 write one. */
interface Varspec {
  readonly name: string;
  /** Where the name begins in the template. */
  readonly index: number;
  /** The prefix's `max-length`, where there is one. */
  readonly prefix: number | undefined;
  readonly explode: boolean;
}

/** A literal run, encoded as an expansion writes it, or an expression. */
export type Part = string | { readonly operator: Operator; readonly varspecs: readonly Varspec[] };

/** A template read: the parts an expansion walks, beside the value given to a caller. */
export interface Read {
  readonly parts: readonly Part[];
  readonly level: UriTemplateLevel;
  readonly variables: readonly string[];
}

/** A refusal as the reading finds it. */
export interface Fault {
  readonly reason: UriTemplateSyntaxReason;
  readonly index: number;
}

export function isTemplateFault(read: Read | Fault): read is Fault {
  return 'reason' in read;
}

/** The parts of each template this module made, so an expansion does not read it again. */
const PARTS = new WeakMap<UriTemplate, readonly Part[]>();

function isHexDigit(unit: number): boolean {
  return (
    (unit >= 0x30 && unit <= 0x39) ||
    (unit >= 0x41 && unit <= 0x46) ||
    (unit >= 0x61 && unit <= 0x66)
  );
}

function isAlphaDigit(unit: number): boolean {
  return (
    (unit >= 0x30 && unit <= 0x39) ||
    (unit >= 0x41 && unit <= 0x5a) ||
    (unit >= 0x61 && unit <= 0x7a)
  );
}

/** Whether `%` at `index` begins a `pct-encoded` triplet. */
function isPctEncoded(text: string, index: number, end = text.length): boolean {
  return (
    index + 2 < end &&
    isHexDigit(text.charCodeAt(index + 1)) &&
    isHexDigit(text.charCodeAt(index + 2))
  );
}

/** Whether an ASCII unit may stand in a literal (section 2.1), `%` and `{` apart. */
function isLiteralAscii(unit: number): boolean {
  return !(
    unit <= 0x20 ||
    unit === 0x7f ||
    unit === 0x22 || // "
    unit === 0x27 || // '
    unit === 0x3c || // <
    unit === 0x3e || // >
    unit === 0x5c || // \
    unit === 0x5e || // ^
    unit === 0x60 || // `
    unit === 0x7c || // |
    unit === 0x7d // }
  );
}

/** The code point at `index`, or -1 where a surrogate stands there alone. */
function codePointAt(text: string, index: number): number {
  const codePoint = text.codePointAt(index) ?? -1;
  return codePoint >= 0xd800 && codePoint <= 0xdfff ? -1 : codePoint;
}

const OPERATORS = '+#./;?&';
const RESERVED_OPERATORS = '=,!@|';

/** Whether `unit` begins a `varchar`: ALPHA, DIGIT, `_`, or the `%` of a `pct-encoded`. */
function isVarcharStart(unit: number): boolean {
  return isAlphaDigit(unit) || unit === 0x5f || unit === 0x25;
}

/** The expression from the `{` at `open` to the `}` at `close`, or its refusal. */
function readExpression(
  text: string,
  open: number,
  close: number,
): { operator: Operator; varspecs: Varspec[] } | Fault {
  let i = open + 1;
  let operator: Operator = '';
  const first = text.charAt(i);
  if (first !== '' && OPERATORS.includes(first)) {
    operator = first as Operator;
    i++;
  } else if (first !== '' && RESERVED_OPERATORS.includes(first)) {
    return { reason: 'RESERVED_OPERATOR', index: i };
  }
  const varspecs: Varspec[] = [];
  for (;;) {
    const start = i;
    // varname = varchar *( ["."] varchar )
    for (;;) {
      const unit = text.charCodeAt(i);
      if (i === close || !isVarcharStart(unit)) {
        return { reason: 'VARIABLE_NAME', index: i };
      }
      if (unit === 0x25) {
        if (!isPctEncoded(text, i, close)) return { reason: 'PERCENT_ENCODING', index: i };
        i += 3;
      } else {
        i++;
      }
      const next = text.charCodeAt(i);
      if (i < close && next === 0x2e) {
        // A dot is followed by a varchar. Where it is not, the fault is the second of two dots,
        // or else this dot, which ends the name.
        const following = text.charCodeAt(i + 1);
        if (i + 1 < close && isVarcharStart(following)) {
          i++;
          continue;
        }
        return {
          reason: 'VARIABLE_NAME',
          index: i + 1 < close && following === 0x2e ? i + 1 : i,
        };
      }
      if (i < close && isVarcharStart(next)) continue;
      break;
    }
    const name = text.slice(start, i);
    let prefix: number | undefined;
    let explode = false;
    const after = text.charCodeAt(i);
    if (i < close && after === 0x3a) {
      // prefix = ":" max-length, max-length = %x31-39 0*3DIGIT
      i++;
      const lead = text.charCodeAt(i);
      if (i === close || lead < 0x31 || lead > 0x39) return { reason: 'MODIFIER', index: i };
      let value = lead - 0x30;
      i++;
      for (let digits = 1; i < close; digits++) {
        const unit = text.charCodeAt(i);
        if (unit < 0x30 || unit > 0x39) break;
        if (digits === 4) return { reason: 'MODIFIER', index: i };
        value = value * 10 + (unit - 0x30);
        i++;
      }
      prefix = value;
    } else if (i < close && after === 0x2a) {
      explode = true;
      i++;
    }
    varspecs.push({ name, index: start, prefix, explode });
    if (i === close) return { operator, varspecs };
    if (text.charCodeAt(i) === 0x2c) {
      i++;
      continue;
    }
    return {
      reason: prefix !== undefined || explode ? 'MODIFIER' : 'VARIABLE_NAME',
      index: i,
    };
  }
}

/** The level of section 1.2 an expression needs. */
function levelOf(operator: Operator, varspecs: readonly Varspec[]): UriTemplateLevel {
  if (varspecs.some((v) => v.prefix !== undefined || v.explode)) return 4;
  if (varspecs.length > 1 || (operator !== '' && operator !== '+' && operator !== '#')) return 3;
  return operator === '' ? 1 : 2;
}

/** The template `text` is, or the refusal of it, judged from the left. */
export function readTemplate(text: string): Read | Fault {
  const parts: Part[] = [];
  const variables = new Set<string>();
  let level: UriTemplateLevel = 1;
  let literal = '';
  let i = 0;
  while (i < text.length) {
    const unit = text.charCodeAt(i);
    if (unit === 0x7b) {
      const close = text.indexOf('}', i + 1);
      if (close < 0) return { reason: 'UNCLOSED_EXPRESSION', index: i };
      const expression = readExpression(text, i, close);
      if ('reason' in expression) return expression;
      if (literal !== '') parts.push(literal);
      literal = '';
      parts.push(expression);
      const needs = levelOf(expression.operator, expression.varspecs);
      if (needs > level) level = needs;
      for (const varspec of expression.varspecs) {
        variables.add(varspec.name);
      }
      i = close + 1;
    } else if (unit === 0x25) {
      if (!isPctEncoded(text, i)) return { reason: 'PERCENT_ENCODING', index: i };
      literal += text.slice(i, i + 3);
      i += 3;
    } else if (unit < 0x80) {
      if (!isLiteralAscii(unit)) return { reason: 'LITERAL', index: i };
      literal += text.charAt(i);
      i++;
    } else {
      const codePoint = codePointAt(text, i);
      if (codePoint < 0 || !(isUcschar(codePoint) || isIprivate(codePoint))) {
        return { reason: 'NOT_UCSCHAR', index: i };
      }
      // Section 3.1: a literal beyond what a URI may hold is written percent-encoded.
      literal += percentEncode(codePoint);
      i += codePoint > 0xffff ? 2 : 1;
    }
  }
  if (literal !== '') parts.push(literal);
  return { parts, level, variables: [...variables] };
}

export function templateOf(text: string, read: Read): UriTemplate {
  const template: UriTemplate = Object.freeze({
    text,
    level: read.level,
    variables: Object.freeze(read.variables),
  });
  PARTS.set(template, read.parts);
  return template;
}

/**
 * The parts of a template, read again where this module did not make it. Such a one may have been
 * read by a format of any limit, so it is held to the greatest.
 */
function partsOf(template: UriTemplate): readonly Part[] {
  const known = PARTS.get(template);
  if (known !== undefined) return known;
  const text: unknown = template.text;
  requireString(text, 'template.text');
  if (isLongerThanCodePoints(text, REFERENCE_LENGTHS.most)) {
    throw new UriTemplateConstraintError(
      'MAX_LENGTH',
      REFERENCE_LENGTHS.most,
      codePointLength(text),
    );
  }
  const read = readTemplate(text);
  if (isTemplateFault(read)) {
    throw new UriTemplateSyntaxError(read.reason, read.index);
  }
  return read.parts;
}

// Expansion (section 3.2.1 and Appendix A).

const HEX = '0123456789ABCDEF';

/** A code point as the `%XX` triplets of its UTF-8. */
function percentEncode(codePoint: number): string {
  const pct = (octet: number): string => `%${HEX.charAt(octet >> 4)}${HEX.charAt(octet & 0xf)}`;
  if (codePoint < 0x80) return pct(codePoint);
  if (codePoint < 0x800) return pct(0xc0 | (codePoint >> 6)) + pct(0x80 | (codePoint & 0x3f));
  if (codePoint < 0x10000) {
    return (
      pct(0xe0 | (codePoint >> 12)) +
      pct(0x80 | ((codePoint >> 6) & 0x3f)) +
      pct(0x80 | (codePoint & 0x3f))
    );
  }
  return (
    pct(0xf0 | (codePoint >> 18)) +
    pct(0x80 | ((codePoint >> 12) & 0x3f)) +
    pct(0x80 | ((codePoint >> 6) & 0x3f)) +
    pct(0x80 | (codePoint & 0x3f))
  );
}

/** RFC 3986's `unreserved` in ASCII: ALPHA, DIGIT, `-`, `.`, `_` and `~`. */
function isUnreserved(unit: number): boolean {
  return isAlphaDigit(unit) || unit === 0x2d || unit === 0x2e || unit === 0x5f || unit === 0x7e;
}

/** RFC 3986's `reserved`: `gen-delims` and `sub-delims`. */
const RESERVED = ":/?#[]@!$&'()*+,;=";

/**
 * `value` as an expansion writes it: `unreserved` as it is, and with `reserved`, `reserved` and
 * each `pct-encoded` triplet too (section 3.2.1's U+R); every other character's UTF-8
 * percent-encoded.
 *
 * @throws UriTemplateExpansionError `NOT_UNICODE` at a surrogate standing alone, which no UTF-8
 *   encodes, naming `varspec`
 */
function encode(value: string, reserved: boolean, varspec: Varspec): string {
  let out = '';
  for (let i = 0; i < value.length;) {
    const unit = value.charCodeAt(i);
    if (unit < 0x80) {
      if (isUnreserved(unit) || (reserved && RESERVED.includes(value.charAt(i)))) {
        out += value.charAt(i);
      } else if (reserved && unit === 0x25 && isPctEncoded(value, i)) {
        out += value.slice(i, i + 3);
        i += 3;
        continue;
      } else {
        out += percentEncode(unit);
      }
      i++;
      continue;
    }
    const codePoint = codePointAt(value, i);
    if (codePoint < 0) {
      throw new UriTemplateExpansionError('NOT_UNICODE', varspec.index);
    }
    out += percentEncode(codePoint);
    i += codePoint > 0xffff ? 2 : 1;
  }
  return out;
}

/** The first `length` code points of `value` (section 2.4.1 counts characters, not octets). */
function prefixOf(value: string, length: number): string {
  let end = 0;
  for (let count = 0; count < length && end < value.length; count++) {
    end = nextCodePointIndex(value, end);
  }
  return value.slice(0, end);
}

/** How an operator expands (Appendix A's table). */
interface Behaviour {
  readonly first: string;
  readonly sep: string;
  readonly named: boolean;
  readonly ifemp: string;
  readonly reserved: boolean;
}

const BEHAVIOUR: Readonly<Record<Operator, Behaviour>> = Object.freeze({
  '': { first: '', sep: ',', named: false, ifemp: '', reserved: false },
  '+': { first: '', sep: ',', named: false, ifemp: '', reserved: true },
  '.': { first: '.', sep: '.', named: false, ifemp: '', reserved: false },
  '/': { first: '/', sep: '/', named: false, ifemp: '', reserved: false },
  ';': { first: ';', sep: ';', named: true, ifemp: '', reserved: false },
  '?': { first: '?', sep: '&', named: true, ifemp: '=', reserved: false },
  '&': { first: '&', sep: '&', named: true, ifemp: '=', reserved: false },
  '#': { first: '#', sep: ',', named: false, ifemp: '', reserved: true },
});

/** A value as an expansion reads it: undefined, a string, a list, or pairs whose value is set. */
type Defined = string | readonly string[] | readonly (readonly [string, string])[];

/**
 * Whether `value` is a `Map`, of this realm or of another, as one made in a frame or in a `node:vm`
 * context is. `instanceof` misses the second, and a lookup would find it to hold no variable.
 */
function isMap(value: unknown): value is ReadonlyMap<unknown, unknown> {
  if (value instanceof Map) return true;
  // eslint-disable-next-line no-restricted-syntax -- the expansion's, and no check's: test/guard
  try {
    // The getter is called on `value`, and throws for what is no `Map` of any realm.
    Reflect.get(Map.prototype, 'size', value);
    return true;
  } catch {
    return false;
  }
}

function lookup(variables: UriTemplateVariables, name: string): unknown {
  if (typeof variables === 'function') return variables(name);
  if (isMap(variables)) return variables.get(name);
  return Object.hasOwn(variables, name)
    ? (variables as Readonly<Record<string, unknown>>)[name]
    : undefined;
}

/** The host's `Map.prototype.forEach`, as the runtime began; a map of any realm is walked by it. */
const MAP_FOR_EACH = Reflect.get(Map.prototype, 'forEach') as (
  this: ReadonlyMap<unknown, unknown>,
  callback: (member: unknown, key: unknown) => void,
) => void;

/** A value as section 2.3 defines it, `undefined` where it is undefined. */
function defined(value: unknown, name: string): Defined | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    // One read of `length`, and of each member by index, into a copy that is checked and
    // spelled: never the caller's iterator, and never a member read twice.
    const given = value as readonly unknown[];
    const count = given.length;
    const list: string[] = [];
    for (let i = 0; i < count; i++) {
      const member = given[i];
      if (typeof member !== 'string') {
        throw new TypeError(`the list ${name} holds a member that is not a string`);
      }
      list.push(member);
    }
    return list.length === 0 ? undefined : list;
  }
  if (isMap(value)) {
    // The host's own forEach, which reads the map's entries and calls nothing of the caller's.
    const pairs: (readonly [string, string])[] = [];
    Reflect.apply(MAP_FOR_EACH, value, [
      (member: unknown, key: unknown): void => {
        if (typeof key !== 'string') {
          throw new TypeError(`the associative array ${name} holds a name that is not a string`);
        }
        if (member === undefined) return;
        if (typeof member !== 'string') {
          throw new TypeError(`the associative array ${name} holds a value that is not a string`);
        }
        pairs.push([key, member]);
      },
    ]);
    return pairs.length === 0 ? undefined : pairs;
  }
  throw new TypeError(
    `the variable ${name} must be a string, an array of strings or a Map of strings`,
  );
}

function isPairs(value: Defined): value is readonly (readonly [string, string])[] {
  return typeof value !== 'string' && typeof value[0] !== 'string';
}

/** One varspec's expansion, its value defined. */
function expandVarspec(varspec: Varspec, value: Defined, b: Behaviour): string {
  const enc = (text: string): string => encode(text, b.reserved, varspec);
  const { name } = varspec;
  if (typeof value === 'string') {
    const written = varspec.prefix === undefined ? value : prefixOf(value, varspec.prefix);
    if (!b.named) return enc(written);
    return name + (value === '' ? b.ifemp : '=') + enc(written);
  }
  if (varspec.prefix !== undefined) {
    throw new UriTemplateExpansionError('PREFIX_OF_COMPOSITE', varspec.index);
  }
  const pairs = isPairs(value) ? value : undefined;
  const list = pairs === undefined ? (value as readonly string[]) : undefined;
  if (!varspec.explode) {
    const joined =
      list !== undefined
        ? list.map(enc).join(',')
        : (pairs ?? []).map(([key, member]) => `${enc(key)},${enc(member)}`).join(',');
    return b.named ? `${name}=${joined}` : joined;
  }
  if (list !== undefined) {
    return b.named
      ? list.map((member) => name + (member === '' ? b.ifemp : '=') + enc(member)).join(b.sep)
      : list.map(enc).join(b.sep);
  }
  // Section 3.2.1, normative where Appendix A differs: a pair whose value is empty is its name
  // alone, and under `?` and `&` its name and `=`, which is `ifemp` for every operator.
  return (pairs ?? [])
    .map(([key, member]) => enc(key) + (member === '' ? b.ifemp : `=${enc(member)}`))
    .join(b.sep);
}

/** The expansion of `parts`, always US-ASCII. */
function expand(parts: readonly Part[], variables: UriTemplateVariables): string {
  let out = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      out += part;
      continue;
    }
    const b = BEHAVIOUR[part.operator];
    let first = true;
    for (const varspec of part.varspecs) {
      const value = defined(lookup(variables, varspec.name), varspec.name);
      if (value === undefined) continue;
      out += first ? b.first : b.sep;
      first = false;
      out += expandVarspec(varspec, value, b);
    }
  }
  return out;
}

/**
 * The expansion of a template with the variables' values (RFC 6570 section 3): always US-ASCII,
 * every character a URI may not hold percent-encoded as UTF-8, and not judged as a URI reference.
 * Given a reference format, the expansion is read by it, its length and its options among the
 * rest, and returned as the reference it reads. An expansion with no format is of any length.
 *
 * @throws UriTemplateExpansionError if a prefix applies to a list or an associative array, or a
 *   value holds a surrogate standing alone; no part of the expansion is returned
 * @throws UriTemplateSyntaxError or UriTemplateConstraintError, where this module did not read
 *   `template`, if its text is not one or is of more than 65,536 code points
 * @throws TypeError if a value is not a string, an array of strings or a `Map` of strings
 * @throws what the format's read refusal answers, where a format is given and refuses the
 *   expansion: by default an `IriSyntaxError` or an `IriConstraintError`
 */
export function expandUriTemplate(template: UriTemplate, variables: UriTemplateVariables): string;
export function expandUriTemplate(
  template: UriTemplate,
  variables: UriTemplateVariables,
  format: IriFormat<Uri>,
): Uri;
export function expandUriTemplate(
  template: UriTemplate,
  variables: UriTemplateVariables,
  format: IriFormat,
): Iri;
export function expandUriTemplate(
  template: UriTemplate,
  variables: UriTemplateVariables,
  format?: IriFormat,
): string {
  const expanded = expand(partsOf(template), variables);
  return format === undefined ? expanded : format.read(expanded);
}
