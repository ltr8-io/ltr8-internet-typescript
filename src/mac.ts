/**
 * The EUI-48 and EUI-64 text forms, read and written by a format: six or eight pairs of
 * hexadecimal digits, the first the first octet. RFC 9542 section 1.1 writes each octet as two
 * hexadecimal digits and separates successive octets by a hyphen, for both widths, and that is
 * the text written here, its digits in upper case; `:` is read in the hyphen's place, though the
 * RFC does not write it, and a digit is read in either case. The text keeps one separator
 * throughout, the two being alternatives and not a character class, so a mixed spelling
 * (`AA-BB:CC-DD:EE-FF`) is not an address. A text of one width is not an address of the other.
 */

import {
  InternetTextError,
  MacAddressSyntaxError,
  type InternetTextReason,
  type MacAddressSyntaxReason,
  type MacAddressSyntaxRefusal,
} from './errors.js';
import {
  made,
  optionsOf,
  ranged,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  valueFunction,
  type Mode,
} from './format.js';

/** A digit of another script, a fullwidth one among them, is no digit here. */
function hexDigit(unit: number): number {
  if (unit >= 0x30 && unit <= 0x39) return unit - 0x30;
  if (unit >= 0x61 && unit <= 0x66) return unit - 0x61 + 10;
  if (unit >= 0x41 && unit <= 0x46) return unit - 0x41 + 10;
  return -1;
}

/**
 * Each character up to the form's length is judged before the length, so that a refusal names the
 * same index in every port, whose strings count a character outside ASCII in units of their own.
 */
function scan(
  text: string,
  octets: 6 | 8,
  out: Uint8Array | undefined,
): MacAddressSyntaxRefusal | undefined {
  const length = octets * 3 - 1;
  const end = Math.min(text.length, length);
  let separator = 0;
  for (let i = 0; i < end; i++) {
    const unit = text.charCodeAt(i);
    if (i % 3 === 2) {
      if (i === 2 ? unit !== 0x3a && unit !== 0x2d : unit !== separator) {
        return { reason: 'SEPARATOR', index: i };
      }
      separator = unit;
      continue;
    }
    const digit = hexDigit(unit);
    if (digit < 0) return { reason: 'DIGIT', index: i };
    if (out !== undefined) {
      const at = (i - (i % 3)) / 3;
      out[at] = i % 3 === 0 ? digit << 4 : (out[at] ?? 0) | digit;
    }
  }
  return text.length === length ? undefined : { reason: 'LENGTH', index: end };
}

const UPPER_DIGITS = '0123456789ABCDEF';

/** The text of octets in RFC 9542 section 1.1's notation. */
/**
 * A copy of the octets `given` holds, read once from its own storage, or `undefined` where it is no
 * `Uint8Array`: a typed array of another type, a proxy of one, an array or an object that inherits
 * from one. No getter, `length` among them, and no iterator of the caller's is called.
 */
function octetsSnapshot(given: unknown): Uint8Array | undefined {
  return given instanceof Uint8Array && ArrayBuffer.isView(given)
    ? new Uint8Array(given)
    : undefined;
}

function text(octets: Uint8Array): string {
  let written = '';
  for (let i = 0; i < octets.length; i++) {
    const octet = octets[i] ?? 0;
    if (i > 0) written += '-';
    written += UPPER_DIGITS.charAt(octet >> 4) + UPPER_DIGITS.charAt(octet & 0xf);
  }
  return written;
}

/** The width of an EUI a format reads and writes: EUI-48, six octets, or EUI-64, eight. */
export type EuiWidth = 'EUI_48' | 'EUI_64';

/**
 * Makes the value of an EUI a read admits, from its octets as a number, the first the most
 * significant, as `00-00-5E-00-53-01` is `0x00005E005301n`. Given at the read, it is called once,
 * after the text is judged, and never for a text refused. What it answers is the read's, and it
 * must not answer `null` or `undefined`. It is handed what {@link EuiFormat.writeParts}
 * writes.
 */
export type EuiValue<T> = (address: bigint) => T;

/**
 * What a read of a {@link EuiFormat} throws in place of a text it refuses. Each method is
 * handed what was read, the very text the read was given and the range, then the format that
 * refused, and then why, and answers the error to throw. It is called only where a read refuses,
 * and never by a quiet read or a check.
 */
export interface EuiReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is not an EUI of the format's width, for `reason`
   * at `index`, an index into `text` counted from its start. The width is the format's.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: EuiFormat,
    reason: MacAddressSyntaxReason,
    index: number,
  ): Error;
}

/**
 * What a write of a {@link EuiFormat} throws in place of what it refuses. No method has a
 * default: a caller that answers some kinds as the library does spreads
 * {@link EUI_WRITE_REFUSAL}.
 */
export interface EuiWriteRefusal {
  /**
   * The error for `text`, a text written as given, which the format's read refuses for `reason`
   * at `index`, counted from its start. A write of octets or of a number never reaches it.
   */
  syntax(text: string, format: EuiFormat, reason: MacAddressSyntaxReason, index: number): Error;
  /**
   * The error for octets or a number the form cannot spell at the format's width: `EUI_WIDTH`.
   * Nothing of the value is handed.
   */
  unwritable(format: EuiFormat, reason: InternetTextReason): Error;
}

/**
 * The refusal a format reads with where it is given none: a {@link MacAddressSyntaxError} of the
 * format's width, holding nothing of the text.
 */
export const EUI_READ_REFUSAL: EuiReadRefusal = Object.freeze({
  syntax: (
    _text: string,
    _from: number,
    _to: number,
    format: EuiFormat,
    reason: MacAddressSyntaxReason,
    index: number,
  ) => new MacAddressSyntaxError(reason, index, octetsOfWidth(format.options.width)),
});

/**
 * The refusal a format writes with where it is given none: a {@link MacAddressSyntaxError}, or an
 * {@link InternetTextError} for a value the form cannot spell, holding nothing of the value.
 */
export const EUI_WRITE_REFUSAL: EuiWriteRefusal = Object.freeze({
  syntax: (_text: string, format: EuiFormat, reason: MacAddressSyntaxReason, index: number) =>
    new MacAddressSyntaxError(reason, index, octetsOfWidth(format.options.width)),
  unwritable: (_format: EuiFormat, reason: InternetTextReason) => new InternetTextError(reason),
});

/** The options of a format of EUIs, each at its default where it is left out. */
export interface EuiFormatOptions {
  /** The width read and written: `EUI_48`, the default, or `EUI_64`. */
  readonly width?: EuiWidth;
  /** What a read throws in place of a text it refuses. Default {@link EUI_READ_REFUSAL}. */
  readonly readRefusal?: EuiReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link EUI_WRITE_REFUSAL}. */
  readonly writeRefusal?: EuiWriteRefusal;
}

/** The options a format holds, frozen: its width in force. */
export interface ResolvedEuiFormatOptions {
  readonly width: EuiWidth;
}

/**
 * Reads an EUI-48 or an EUI-64 address and writes it, of one width: made by
 * {@link euiFormat}. It is frozen, holds no state of a read, and its functions need no
 * `this`, so each may be passed on by itself.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given, counted from its start. The value is the address's octets, a
 * new `Uint8Array` the caller may change. A write answers the text in RFC 9542's notation, upper
 * case and hyphens, which the format reads back to the same octets; `readString` and
 * `writeString` keep a text as it was given.
 */
export interface EuiFormat {
  /** The options the format holds. */
  readonly options: ResolvedEuiFormatOptions;
  /**
   * The octets the text over `[from, to)` spells, in a new array.
   *
   * @throws what the format's read refusal answers, by default a `MacAddressSyntaxError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => Uint8Array<ArrayBuffer>;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (
    text: string,
    from?: number,
    to?: number,
  ) => Uint8Array<ArrayBuffer> | undefined;
  /** What `value` makes of the address the text over `[from, to)` spells, as a number. */
  readonly readValue: <T>(text: string, value: EuiValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: EuiValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer octets: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The text of the octets: each as two upper-case hexadecimal digits, a hyphen between them. The
   * array is read and not kept.
   *
   * @throws what the write refusal's `unwritable` answers, `EUI_WIDTH`, where the array does not
   *   hold the format's six or eight octets
   * @throws TypeError if `octets` is not a `Uint8Array`
   */
  readonly write: (octets: Uint8Array) => string;
  /**
   * The text of the address that is `address` as a number, as a value function is handed it.
   *
   * @throws what the write refusal's `unwritable` answers, `EUI_WIDTH`, where `address` is below
   *   0 or at or past 2 to the power of the format's width in bits
   * @throws TypeError if `address` is not a `bigint`
   */
  readonly writeParts: (address: bigint) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the octets. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (octets: Uint8Array) => boolean;
  /**
   * Whether {@link writeParts} would write the number.
   *
   * It answers `false` for what is no bigint, where {@link writeParts} throws `TypeError`.
   */
  readonly isWritableParts: (address: bigint) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

function octetsOfWidth(width: EuiWidth): 6 | 8 {
  return width === 'EUI_48' ? 6 : 8;
}

const READ_METHODS = ['syntax'] as const;
const WRITE_METHODS = ['syntax', 'unwritable'] as const;

/**
 * A format of EUIs of one width. With no option it reads and writes EUI-48, as
 * {@link STANDARD_EUI_FORMAT} does.
 *
 * @throws RangeError if `width` is a string other than `EUI_48` and `EUI_64`
 * @throws TypeError if `options` is not an object, `width` is no string, or a refusal is not an
 *   object whose every method is a function
 */
export function euiFormat(options: EuiFormatOptions = {}): EuiFormat {
  optionsOf(options);
  const width: unknown = options.width ?? 'EUI_48';
  if (width !== 'EUI_48' && width !== 'EUI_64') {
    const message = "width must be 'EUI_48' or 'EUI_64'";
    throw typeof width === 'string' ? new RangeError(message) : new TypeError(message);
  }
  const octets = octetsOfWidth(width);
  const settled: ResolvedEuiFormatOptions = Object.freeze({ width });
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    READ_METHODS,
    EUI_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    WRITE_METHODS,
    EUI_WRITE_REFUSAL,
  );

  /** The octets of the range, or the refusal thrown, or {@link REFUSED} where `mode` is quiet. */
  function judged(
    text: string,
    from: number,
    to: number,
    mode: Mode,
  ): Uint8Array<ArrayBuffer> | typeof REFUSED {
    const out = new Uint8Array(octets);
    const range = sliced(text, from, to);
    const refused = scan(range, octets, out);
    if (refused === undefined) return out;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.syntax(text, from, to, format, refused.reason, from + refused.index)
      : writeRefusal.syntax(text, format, refused.reason, refused.index);
  }

  function valueOf(read: Uint8Array): bigint {
    let address = 0n;
    for (const octet of read) address = (address << 8n) | BigInt(octet);
    return address;
  }

  const most = 1n << BigInt(octets * 8);

  /** The octets of `address`, a `bigint`, or `undefined` where it is past the format's width. */
  function octetsOfParts(address: bigint): Uint8Array | undefined {
    if (address < 0n || address >= most) return undefined;
    const out = new Uint8Array(octets);
    let rest = address;
    for (let i = octets - 1; i >= 0; i--) {
      out[i] = Number(rest & 0xffn);
      rest >>= 8n;
    }
    return out;
  }

  /** A copy of the octets of `given`, which must be a `Uint8Array`. */
  function checkedOctets(given: unknown): Uint8Array {
    const read = octetsSnapshot(given);
    if (read === undefined) {
      throw new TypeError('octets must be a Uint8Array');
    }
    return read;
  }

  const format: EuiFormat = Object.freeze({
    options: settled,
    read(text: string, from = 0, to?: number): Uint8Array<ArrayBuffer> {
      const string = stringOf(text);
      return judged(string, from, ranged(string, from, to), 'read') as Uint8Array<ArrayBuffer>;
    },
    tryRead(text: string, from = 0, to?: number): Uint8Array<ArrayBuffer> | undefined {
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : read;
    },
    readValue<T>(text: string, value: EuiValue<T>, from = 0, to?: number): T {
      const string = stringOf(text);
      const make = valueFunction(value);
      const read = judged(string, from, ranged(string, from, to), 'read') as Uint8Array;
      return made(make(valueOf(read)));
    },
    tryReadValue<T>(text: string, value: EuiValue<T>, from = 0, to?: number): T | undefined {
      const make = valueFunction(value);
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : made(make(valueOf(read)));
    },
    readString(text: string, from = 0, to?: number): string {
      const string = stringOf(text);
      const end = ranged(string, from, to);
      judged(string, from, end, 'read');
      return sliced(string, from, end);
    },
    tryReadString(text: string, from = 0, to?: number): string | undefined {
      if (typeof text !== 'string') return undefined;
      const end = ranged(text, from, to);
      return judged(text, from, end, 'quiet') === REFUSED ? undefined : sliced(text, from, end);
    },
    isValid(text: string, from = 0, to?: number): boolean {
      if (typeof text !== 'string') return false;
      const end = ranged(text, from, to);
      return scan(sliced(text, from, end), octets, undefined) === undefined;
    },
    write(given: Uint8Array): string {
      const read = checkedOctets(given);
      if (read.length !== octets) {
        throw writeRefusal.unwritable(format, 'EUI_WIDTH');
      }
      return text(read);
    },
    writeParts(address: bigint): string {
      if (typeof address !== 'bigint') {
        throw new TypeError('address must be a bigint');
      }
      const read = octetsOfParts(address);
      if (read === undefined) {
        throw writeRefusal.unwritable(format, 'EUI_WIDTH');
      }
      return text(read);
    },
    writeString(given: string): string {
      const string = stringOf(given);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(given: Uint8Array): boolean {
      return octetsSnapshot(given)?.length === octets;
    },
    isWritableParts(address: bigint): boolean {
      return typeof address === 'bigint' && octetsOfParts(address) !== undefined;
    },
    isWritableString(given: string): boolean {
      return typeof given === 'string' && scan(given, octets, undefined) === undefined;
    },
  });
  return format;
}

/** The format of EUI-48 addresses: no option set, and the library's refusals. */
export const STANDARD_EUI_FORMAT: EuiFormat = euiFormat();
