/**
 * The refusals of every format, of three kinds, each by what its receiver must do:
 *
 * - a `...SyntaxError`, a `SyntaxError`, for text that is not of the form, which must change. It
 *   carries a `reason` and an `index` that are the same in every port of this library.
 * - a `...ConstraintError`, a `RangeError`, for a text or a value of the form that a configured
 *   parser's options refuse, which an option moves. It carries the `constraint`: the option's name
 *   in upper snake case (`ALLOW_IDN` for `allowIdn`), or the rule's where the parser holds every
 *   value to one no option sets; and, for a length, the `bound` the text was held to.
 * - a `...LimitError`, a `RangeError`, for a text past a bound of the library's own that no option
 *   moves, which is stored another way or read by another reader. It carries the `limit`, its
 *   `bound` and its `index`. Punycode alone has one.
 *
 * Each family of refusals that shares a syntax error is a union, `...ParserError`, with a guard,
 * `is...ParserError`, which stands for catching every refusal of its parse: `instanceof` narrows
 * over the union, and a minor version may add a kind of refusal, as it may add a reason, so a
 * caller that matches every kind keeps a default case. The EUIs have one kind, and no union.
 * `UriTemplateExpansionError` refuses an expansion, not a text, and is in none. A message is for
 * reading and may change.
 *
 * **A refusal holds nothing of the input**, as every `ltr8-*` library's does, so that it is safe
 * to log: its message states the reason, the index and a bound, and no message, field or cause
 * holds a character of the text, in any form, nor a value read from it. A caller that shows its
 * text quotes it itself, with ltr8-unicode-units' `quote`.
 *
 * Beside each error is the same refusal as data, a `...SyntaxRefusal`, a `...ConstraintRefusal`
 * or a `...LimitRefusal`: what a `...Refusal` function and a parser's `refusal` answer, frozen,
 * holding every field its error states and no message. `'reason' in refusal`, `'constraint' in
 * refusal` and `'limit' in refusal` tell them apart.
 */

import type { IdnaViolation } from './idna.js';
import { brokenLengthText, type LengthConstraint } from './length.js';
import type { UriTemplateLevel } from './uriTemplate.js';

/** `LEADING_ZERO` as `leading zero`: a reason's name in the words of a message. */
function words(reason: string): string {
  return reason.toLowerCase().replaceAll('_', ' ');
}

/** ` at index N`, or nothing where a reason names no place. */
function at(index: number | undefined): string {
  return index === undefined ? '' : ` at index ${String(index)}`;
}

/** An address family, as the two differ in a message and in a width. */
export type AddressFamily = 'IPV4' | 'IPV6';

function familyLabel(family: AddressFamily): string {
  return family === 'IPV4' ? 'IPv4' : 'IPv6';
}

/**
 * What was wrong with a text refused as an IPv4 or IPv6 address:
 *
 * - `UNEXPECTED_CHARACTER`: a character the grammar does not allow where it stands: one outside
 *   the family's digits and separators, a separator where a digit is required, or any character
 *   after a complete address.
 * - `UNEXPECTED_END`: the text ends before the address is complete; the index is its end.
 * - `LEADING_ZERO`: a `dec-octet` of two or more digits begins with `0`; the index is the digit
 *   after it.
 * - `OCTET_ABOVE_255`: a `dec-octet` above 255; the index is the digit that takes it past 255.
 * - `OCTET_COUNT`: a `.` after the fourth `dec-octet`: an IPv4 address is exactly four.
 * - `GROUP_TOO_LONG`: an IPv6 group of more than four hexadecimal digits; the index is the fifth.
 * - `GROUP_COUNT`: the IPv6 groups cannot number eight: one more would pass eight, a dotted quad
 *   counting as two and `::` as at least one, or a dotted quad ends the address with fewer than
 *   six groups before it and no `::`.
 * - `SECOND_COMPRESSION`: a second `::` in an IPv6 address, which may hold one; the index is its
 *   second colon.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type InternetAddressSyntaxReason =
  | 'UNEXPECTED_CHARACTER'
  | 'UNEXPECTED_END'
  | 'LEADING_ZERO'
  | 'OCTET_ABOVE_255'
  | 'OCTET_COUNT'
  | 'GROUP_TOO_LONG'
  | 'GROUP_COUNT'
  | 'SECOND_COMPRESSION';

/**
 * Why and where a text is not an address of the family asked for, as data: what
 * `ipv4AddressRefusal` and `ipv6AddressRefusal` answer and an
 * {@link InternetAddressSyntaxError} states.
 */
export interface InternetAddressSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: InternetAddressSyntaxReason;
  /**
   * The index, from 0, of the first character that cannot continue an address, or the text's
   * length where it ends early. Every character before it is ASCII, so it is the same counted
   * in UTF-16 units, in code points or in UTF-8 octets.
   */
  readonly index: number;
}

/**
 * Thrown when text is not an IPv4 address (RFC 3986's `IPv4address`) or not an IPv6 address (RFC
 * 4291 section 2.2), whichever was asked for.
 */
export class InternetAddressSyntaxError extends SyntaxError {
  override readonly name = 'InternetAddressSyntaxError';

  /** Why the text was refused. */
  readonly reason: InternetAddressSyntaxReason;

  /**
   * The index, from 0, of the first character that cannot continue an address, reading left to
   * right, or the text's length where it ends early. In an IPv6 address's dotted quad, a refusal
   * of its first `dec-octet` is at the `.` after it, which is where the group is first seen to be
   * one. Every character before the index is ASCII, so it is the same counted in UTF-16 units, in
   * code points or in UTF-8 octets.
   */
  readonly index: number;

  constructor(family: AddressFamily, reason: InternetAddressSyntaxReason, index: number) {
    super(`not an ${familyLabel(family)} address: ${words(reason)} at index ${String(index)}`);
    this.reason = reason;
    this.index = index;
  }
}

/**
 * The option that refused an address:
 *
 * - `WITHIN`: the address lies inside none of the `within` networks, where that list is given.
 * - `EXCLUDING`: the address lies inside one of the `excluding` networks.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type InternetAddressConstraint = 'WITHIN' | 'EXCLUDING';

/**
 * The option of a parser that refused the address a text names, as data: what an
 * {@link InternetAddressConstraintError} states.
 */
export interface InternetAddressConstraintRefusal {
  /** The option that refused the address. */
  readonly constraint: InternetAddressConstraint;
}

/**
 * Why an address parser refused a text, as data: `'reason' in refusal` where the text is not an
 * address of the family, `'constraint' in refusal` where it is and an option refused it.
 */
export type InternetAddressRefusal =
  InternetAddressSyntaxRefusal | InternetAddressConstraintRefusal;

/** Thrown by a configured address parser when the text is an address and an option refuses it. */
export class InternetAddressConstraintError extends RangeError {
  override readonly name = 'InternetAddressConstraintError';

  /** The option that refused the address. */
  readonly constraint: InternetAddressConstraint;

  constructor(constraint: InternetAddressConstraint) {
    super(
      constraint === 'WITHIN'
        ? 'the address lies inside none of the networks it must lie within'
        : 'the address lies inside an excluded network',
    );
    this.constraint = constraint;
  }
}

/**
 * Every refusal of an address read: an {@link InternetAddressSyntaxError} or an
 * {@link InternetAddressConstraintError}. A minor version may add a kind; a caller that matches
 * every kind keeps a default case.
 */
export type InternetAddressParserError =
  InternetAddressSyntaxError | InternetAddressConstraintError;

/** Whether `error` is a refusal of an address read, of any kind: what catching them all is. */
export function isInternetAddressParserError(error: unknown): error is InternetAddressParserError {
  return (
    error instanceof InternetAddressSyntaxError || error instanceof InternetAddressConstraintError
  );
}

/**
 * What was wrong with a text refused as a CIDR network, in the order the parts are judged: the
 * `/`, the prefix length after it, then the address before it. So a prefix length longer than the
 * family's address is reported as that whatever the address holds.
 *
 * - `SLASH`: the text does not hold exactly one `/`; the index is the second, or the text's
 *   length.
 * - `PREFIX_LENGTH`: what follows the `/` is not one to three decimal digits without a leading
 *   zero; the index is the first character that cannot continue one, or the text's length where
 *   nothing follows.
 * - `PREFIX_ABOVE_WIDTH`: the prefix length is well-formed and above the family's width, 32 or
 *   128; the index is its first digit, so the prefix length is the text from there to the end.
 * - `ADDRESS`: what precedes the `/` is not an address of the family; the index is the address's
 *   own, and the `cause` is the {@link InternetAddressSyntaxError} saying why.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type CidrSyntaxReason = 'SLASH' | 'PREFIX_LENGTH' | 'PREFIX_ABOVE_WIDTH' | 'ADDRESS';

const CIDR_MESSAGES: Readonly<Record<CidrSyntaxReason, string>> = Object.freeze({
  SLASH: "expected exactly one '/'",
  PREFIX_LENGTH: 'expected a prefix length of one to three digits, no leading zero',
  PREFIX_ABOVE_WIDTH: 'the prefix length is longer than the address',
  ADDRESS: 'the address is not one',
});

/**
 * Why and where a text is not a network of the family asked for, as data: what
 * `ipv4NetworkRefusal` and `ipv6NetworkRefusal` answer and a {@link CidrSyntaxError} states.
 */
export interface CidrSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: CidrSyntaxReason;
  /**
   * The index, from 0, the {@link reason} names. It counts UTF-16 units: the address is judged
   * after the prefix length, so a character before a prefix length's index may be outside ASCII.
   */
  readonly index: number;
  /**
   * The address's own refusal where the {@link reason} is `ADDRESS`, as data and frozen, and
   * otherwise absent: what the error's `cause` states.
   */
  readonly cause?: InternetAddressSyntaxRefusal;
}

/**
 * Thrown when text is not a CIDR network of the family asked for: an address, a `/` and a prefix
 * length.
 */
export class CidrSyntaxError extends SyntaxError {
  override readonly name = 'CidrSyntaxError';

  /** Why the text was refused. */
  readonly reason: CidrSyntaxReason;

  /**
   * The index, from 0, the {@link reason} names. It counts UTF-16 units: the address is judged
   * after the prefix length, so a character before a prefix length's index may be outside ASCII.
   */
  readonly index: number;

  /** The address's own refusal where the {@link reason} is `ADDRESS`, and otherwise absent. */
  declare readonly cause?: InternetAddressSyntaxError;

  constructor(
    family: AddressFamily,
    reason: CidrSyntaxReason,
    index: number,
    cause?: InternetAddressSyntaxError,
  ) {
    super(
      `not an ${familyLabel(family)} network: ${CIDR_MESSAGES[reason]} at index ${String(index)}`,
      cause === undefined ? undefined : { cause },
    );
    this.reason = reason;
    this.index = index;
  }
}

/**
 * What refused a network, in the order a parser judges them:
 *
 * - `ZERO_HOST_BITS`: a bit past the prefix is set, so the value is an address inside a network
 *   and not the network. It is the rule every network parser holds a network to, which no
 *   option sets.
 * - `MIN_PREFIX`: the prefix length is below `minPrefix`.
 * - `MAX_PREFIX`: the prefix length is above `maxPrefix`.
 * - `WITHIN`: the network is a subnet of none of the `within` networks, where that list is given.
 * - `EXCLUDING`: the network overlaps one of the `excluding` networks: lies inside it, or holds
 *   it.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type CidrConstraint =
  'ZERO_HOST_BITS' | 'MIN_PREFIX' | 'MAX_PREFIX' | 'WITHIN' | 'EXCLUDING';

const CIDR_CONSTRAINT_MESSAGES: Readonly<Record<CidrConstraint, string>> = Object.freeze({
  ZERO_HOST_BITS: 'the network has a bit set past its prefix',
  MIN_PREFIX: 'the network has a prefix length below the minimum',
  MAX_PREFIX: 'the network has a prefix length above the maximum',
  WITHIN: 'the network is a subnet of none of the networks it must lie within',
  EXCLUDING: 'the network overlaps an excluded network',
});

/** What refused the network a text names, as data: what a {@link CidrConstraintError} states. */
export interface CidrConstraintRefusal {
  /** What refused the network. */
  readonly constraint: CidrConstraint;
}

/**
 * Why a network parser refused a text, as data: `'reason' in refusal` where the text is not a
 * network of the family, `'constraint' in refusal` where it is and the parser refused it.
 */
export type CidrRefusal = CidrSyntaxRefusal | CidrConstraintRefusal;

/** Thrown by a configured network parser when the text is a network and the parser refuses it. */
export class CidrConstraintError extends RangeError {
  override readonly name = 'CidrConstraintError';

  /** What refused the network. */
  readonly constraint: CidrConstraint;

  constructor(constraint: CidrConstraint) {
    super(CIDR_CONSTRAINT_MESSAGES[constraint]);
    this.constraint = constraint;
  }
}

/**
 * Every refusal of a network read: a {@link CidrSyntaxError} or a {@link CidrConstraintError}. A
 * minor version may add a kind; a caller that matches every kind keeps a default case.
 */
export type CidrNetworkParserError = CidrSyntaxError | CidrConstraintError;

/** Whether `error` is a refusal of a network read, of any kind: what catching them all is. */
export function isCidrNetworkParserError(error: unknown): error is CidrNetworkParserError {
  return error instanceof CidrSyntaxError || error instanceof CidrConstraintError;
}

/**
 * What was wrong with a text refused as an EUI-48 or EUI-64 address. Each character up to the
 * form's length, 17 for EUI-48 and 23 for EUI-64, is judged from the left before the length, so a
 * refusal is the first character out of place, or the length where every one up to the form's
 * length is as the form requires.
 *
 * - `DIGIT`: a character other than `0`-`9`, `a`-`f` or `A`-`F` where a hexadecimal digit
 *   belongs; a digit of any other script is refused as this. The index is that character.
 * - `SEPARATOR`: where a separator belongs, every third character of the text: as the 3rd a
 *   character other than `:` or `-`, and after it a character other than the 3rd. The index is
 *   that character.
 * - `LENGTH`: every character up to the form's length is as the form requires, and there are
 *   fewer or more; the index is the text's length where it is shorter, and the form's length,
 *   which is the first character past it, where it is longer.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type MacAddressSyntaxReason = 'DIGIT' | 'SEPARATOR' | 'LENGTH';

/**
 * Why and where a text is not the EUI-48 or EUI-64 form asked for, as data: what `eui48Refusal`
 * and `eui64Refusal` answer and a {@link MacAddressSyntaxError} states.
 */
export interface MacAddressSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: MacAddressSyntaxReason;
  /**
   * The index, from 0, the {@link reason} names. Every character before it is ASCII, so it is the
   * same counted in UTF-16 units, in code points or in UTF-8 octets.
   */
  readonly index: number;
}

/** Thrown when text is not the EUI-48 or EUI-64 text form asked for. */
export class MacAddressSyntaxError extends SyntaxError {
  override readonly name = 'MacAddressSyntaxError';

  /** Why the text was refused. */
  readonly reason: MacAddressSyntaxReason;

  /**
   * The index, from 0, the {@link reason} names. Every character before it is ASCII, so it is the
   * same counted in UTF-16 units, in code points or in UTF-8 octets.
   */
  readonly index: number;

  constructor(reason: MacAddressSyntaxReason, index: number, octets: 6 | 8) {
    const expected =
      reason === 'DIGIT'
        ? 'expected a hexadecimal digit'
        : reason === 'SEPARATOR'
          ? 'expected the separator'
          : `expected ${String(octets * 3 - 1)} characters`;
    super(`not an EUI-${String(octets * 8)} address: ${expected} at index ${String(index)}`);
    this.reason = reason;
    this.index = index;
  }
}

/**
 * What was wrong with a text refused as Punycode (RFC 3492, with IDNA's parameters), read from the
 * left: the basic code points before the last `-`, then each integer's digits. A text past the
 * library's limit is refused before any of it is read, by a {@link PunycodeLimitError}.
 *
 * - `NOT_BASIC`: a character beyond ASCII before the last `-`. The index is that character.
 * - `DIGIT`: after the last `-`, or anywhere in a text with none, a character that is no base-36
 *   digit. A text whose only `-` is its first reads it as a digit. The index is that character.
 * - `TRUNCATED`: the text ends inside an integer. The index is the text's length.
 * - `OVERFLOW`: an integer, or the code point it gives, passes 2^31 - 1, the bound RFC 3492
 *   section 6.4 leaves to an implementation, held here to a signed 32-bit integer's. The index is
 *   the integer's first digit.
 * - `CODE_POINT`: the code point an integer gives is past U+10FFFF or a surrogate, which no text
 *   holds. The index is the integer's first digit.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type PunycodeSyntaxReason = 'NOT_BASIC' | 'DIGIT' | 'TRUNCATED' | 'OVERFLOW' | 'CODE_POINT';

/**
 * Why and where a text is not Punycode, as data: what `punycodeRefusal` answers and a
 * {@link PunycodeSyntaxError} states.
 */
export interface PunycodeSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: PunycodeSyntaxReason;
  /** The index, in UTF-16 units from 0, the {@link reason} names. */
  readonly index: number;
}

const PUNYCODE_MESSAGES: Readonly<Record<PunycodeSyntaxReason, string>> = Object.freeze({
  NOT_BASIC: 'a character beyond ASCII before the last hyphen',
  DIGIT: 'a character that is no base-36 digit',
  TRUNCATED: 'the text ends inside an integer',
  OVERFLOW: 'an integer past 2^31 - 1',
  CODE_POINT: 'a code point past U+10FFFF or a surrogate',
});

/** Thrown when text is not Punycode. */
export class PunycodeSyntaxError extends SyntaxError {
  override readonly name = 'PunycodeSyntaxError';

  /** Why the text was refused. */
  readonly reason: PunycodeSyntaxReason;

  /** The index, in UTF-16 units from 0, the {@link reason} names. */
  readonly index: number;

  constructor(reason: PunycodeSyntaxReason, index: number) {
    super(`not Punycode: ${PUNYCODE_MESSAGES[reason]}${at(index)}`);
    this.reason = reason;
    this.index = index;
  }
}

/**
 * The limit a text of Punycode passed, which no option moves:
 *
 * - `TOO_LONG`: Punycode read, or written, has at most 256 code points, the library's own bound,
 *   where RFC 3492 sets none. A text past it is refused before any of it is read, and
 *   `encodePunycode` answers `undefined` for a text whose Punycode would pass it.
 *
 * A minor version may add a limit; a caller that matches every limit keeps a default case.
 */
export type PunycodeLimit = 'TOO_LONG';

/**
 * Which limit a text read as Punycode passed, its bound and where, as data: what `punycodeRefusal`
 * answers and a {@link PunycodeLimitError} states.
 */
export interface PunycodeLimitRefusal {
  /** The limit the text passed. */
  readonly limit: PunycodeLimit;
  /** The limit's figure: for `TOO_LONG`, 256, in code points. */
  readonly bound: number;
  /**
   * The index, in UTF-16 units from 0, where the read passes the limit: 0, since a text past it
   * is refused before any of it is read.
   */
  readonly index: number;
}

/**
 * Thrown when a text read as Punycode passes a limit of the library's own, which no option moves:
 * it is stored another way, or read by another reader.
 */
export class PunycodeLimitError extends RangeError {
  override readonly name = 'PunycodeLimitError';

  /** The limit the text passed. */
  readonly limit: PunycodeLimit;

  /** The limit's figure: for `TOO_LONG`, 256, in code points. */
  readonly bound: number;

  /**
   * The index, in UTF-16 units from 0, where the read passes the limit: 0, since a text past it
   * is refused before any of it is read.
   */
  readonly index: number;

  constructor(limit: PunycodeLimit, bound: number, index: number) {
    super(`Punycode past its limit: more than ${String(bound)} code points${at(index)}`);
    this.limit = limit;
    this.bound = bound;
    this.index = index;
  }
}

/**
 * Why a text was refused as Punycode, as data: `'reason' in refusal` where it is not Punycode,
 * `'limit' in refusal` where it passes a limit.
 */
export type PunycodeRefusal = PunycodeSyntaxRefusal | PunycodeLimitRefusal;

/**
 * Every refusal of a Punycode read: a {@link PunycodeSyntaxError} or a {@link PunycodeLimitError}.
 * A minor version may add a kind; a caller that matches every kind keeps a default case.
 */
export type PunycodeParserError = PunycodeSyntaxError | PunycodeLimitError;

/** Whether `error` is a refusal of a Punycode read, of any kind: what catching them all is. */
export function isPunycodeParserError(error: unknown): error is PunycodeParserError {
  return error instanceof PunycodeSyntaxError || error instanceof PunycodeLimitError;
}

/**
 * What was wrong with a text refused as a host name or as a host, with the index each reports.
 *
 * **The order a name is judged in**, which decides the reason where text breaks two rules: the
 * whole text (`EMPTY`, `PERCENT_ENCODED`, `TRAILING_DOT`); then each label from the left, wholly
 * before the next; then the name (`LAST_LABEL_DIGIT`, `BIDI_RULE`, `NAME_TOO_LONG`). A label is
 * `EMPTY_LABEL`, or `LABEL_TOO_LONG` where its size alone says so, more than 63 characters or more
 * than 59 with one beyond ASCII, so that no longer label is judged further; or else judged by its
 * form, then `LABEL_TOO_LONG` by the size of its A-label. An ASCII label beginning
 * `xn--` (any case) is an A-label: `NOT_AN_A_LABEL` where it does not decode to a label beyond
 * ASCII, its U-label's checks, then `NOT_AN_A_LABEL` where the U-label does not encode back to
 * it. Another ASCII label is an LDH label: `LABEL_CHARACTER`, `LABEL_HYPHEN`, `RESERVED_HYPHENS`.
 * A label beyond ASCII is a U-label, as is an A-label's decoded form: `NOT_NFC`,
 * `RESERVED_HYPHENS`, `LABEL_HYPHEN`, `LEADING_COMBINING_MARK`, `CHARACTER_NOT_PERMITTED`, the last
 * for the first such code point from the left. Each is the answer of the
 * runtime's Unicode version (`idnaUnicodeVersion()`), so a name that holds a character new in a
 * version may be refused by a runtime of an older one, and for another reason.
 * A host is judged `ZONE_IDENTIFIER`, `NOT_IPV6` and `NOT_IPV4` before any of these.
 *
 * - `EMPTY`: the text is empty, and a host name has at least one label; the index is 0.
 * - `PERCENT_ENCODED`: the text holds a `%`, which is URI syntax and no character of a name; the
 *   index is the first.
 * - `TRAILING_DOT`: the text ends with a `.`, and a host name is written without the root's; the
 *   index is the dot.
 * - `EMPTY_LABEL`: a label is empty: the text begins with a dot or holds two together; the index
 *   is the dot ending it.
 * - `NOT_AN_A_LABEL`: a label beginning `xn--` is not the A-label of a U-label; the index is the
 *   label's first character.
 * - `LABEL_CHARACTER`: an LDH label holds a character other than an ASCII letter, digit or hyphen
 *   (RFC 1123 section 2.1); the index is that character.
 * - `LABEL_HYPHEN`: a label begins or ends with a hyphen; the index is the hyphen, the first
 *   where both, or the label's first character where the label is written as an A-label.
 * - `RESERVED_HYPHENS`: a label that is not an A-label has hyphens for its third and fourth
 *   characters (RFC 5890 section 2.3.1, RFC 5891 section 4.2.3.1); the index is the first of them,
 *   or the label's first character where it is written as an A-label.
 * - `NOT_NFC`: a U-label is not in Normalization Form C (RFC 5891 section 5.4); the index is the
 *   label's first character.
 * - `LEADING_COMBINING_MARK`: a U-label begins with a combining mark (RFC 5891 section 4.2.3.2);
 *   the index is the label's first character.
 * - `CHARACTER_NOT_PERMITTED`: a U-label holds a code point IDNA2008 does not permit where it
 *   stands (RFC 5892): `idnaViolation` says which rule. The index is that code point, or the
 *   label's first character where it is written as an A-label. Uppercase beyond ASCII is refused
 *   as this, being `DISALLOWED`.
 * - `LABEL_TOO_LONG`: a label is more than 63 octets in its A-label form; the index is the label's
 *   first character.
 * - `LAST_LABEL_DIGIT`: the last label begins with a digit, which keeps a dotted-quad from ever
 *   being a host name; the index is the last label's first character.
 * - `BIDI_RULE`: the name holds right-to-left text and a label breaks RFC 5893's Bidi rule:
 *   `idnaViolation` says which condition. The index is the first character of the first label
 *   that breaks it.
 * - `NAME_TOO_LONG`: the name is more than 253 octets in its A-label form; it names no place,
 *   and the refusal has no index.
 * - `ZONE_IDENTIFIER`: a host holding `:` or beginning `[` carries a zone identifier, which is
 *   local to one machine; the index is its `%`.
 * - `NOT_IPV6`: a host holding `:` or beginning `[` is not an IPv6 address, bare or in brackets
 *   that close at the end. The index is where RFC 4291 section 2.2's grammar refuses the address;
 *   where it is complete, the character after the `]` that does not end the text, or the text's
 *   length where no `]` closes it.
 * - `NOT_IPV4`: a host of digits and dots alone is not an IPv4 address; the index is where RFC
 *   3986's `IPv4address` refuses it.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type HostSyntaxReason =
  | 'EMPTY'
  | 'PERCENT_ENCODED'
  | 'TRAILING_DOT'
  | 'EMPTY_LABEL'
  | 'NOT_AN_A_LABEL'
  | 'LABEL_CHARACTER'
  | 'LABEL_HYPHEN'
  | 'RESERVED_HYPHENS'
  | 'NOT_NFC'
  | 'LEADING_COMBINING_MARK'
  | 'CHARACTER_NOT_PERMITTED'
  | 'LABEL_TOO_LONG'
  | 'LAST_LABEL_DIGIT'
  | 'BIDI_RULE'
  | 'NAME_TOO_LONG'
  | 'ZONE_IDENTIFIER'
  | 'NOT_IPV6'
  | 'NOT_IPV4';

/**
 * Why and where a text is not a host name, or, read as a host, not a host name or an IP address,
 * as data: what `hostNameRefusal` and `hostRefusal` answer and a {@link HostSyntaxError} states.
 */
export interface HostSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: HostSyntaxReason;
  /**
   * The index, from 0, the {@link reason} names, in the text's UTF-16 units; absent where the
   * reason is `NAME_TOO_LONG`, which names none.
   */
  readonly index?: number;
  /**
   * What is wrong, for a person, as a predicate on the text that names a label by its index. Its
   * words may change, and it holds nothing of the text.
   */
  readonly detail: string;
  /**
   * The IDNA2008 rule broken, frozen, its index in the label judged, for
   * `CHARACTER_NOT_PERMITTED` and `BIDI_RULE`; absent for every other reason.
   */
  readonly idnaViolation?: IdnaViolation;
}

/** Thrown when text is not a host name, or, read as a host, not a host name or an IP address. */
export class HostSyntaxError extends SyntaxError {
  override readonly name = 'HostSyntaxError';

  /** Why the text was refused. */
  readonly reason: HostSyntaxReason;

  /**
   * The index, from 0, the {@link reason} names, absent where it names none (`NAME_TOO_LONG`).
   * It counts UTF-16 units, what `String.prototype.charAt` takes: a label before it may hold a
   * supplementary character, which is two. ASCII letters are folded before a label is judged,
   * which moves no index. Where it is absent the error has no such property, so `'index' in
   * error` is false.
   */
  declare readonly index?: number;

  /**
   * What is wrong, for a person, as a predicate on the text that names a label by its index:
   * `has a label at index 4 that begins or ends with a hyphen`. Its words may change; it is not
   * the contract and not a format to parse. It holds nothing of the text, as the message does not.
   */
  readonly detail: string;

  /**
   * The IDNA2008 rule broken, its index in the label judged -- the U-label, where the text wrote
   * an A-label -- for `CHARACTER_NOT_PERMITTED` and `BIDI_RULE`; absent for every other reason.
   */
  declare readonly idnaViolation?: IdnaViolation;

  constructor(
    form: 'a host name' | 'a host',
    reason: HostSyntaxReason,
    index: number | undefined,
    detail: string,
    idnaViolation?: IdnaViolation,
  ) {
    super(`not ${form}: ${words(reason)}${at(index)}`);
    this.reason = reason;
    if (index !== undefined) {
      this.index = index;
    }
    this.detail = detail;
    if (idnaViolation !== undefined) {
      this.idnaViolation = idnaViolation;
    }
  }
}

/**
 * The option that refused a host name:
 *
 * - `ALLOW_IDN`: the name holds an internationalized label, and `allowIdn` is false.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type HostNameConstraint = 'ALLOW_IDN';

/**
 * The option of a parser that refused the host name a text spells, as data: what a
 * {@link HostNameConstraintError} states.
 */
export interface HostNameConstraintRefusal {
  /** The option that refused the name. */
  readonly constraint: HostNameConstraint;
}

/**
 * Why a host name parser refused a text, as data: `'reason' in refusal` where the text is not a
 * host name, `'constraint' in refusal` where it is and an option refused it.
 */
export type HostNameRefusal = HostSyntaxRefusal | HostNameConstraintRefusal;

/** Thrown by a configured host name parser when the text is a host name an option refuses. */
export class HostNameConstraintError extends RangeError {
  override readonly name = 'HostNameConstraintError';

  /** The option that refused the name. */
  readonly constraint: HostNameConstraint;

  constructor(constraint: HostNameConstraint) {
    super('the host name is internationalized, and only ASCII labels are admitted');
    this.constraint = constraint;
  }
}

/**
 * Every refusal of a host name or a host read: a {@link HostSyntaxError} or a
 * {@link HostNameConstraintError}. A minor version may add a kind; a caller that matches every kind
 * keeps a default case.
 */
export type HostParserError = HostSyntaxError | HostNameConstraintError;

/** Whether `error` is a refusal of a host name or a host read, of any kind. */
export function isHostParserError(error: unknown): error is HostParserError {
  return error instanceof HostSyntaxError || error instanceof HostNameConstraintError;
}

/** Which RFC's grammar a reference is read under: RFC 3986's, or RFC 3987's. */
export type IriGrammar = 'URI' | 'IRI';

/**
 * What was wrong with a text refused as a URI reference or an IRI reference, with the index each
 * reports.
 *
 * **The order a reference is judged in**, which decides the reason where text breaks two rules:
 * under the URI grammar, `NON_ASCII` before anything else; then the components from the left,
 * each wholly before the next -- the authority (userinfo, host, port), the path, the query, the
 * fragment. The delimiters are found first and each component's characters judged over its span,
 * so a refusal in one component is reported whatever follows it.
 *
 * - `NON_ASCII`: under the URI grammar, a character beyond US-ASCII, which RFC 3986 section 2
 *   admits nowhere; the index is the first such character.
 * - `CHARACTER`: an ASCII character the component it stands in may not hold, a `%` apart; the
 *   index is that character.
 * - `PERCENT_ENCODING`: a `%` not followed by two hexadecimal digits in its component; the index
 *   is the `%`.
 * - `PRIVATE_USE`: under the IRI grammar, a private-use character (`iprivate`) outside the query,
 *   which RFC 3987 section 2.2 admits only there; the index is that character.
 * - `NOT_UCSCHAR`: under the IRI grammar, a character beyond US-ASCII that is neither `ucschar`
 *   nor `iprivate` -- a noncharacter, a surrogate standing alone, a control; the index is that
 *   character.
 * - `UNCLOSED_IP_LITERAL`: a `[` opening an IP literal with no `]` in the authority; the index
 *   is the `[`.
 * - `AFTER_IP_LITERAL`: a character other than `:` after an IP literal's `]`; the index is that
 *   character.
 * - `IPV6_ADDRESS`: an IP literal that is not RFC 4291 section 2.2's IPv6 address and does not
 *   begin `v`; the index is the literal's first character, after the `[`.
 * - `IP_FUTURE`: an IP literal beginning `v` or `V` that is not RFC 3986 section 3.2.2's
 *   `IPvFuture`; the index is the literal's first character, after the `[`.
 * - `PORT`: a port holding other than digits; the index is the first character that is not one.
 * - `COLON_IN_FIRST_SEGMENT`: a reference with neither scheme nor authority whose first path
 *   segment holds a `:`, which RFC 3986 section 4.2 refuses so that it cannot read as a scheme;
 *   the index is the `:`.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type IriSyntaxReason =
  | 'NON_ASCII'
  | 'CHARACTER'
  | 'PERCENT_ENCODING'
  | 'PRIVATE_USE'
  | 'NOT_UCSCHAR'
  | 'UNCLOSED_IP_LITERAL'
  | 'AFTER_IP_LITERAL'
  | 'IPV6_ADDRESS'
  | 'IP_FUTURE'
  | 'PORT'
  | 'COLON_IN_FIRST_SEGMENT';

/**
 * Why and where a text is not a reference under the grammar asked for, as data: what
 * `uriRefusal` and `iriRefusal` answer and an {@link IriSyntaxError} states.
 */
export interface IriSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: IriSyntaxReason;
  /** The index, from 0, the {@link reason} names, counted in UTF-16 units of the text given. */
  readonly index: number;
  /**
   * What is wrong, for a person, as a predicate on the text that names a place by its index. Its
   * words may change, and it holds nothing of the text.
   */
  readonly detail: string;
}

/**
 * Thrown when text is not a URI reference (RFC 3986) or an IRI reference (RFC 3987) under the
 * grammar asked for.
 */
export class IriSyntaxError extends SyntaxError {
  override readonly name = 'IriSyntaxError';

  /** Why the text was refused. */
  readonly reason: IriSyntaxReason;

  /** The index, from 0, the {@link reason} names, counted in UTF-16 units of the text given. */
  readonly index: number;

  /**
   * What is wrong, for a person, as a predicate on the text that names a place by its index, so
   * that a caller can lead with its own subject: `has a character at index 8 that a URI may not
   * hold in the host`. Its words may change; it is not the contract and not a format to parse. It
   * holds nothing of the text, as the message does not.
   */
  readonly detail: string;

  constructor(grammar: IriGrammar, reason: IriSyntaxReason, index: number, detail: string) {
    super(
      `not ${grammar === 'URI' ? 'a URI' : 'an IRI'} reference: ${words(reason)} at index ` +
        String(index),
    );
    this.reason = reason;
    this.index = index;
    this.detail = detail;
  }
}

/**
 * The option that refused a text as a reference, or the reference it is, in the order a parser
 * judges them: the two lengths before the text is read, and the rest of the reference it is.
 *
 * - `MIN_LENGTH`: the text is shorter than `minLength`, whatever it holds.
 * - `MAX_LENGTH`: the text is longer than `maxLength`, whatever it holds.
 * - `ALLOW_RELATIVE`: the reference is relative, and `allowRelative` is false.
 * - `SCHEMES`: the reference has no scheme, or one outside `schemes`, where that list is given.
 * - `ALLOW_FRAGMENT`: the reference has a fragment, an empty one included, and `allowFragment`
 *   is false.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type IriConstraint = LengthConstraint | 'ALLOW_RELATIVE' | 'SCHEMES' | 'ALLOW_FRAGMENT';

/**
 * The option that refused a text, or the reference it is, as data: what an
 * {@link IriConstraintError} states.
 */
export interface IriConstraintRefusal {
  /** The option that refused it. */
  readonly constraint: IriConstraint;
  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for every other constraint.
   */
  readonly bound?: number;
}

/**
 * Why a text was refused as a reference, as data: `'reason' in refusal` where it is not one under
 * the grammar, `'constraint' in refusal` where an option refused its length or the reference it is.
 */
export type IriRefusal = IriSyntaxRefusal | IriConstraintRefusal;

/**
 * Thrown when an option refuses a text's length, by default a length above 8,192, or the reference
 * the text is.
 */
export class IriConstraintError extends RangeError {
  override readonly name = 'IriConstraintError';

  /** The option that refused it. */
  readonly constraint: IriConstraint;

  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for every other constraint, and then the error
   * has no such property, so `'bound' in error` is false.
   */
  declare readonly bound?: number;

  /** @param bound the figure the length was held to */
  constructor(constraint: LengthConstraint, bound: number);
  /** @param noScheme for `SCHEMES`, whether the reference has no scheme */
  constructor(constraint: Exclude<IriConstraint, LengthConstraint>, noScheme?: boolean);
  constructor(constraint: IriConstraint, about?: boolean | number) {
    super(iriConstraintText(constraint, about));
    this.constraint = constraint;
    if (typeof about === 'number') {
      this.bound = about;
    }
  }
}

function iriConstraintText(constraint: IriConstraint, about: boolean | number | undefined): string {
  switch (constraint) {
    case 'MIN_LENGTH':
    case 'MAX_LENGTH':
      return `the text ${brokenLengthText(constraint, typeof about === 'number' ? about : undefined)}`;
    case 'ALLOW_RELATIVE':
      return 'the reference is relative, and a scheme is required';
    case 'SCHEMES':
      return about === true
        ? 'the reference has no scheme, and one of a list is required'
        : 'the reference has a scheme outside the list admitted';
    case 'ALLOW_FRAGMENT':
      return 'the reference has a fragment, which is refused';
  }
}

/**
 * Every refusal of a URI or IRI reference read: an {@link IriSyntaxError} or an
 * {@link IriConstraintError}. A minor version may add a kind; a caller that matches every kind
 * keeps a default case.
 */
export type IriReferenceParserError = IriSyntaxError | IriConstraintError;

/** Whether `error` is a refusal of a reference read, of any kind: what catching them all is. */
export function isIriReferenceParserError(error: unknown): error is IriReferenceParserError {
  return error instanceof IriSyntaxError || error instanceof IriConstraintError;
}

/**
 * What was wrong with a text refused as a mailbox.
 *
 * **The order a mailbox is judged in**, which decides the reason where text breaks two rules: the
 * local part from the left up to the first `@`, refused at its first fault; then `MISSING_AT`,
 * `LOCAL_PART_TOO_LONG` and `EMPTY_DOMAIN`; then a second `@`; then, without
 * `allowInternationalized`, a character beyond US-ASCII in the domain; then the domain as a host
 * name. Under `allowDotAtomDomain` the whole text is read from the left, the domain as the local
 * part is, and the two length reasons do not arise.
 *
 * - `MISSING_AT`: the text ends with no `@`, each of its characters `atext` or a dot that follows
 *   an atom; the index is the text's length.
 * - `SECOND_AT`: an `@` after the first; the index is that `@`.
 * - `EMPTY_LOCAL_PART`: the text begins with the `@`; the index is that `@`.
 * - `EMPTY_DOMAIN`: the text ends with the `@`; the index is the text's length.
 * - `EMPTY_ATOM`: a dot that begins the local part, follows a dot, or ends the local part, and
 *   the domain's too under `allowDotAtomDomain`: an atom with no character. The index is where
 *   the atom's first character belongs, which holds the dot, the `@`, or is the text's length.
 * - `CHARACTER`: a character other than `atext`, `.` or `@` in the local part, or in the domain
 *   under `allowDotAtomDomain`; or, without `allowInternationalized`, a character beyond US-ASCII
 *   in a host-name domain. Beyond US-ASCII, `atext` under that option is any character but a
 *   surrogate standing alone. The index is that character, the first unit of a surrogate pair.
 * - `LOCAL_PART_TOO_LONG`: the local part is more than 64 octets of UTF-8 (RFC 5321 section
 *   4.5.3.1.1); it names no place, and the refusal has no index.
 * - `DOMAIN`: the domain is not a host name, as `parseHostName` judges one; the index is where
 *   that judgement refuses it, counted from the mailbox's start, and the `cause` is its
 *   {@link HostSyntaxError}.
 * - `DOMAIN_TOO_LONG`: the domain is a host name of more than 253 octets in its A-label form,
 *   beyond RFC 5321 section 4.5.3.1.2's 255 with the root; it names no place, and the refusal
 *   has no index.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type MailboxSyntaxReason =
  | 'MISSING_AT'
  | 'SECOND_AT'
  | 'EMPTY_LOCAL_PART'
  | 'EMPTY_DOMAIN'
  | 'EMPTY_ATOM'
  | 'CHARACTER'
  | 'LOCAL_PART_TOO_LONG'
  | 'DOMAIN'
  | 'DOMAIN_TOO_LONG';

const MAILBOX_MESSAGES: Readonly<Record<MailboxSyntaxReason, string>> = Object.freeze({
  MISSING_AT: "expected '@'",
  SECOND_AT: "expected one '@'",
  EMPTY_LOCAL_PART: "expected a local part before '@'",
  EMPTY_DOMAIN: "expected a domain after '@'",
  EMPTY_ATOM: 'expected an atom',
  CHARACTER: "expected an atext character, '.' or '@'",
  LOCAL_PART_TOO_LONG: 'expected a local part of at most 64 octets',
  DOMAIN: 'expected a host name as the domain',
  DOMAIN_TOO_LONG: 'expected a domain of at most 253 octets',
});

/**
 * Why and where a text is not a mailbox under the options it was read with, as data: what
 * `mailboxRefusal` and a mailbox parser's `refusal` answer and a {@link MailboxSyntaxError}
 * states.
 */
export interface MailboxSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: MailboxSyntaxReason;
  /**
   * The index, from 0, the {@link reason} names, in the text's UTF-16 units; absent where the
   * reason is `LOCAL_PART_TOO_LONG` or `DOMAIN_TOO_LONG`, which name none.
   */
  readonly index?: number;
  /**
   * The domain's own refusal where the {@link reason} is `DOMAIN` or `DOMAIN_TOO_LONG`, as data
   * and frozen, its index counted from the domain's start, and otherwise absent: what the error's
   * `cause` states.
   */
  readonly cause?: HostSyntaxRefusal;
}

/** Thrown when text is not a mailbox under the options it was read with. */
export class MailboxSyntaxError extends SyntaxError {
  override readonly name = 'MailboxSyntaxError';

  /** Why the text was refused. */
  readonly reason: MailboxSyntaxReason;

  /**
   * The index, from 0, the {@link reason} names, absent where it names none
   * (`LOCAL_PART_TOO_LONG`, `DOMAIN_TOO_LONG`). It counts UTF-16 units, what
   * `String.prototype.charAt` takes: under `allowInternationalized` a character before it may be
   * a supplementary one, which is two. Where it is absent the error has no such property, so
   * `'index' in error` is false.
   */
  declare readonly index?: number;

  /**
   * The domain's own refusal where the {@link reason} is `DOMAIN` or `DOMAIN_TOO_LONG`, its
   * index counted from the domain's start, and otherwise absent.
   */
  declare readonly cause?: HostSyntaxError;

  constructor(reason: MailboxSyntaxReason, index: number | undefined, cause?: HostSyntaxError) {
    super(
      `not a mailbox: ${MAILBOX_MESSAGES[reason]}${at(index)}`,
      cause === undefined ? undefined : { cause },
    );
    this.reason = reason;
    if (index !== undefined) {
      this.index = index;
    }
  }
}

/**
 * The option on a text's length that refused it as a mailbox, in the order a parser judges them,
 * before the text is read. A parser has either only with `allowDotAtomDomain`:
 *
 * - `MIN_LENGTH`: the text is shorter than `minLength`, whatever it holds.
 * - `MAX_LENGTH`: the text is longer than `maxLength`, whatever it holds.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type MailboxConstraint = LengthConstraint;

/** The option that refused a text's length, as data: what {@link MailboxConstraintError} states. */
export interface MailboxConstraintRefusal {
  /** The option that refused it. */
  readonly constraint: MailboxConstraint;
  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for any other constraint a minor version adds.
   */
  readonly bound?: number;
}

/**
 * Why a mailbox parser refused a text, as data: `'reason' in refusal` where the text is not a
 * mailbox under its options, `'constraint' in refusal` where an option refused its length.
 */
export type MailboxRefusal = MailboxSyntaxRefusal | MailboxConstraintRefusal;

/**
 * Thrown by a mailbox parser with `allowDotAtomDomain` when a text is of a length its options
 * refuse, by default one above 1,024.
 */
export class MailboxConstraintError extends RangeError {
  override readonly name = 'MailboxConstraintError';

  /** The option that refused the text. */
  readonly constraint: MailboxConstraint;

  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for any other constraint a minor version adds,
   * and then the error has no such property, so `'bound' in error` is false.
   */
  declare readonly bound?: number;

  /** @param bound the figure the length was held to */
  constructor(constraint: MailboxConstraint, bound: number) {
    super(`the text ${brokenLengthText(constraint, bound)}`);
    this.constraint = constraint;
    this.bound = bound;
  }
}

/**
 * Every refusal of a mailbox read: a {@link MailboxSyntaxError} or a
 * {@link MailboxConstraintError}. A minor version may add a kind; a caller that matches every kind
 * keeps a default case.
 */
export type MailboxParserError = MailboxSyntaxError | MailboxConstraintError;

/** Whether `error` is a refusal of a mailbox read, of any kind: what catching them all is. */
export function isMailboxParserError(error: unknown): error is MailboxParserError {
  return error instanceof MailboxSyntaxError || error instanceof MailboxConstraintError;
}

/**
 * What was wrong with a text refused as a host and port, judged in this order: the delimiters,
 * the host, the port's characters, the port's value. A text beginning `[` has its host to the
 * first `]`; any other has it to the first `:`.
 *
 * - `UNCLOSED_IP_LITERAL`: the text begins `[` and holds no `]`; the index is the `[`.
 * - `AFTER_IP_LITERAL`: a character other than `:` follows the first `]`; the index is that
 *   character.
 * - `UNBRACKETED_IPV6`: the text does not begin `[` and holds a second `:`, as an IPv6 address
 *   does: one is written in brackets before a port (RFC 3986 section 3.2.2), where the colons
 *   would otherwise be ambiguous. The index is the second `:`.
 * - `HOST`: the host is not one as `parseHost` reads a host, an empty one included. The index is
 *   where that refuses it, counted from the text's start, and the `cause` is its
 *   `HostSyntaxError`.
 * - `HOST_TOO_LONG`: the host is a host name of more than 253 octets in its A-label form; it
 *   names no place, and the refusal has no index. The `cause` is the host's `NAME_TOO_LONG`.
 * - `PORT`: the port holds a character other than an ASCII digit; the index is that character.
 * - `PORT_RANGE`: the port is digits alone and above 65535; the index is its first digit.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type HostPortSyntaxReason =
  | 'UNCLOSED_IP_LITERAL'
  | 'AFTER_IP_LITERAL'
  | 'UNBRACKETED_IPV6'
  | 'HOST'
  | 'HOST_TOO_LONG'
  | 'PORT'
  | 'PORT_RANGE';

const HOST_PORT_MESSAGES: Readonly<Record<HostPortSyntaxReason, string>> = Object.freeze({
  UNCLOSED_IP_LITERAL: "expected ']' to close the IPv6 address",
  AFTER_IP_LITERAL: "expected ':' or the end after the IPv6 address",
  UNBRACKETED_IPV6: 'expected an IPv6 address in brackets',
  HOST: 'expected a host',
  HOST_TOO_LONG: 'expected a host name of at most 253 octets',
  PORT: 'expected a port of digits',
  PORT_RANGE: 'expected a port of at most 65535',
});

/**
 * Why and where a text is not a host and port, as data: what `hostPortRefusal` answers and a
 * {@link HostPortSyntaxError} states.
 */
export interface HostPortSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: HostPortSyntaxReason;
  /**
   * The index, from 0, the {@link reason} names, in the text's UTF-16 units; absent where the
   * reason is `HOST_TOO_LONG`, which names none.
   */
  readonly index?: number;
  /**
   * The host's own refusal where the {@link reason} is `HOST` or `HOST_TOO_LONG`, as data and
   * frozen, its index counted from the host's start, and otherwise absent: what the error's
   * `cause` states.
   */
  readonly cause?: HostSyntaxRefusal;
}

/** Thrown when text is not a host and port: `host`, or `host:port`, with no userinfo. */
export class HostPortSyntaxError extends SyntaxError {
  override readonly name = 'HostPortSyntaxError';

  /** Why the text was refused. */
  readonly reason: HostPortSyntaxReason;

  /**
   * The index, from 0, the {@link reason} names, in the text's UTF-16 units, absent where it
   * names none. Where it is absent the error has no such property, so `'index' in error` is
   * false.
   */
  declare readonly index?: number;

  /**
   * The host's own refusal where the {@link reason} is `HOST` or `HOST_TOO_LONG`, and otherwise
   * absent.
   */
  declare readonly cause?: HostSyntaxError;

  constructor(reason: HostPortSyntaxReason, index: number | undefined, cause?: HostSyntaxError) {
    super(
      `not a host and port: ${HOST_PORT_MESSAGES[reason]}${at(index)}`,
      cause === undefined ? undefined : { cause },
    );
    this.reason = reason;
    if (index !== undefined) {
      this.index = index;
    }
  }
}

/**
 * The option that refused a host and port, in the order a parser judges them:
 *
 * - `ALLOW_IDN`: the host is an internationalized host name, and `allowIdn` is false.
 * - `ALLOW_NO_PORT`: there is no port, `host` and `host:` alike, and `allowNoPort` is false.
 * - `MIN_PORT`: the port is below `minPort`.
 * - `MAX_PORT`: the port is above `maxPort`.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type HostPortConstraint = 'ALLOW_IDN' | 'ALLOW_NO_PORT' | 'MIN_PORT' | 'MAX_PORT';

const HOST_PORT_CONSTRAINT_MESSAGES: Readonly<Record<HostPortConstraint, string>> = Object.freeze({
  ALLOW_IDN: 'the host is an internationalized host name, and only ASCII labels are admitted',
  ALLOW_NO_PORT: 'the host has no port, and one is required',
  MIN_PORT: 'the port is below the minimum',
  MAX_PORT: 'the port is above the maximum',
});

/**
 * The option of a parser that refused the host and port a text names, as data: what a
 * {@link HostPortConstraintError} states.
 */
export interface HostPortConstraintRefusal {
  /** The option that refused the value. */
  readonly constraint: HostPortConstraint;
}

/**
 * Why a host and port parser refused a text, as data: `'reason' in refusal` where the text is
 * not a host and port, `'constraint' in refusal` where it is and an option refused it.
 */
export type HostPortRefusal = HostPortSyntaxRefusal | HostPortConstraintRefusal;

/** Thrown by a configured host and port parser when the text is one an option refuses. */
export class HostPortConstraintError extends RangeError {
  override readonly name = 'HostPortConstraintError';

  /** The option that refused the value. */
  readonly constraint: HostPortConstraint;

  constructor(constraint: HostPortConstraint) {
    super(HOST_PORT_CONSTRAINT_MESSAGES[constraint]);
    this.constraint = constraint;
  }
}

/**
 * Every refusal of a host and port read: a {@link HostPortSyntaxError} or a
 * {@link HostPortConstraintError}. A minor version may add a kind; a caller that matches every
 * kind keeps a default case.
 */
export type HostPortParserError = HostPortSyntaxError | HostPortConstraintError;

/** Whether `error` is a refusal of a host and port read, of any kind: what catching them all is. */
export function isHostPortParserError(error: unknown): error is HostPortParserError {
  return error instanceof HostPortSyntaxError || error instanceof HostPortConstraintError;
}

/**
 * What was wrong with a text refused as a URI Template (RFC 6570 section 2), judged from the
 * left, each expression wholly before what follows it.
 *
 * - `LITERAL`: outside an expression, an ASCII character no literal may be (section 2.1): a
 *   control, a space, `"`, `'`, `<`, `>`, `\`, `^`, `` ` ``, `|` or `}`. The index is that
 *   character.
 * - `NOT_UCSCHAR`: outside an expression, a character beyond ASCII that is neither `ucschar` nor
 *   `iprivate` (RFC 3987): a noncharacter, a surrogate standing alone. The index is that
 *   character.
 * - `PERCENT_ENCODING`: a `%` not followed by two hexadecimal digits, in a literal or in a
 *   variable name; the index is the `%`.
 * - `UNCLOSED_EXPRESSION`: a `{` with no `}` after it; the index is the `{`.
 * - `RESERVED_OPERATOR`: an expression begins with an operator section 2.2 reserves, `=`, `,`,
 *   `!`, `@` or `|`; the index is the operator.
 * - `VARIABLE_NAME`: a variable name is empty, holds a character that is not `varchar`, or begins
 *   or ends with a `.` or holds two together (section 2.3); the index is that `.`, the second of
 *   two, the character ending an empty name, or the character that is not `varchar`.
 * - `MODIFIER`: a prefix's `max-length` is not 1 to 9999 written without a leading zero (section
 *   2.4.1), or a modifier is followed by anything but `,` or `}`, a second modifier included;
 *   the index is the first character out of place.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type UriTemplateSyntaxReason =
  | 'LITERAL'
  | 'NOT_UCSCHAR'
  | 'PERCENT_ENCODING'
  | 'UNCLOSED_EXPRESSION'
  | 'RESERVED_OPERATOR'
  | 'VARIABLE_NAME'
  | 'MODIFIER';

/**
 * Why and where a text is not a URI Template, as data: what `uriTemplateRefusal` answers and a
 * {@link UriTemplateSyntaxError} states.
 */
export interface UriTemplateSyntaxRefusal {
  /** Why the text was refused. */
  readonly reason: UriTemplateSyntaxReason;
  /** The index, in UTF-16 units from 0, the {@link reason} names. */
  readonly index: number;
}

/** Thrown when text is not a URI Template (RFC 6570). */
export class UriTemplateSyntaxError extends SyntaxError {
  override readonly name = 'UriTemplateSyntaxError';

  /** Why the text was refused. */
  readonly reason: UriTemplateSyntaxReason;

  /** The index, in UTF-16 units from 0, the {@link reason} names. */
  readonly index: number;

  constructor(reason: UriTemplateSyntaxReason, index: number) {
    super(`not a URI Template: ${words(reason)}${at(index)}`);
    this.reason = reason;
    this.index = index;
  }
}

/**
 * The option that refused a text as a template, or the template it is, in the order a parser judges
 * them: the two lengths before the text is read.
 *
 * - `MIN_LENGTH`: the text is shorter than `minLength`, whatever it holds.
 * - `MAX_LENGTH`: the text is longer than `maxLength`, whatever it holds.
 * - `MAX_LEVEL`: the template's level (RFC 6570 section 1.2) is above `maxLevel`.
 *
 * A minor version may add a constraint;
 * a caller that matches every constraint keeps a default case.
 */
export type UriTemplateConstraint = LengthConstraint | 'MAX_LEVEL';

/**
 * The option that refused a text, or the template it is, as data: what a
 * {@link UriTemplateConstraintError} states.
 */
export interface UriTemplateConstraintRefusal {
  /** The option that refused it. */
  readonly constraint: UriTemplateConstraint;
  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for every other constraint, `MAX_LEVEL`
   * included.
   */
  readonly bound?: number;
}

/**
 * Why a text was refused as a template, as data: `'reason' in refusal` where it is not one,
 * `'constraint' in refusal` where an option refused its length or the template it is.
 */
export type UriTemplateRefusal = UriTemplateSyntaxRefusal | UriTemplateConstraintRefusal;

/**
 * Thrown when an option refuses a text's length, by default a length above 8,192, or the template
 * the text is.
 */
export class UriTemplateConstraintError extends RangeError {
  override readonly name = 'UriTemplateConstraintError';

  /** The option that refused it. */
  readonly constraint: UriTemplateConstraint;

  /**
   * The figure the text's length was held to, in code points, for `MIN_LENGTH` and `MAX_LENGTH`:
   * the parser's `minLength` or `maxLength`. Absent for every other constraint, `MAX_LEVEL`
   * included, and then the error has no such property, so `'bound' in error` is false.
   */
  declare readonly bound?: number;

  /**
   * @param level the template's level
   * @param maxLevel the option's value
   */
  constructor(constraint: 'MAX_LEVEL', level: UriTemplateLevel, maxLevel: UriTemplateLevel);
  /** @param bound the figure the length was held to */
  constructor(constraint: LengthConstraint, bound: number);
  constructor(constraint: UriTemplateConstraint, levelOrBound: number, maxLevel?: number) {
    super(
      constraint === 'MAX_LEVEL'
        ? `the template is of level ${String(levelOrBound)}, above the maximum, level ` +
            String(maxLevel)
        : `the text ${brokenLengthText(constraint, levelOrBound)}`,
    );
    this.constraint = constraint;
    if (constraint !== 'MAX_LEVEL') {
      this.bound = levelOrBound;
    }
  }
}

/**
 * Every refusal of a URI Template read: a {@link UriTemplateSyntaxError} or a
 * {@link UriTemplateConstraintError}. A refusal of an expansion, a
 * {@link UriTemplateExpansionError}, is none of them. A minor version may add a kind; a caller that
 * matches every kind keeps a default case.
 */
export type UriTemplateParserError = UriTemplateSyntaxError | UriTemplateConstraintError;

/** Whether `error` is a refusal of a URI Template read, of any kind: what catching them all is. */
export function isUriTemplateParserError(error: unknown): error is UriTemplateParserError {
  return error instanceof UriTemplateSyntaxError || error instanceof UriTemplateConstraintError;
}

/**
 * Why a template's expansion was refused, a value being one it cannot expand:
 *
 * - `PREFIX_OF_COMPOSITE`: a prefix modifier (`{x:3}`) applies to a list or an associative
 *   array, which RFC 6570 section 2.4.1 says it is not applicable to.
 * - `NOT_UNICODE`: a value, a list's member, or an associative array's name or value holds a
 *   surrogate standing alone, which no UTF-8 encodes.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type UriTemplateExpansionReason = 'PREFIX_OF_COMPOSITE' | 'NOT_UNICODE';

/**
 * Thrown when a template's expansion is refused. The refusal is whole: no part of the expansion
 * is returned, which section 3 leaves to "diagnostic use".
 */
export class UriTemplateExpansionError extends RangeError {
  override readonly name = 'UriTemplateExpansionError';

  /** Why the expansion was refused. */
  readonly reason: UriTemplateExpansionReason;

  /**
   * The index, in UTF-16 units from 0, of the refused variable's name in the template, which
   * names the variable: the error holds nothing of the template or of a value.
   */
  readonly index: number;

  constructor(reason: UriTemplateExpansionReason, index: number) {
    super(
      `cannot expand the variable at index ${String(index)}: ` +
        (reason === 'PREFIX_OF_COMPOSITE'
          ? 'a prefix applies to a string, and the value is a list or an associative array'
          : 'the value holds a surrogate standing alone'),
    );
    this.reason = reason;
    this.index = index;
  }
}
