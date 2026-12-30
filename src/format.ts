/**
 * What every format of the library shares: the checks of a read's arguments, the answer a quiet
 * judgement gives in place of a refusal, a refusal given in a format's options, and a value
 * function's answer.
 *
 * A range that is none is the caller's fault and no refusal of the text, so it is the host's error
 * for an argument out of its range, and is not clamped as `slice` clamps: a clamped range would read
 * another text than the caller named.
 */

/** What a judgement answers where a quiet read or a check is refused. */
export const REFUSED: unique symbol = Symbol('refused');

/** A read's judgement of a text: a write refuses as a read does, but is handed its own text. */
export type Mode = 'read' | 'quiet' | 'write';

/** `text`, where it is a string. */
export function stringOf(text: unknown, name = 'text'): string {
  if (typeof text !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
  return text;
}

/**
 * Throws where `[from, to)` is not a range of `text`: either is no integer, `from` is negative or
 * above `to`, or `to` is past the end.
 */
export function checkRange(text: string, from: number, to: number): void {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from > to ||
    to > text.length
  ) {
    throw new RangeError(
      `[${String(from)}, ${String(to)}) is not a range of a text of ${String(text.length)} UTF-16 units`,
    );
  }
}

/** The end of the range, the text's end where none is given, once the range is checked. */
export function ranged(text: string, from: number, to: number | undefined): number {
  // Only `undefined` is no bound: `null` is no integer, and checkRange refuses it.
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
  const end = to === undefined ? text.length : to;
  checkRange(text, from, end);
  return end;
}

/** The range as a string: the text itself where the range is all of it, so nothing is copied. */
export function sliced(text: string, from: number, to: number): string {
  return from === 0 && to === text.length ? text : text.slice(from, to);
}

/**
 * A refusal given in a format's options, checked when the format is made: an object whose every
 * method the interface declares is a function, or the library's own where none is given.
 */
export function refusalOption<R extends object>(
  option: string,
  given: unknown,
  methods: readonly string[],
  library: R,
): R {
  if (given === undefined) {
    return library;
  }
  if (typeof given !== 'object' || given === null) {
    throw new TypeError(`${option} must be an object of the methods ${methods.join(', ')}`);
  }
  // Each method is read once, here: a getter, or a method reassigned after the format is made,
  // changes nothing. The record calls each with the caller's object as `this`.
  const held: Record<string, (...handed: unknown[]) => unknown> = {};
  for (const method of methods) {
    const call: unknown = (given as Readonly<Record<string, unknown>>)[method];
    if (typeof call !== 'function') {
      throw new TypeError(`${option}.${method} must be a function`);
    }
    held[method] = (...handed: unknown[]): unknown => Reflect.apply(call, given, handed);
  }
  return Object.freeze(held) as unknown as R;
}

/** `value`, where it is a function, as a read is given one. */
export function valueFunction<F>(value: F, name = 'value'): F {
  if (typeof value !== 'function') {
    throw new TypeError(`${name} must be a function`);
  }
  return value;
}

/** What a value function made, which is not `null` or `undefined`. */
export function made<T>(answer: T, name = 'value'): T {
  if (answer === null || answer === undefined) {
    throw new TypeError(`${name}, the value function, answered no value`);
  }
  return answer;
}

/** The options that are lists: each is copied by index, and never through its iterator. */
const LIST_OPTIONS: ReadonlySet<string> = new Set(['within', 'excluding', 'schemes']);

/**
 * The options of 1.0 that a format took and takes no more, each by the option that replaced it.
 * Each was on where unset and narrowed the read when false; its replacement is off where unset
 * and narrows it when true.
 */
export const REMOVED_OPTIONS = {
  allowIdn: 'refuseIdn',
  allowNoPort: 'refuseNoPort',
  allowRelative: 'refuseRelative',
  allowFragment: 'refuseFragment',
} as const;

/** An option of {@link REMOVED_OPTIONS}. */
export type RemovedOption = keyof typeof REMOVED_OPTIONS;

/**
 * A copy of `options`, where it is an object, of the options `names` alone, each read once: what
 * a format is made from and states, so that a getter or an iterator of the caller's runs at most
 * once and cannot hand the format what its checks did not judge. A list, `within`, `excluding`
 * or `schemes`, is read by index over one read of its `length`, a hole being `undefined`; any
 * other value is kept as given, for the format to judge. `Object` answers its argument only where
 * it is an object. An option of `removed` that is given, as anything but `undefined`, is a
 * `TypeError` naming its replacement, so that a caller who narrowed a read by it is told and not
 * widened; the old option is never honoured. Any other option the format does not take is left.
 */
export function optionsOf<O extends object>(
  options: O,
  names: readonly (keyof O & string)[],
  removed: readonly RemovedOption[] = [],
): O {
  if (Object(options) !== options) {
    throw new TypeError('options must be an object');
  }
  for (const old of removed) {
    if ((options as Readonly<Record<string, unknown>>)[old] !== undefined) {
      const replacement = REMOVED_OPTIONS[old];
      throw new TypeError(
        `${old} is no longer an option: ${replacement}: true refuses what ${old}: false refused`,
      );
    }
  }
  const copy: Record<string, unknown> = {};
  for (const name of names) {
    const value: unknown = (options as Readonly<Record<string, unknown>>)[name];
    if (value === undefined) continue;
    copy[name] = LIST_OPTIONS.has(name) && Array.isArray(value) ? listCopy(value) : value;
  }
  return copy as O;
}

/** `list`'s members, by index over one read of its `length`, into an array of the library's. */
function listCopy(list: readonly unknown[]): readonly unknown[] {
  const count = list.length;
  const copy: unknown[] = [];
  for (let i = 0; i < count; i++) copy.push(list[i]);
  return Object.freeze(copy);
}

/** A boolean option as given, `fallback` where it is left out; only `undefined` is left out. */
export function flagOption(value: unknown, option: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') {
    throw new TypeError(`${option} must be a boolean`);
  }
  return value;
}

/** A figure an option is given, or `undefined`; its range is the format's to judge. */
export function numberOption(value: unknown, option: string): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number') {
    throw new TypeError(`${option} must be a number`);
  }
  // Adding 0 makes a figure written -0 the zero every other is.
  return value + 0;
}

/** The 32 bits of four octets from `offset`, the first the most significant, as an unsigned. */
export function bitsOf4(octets: Uint8Array, offset = 0): number {
  return (
    (((octets[offset] ?? 0) << 24) |
      ((octets[offset + 1] ?? 0) << 16) |
      ((octets[offset + 2] ?? 0) << 8) |
      (octets[offset + 3] ?? 0)) >>>
    0
  );
}

/** The 128 bits of sixteen octets, the first the most significant. */
export function bitsOf16(octets: Uint8Array): bigint {
  let bits = 0n;
  for (let i = 0; i < 16; i++) {
    bits = (bits << 8n) | BigInt(octets[i] ?? 0);
  }
  return bits;
}

/** Whether `address` is the 32 bits of an IPv4 address: an integer of 0 to 2^32 - 1. */
export function isIpv4Bits(address: unknown): address is number {
  return Number.isInteger(address) && (address as number) >= 0 && (address as number) <= 0xffffffff;
}

const MOST_128 = (1n << 128n) - 1n;

/** Whether `address` is the 128 bits of an IPv6 address: a `bigint` of 0 to 2^128 - 1. */
export function isIpv6Bits(address: unknown): address is bigint {
  return typeof address === 'bigint' && address >= 0n && address <= MOST_128;
}

/** The four octets of 32 bits, in a new array. */
export function octetsOf4(address: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.of(
    address >>> 24,
    (address >>> 16) & 0xff,
    (address >>> 8) & 0xff,
    address & 0xff,
  );
}

/** The sixteen octets of 128 bits, in a new array. */
export function octetsOf16(address: bigint): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(16);
  let rest = address;
  for (let i = 15; i >= 0; i--) {
    out[i] = Number(rest & 0xffn);
    rest >>= 8n;
  }
  return out;
}

/** Refuses a part of a write that is no IPv4 address's 32 bits. */
export function checkIpv4Bits(address: unknown, name = 'address'): number {
  if (typeof address !== 'number') {
    throw new TypeError(`${name} must be a number`);
  }
  if (!isIpv4Bits(address)) {
    throw new RangeError(`${name} must be an integer of 0 to 2^32 - 1`);
  }
  return address;
}

/** Refuses a part of a write that is no IPv6 address's 128 bits. */
export function checkIpv6Bits(address: unknown, name = 'address'): bigint {
  if (typeof address !== 'bigint') {
    throw new TypeError(`${name} must be a bigint`);
  }
  if (!isIpv6Bits(address)) {
    throw new RangeError(`${name} must be a bigint of 0 to 2^128 - 1`);
  }
  return address;
}

/** The reads every format has, of a judgement `J` of a range, its value, and a value function's. */
export interface Reads {
  readonly read: (text: string, from?: number, to?: number) => unknown;
  readonly tryRead: (text: string, from?: number, to?: number) => unknown;
  readonly readValue: (text: string, value: never, from?: number, to?: number) => unknown;
  readonly tryReadValue: (text: string, value: never, from?: number, to?: number) => unknown;
  readonly readString: (text: string, from?: number, to?: number) => string;
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
}

/**
 * The seven reads of a format from its judgement of a range: `judged` throws the refusal where
 * `mode` is `read`, and answers {@link REFUSED} where it is `quiet`; `answer` makes the library's
 * value of a judgement; `call` hands a value function the judgement's parts, which `checkValue`
 * judges first, a function by default. Each read checks its
 * arguments as the shape says: a text that is no string is a `TypeError` where the read throws and
 * no answer where it is quiet, and a range that is none a `RangeError` from every read.
 */
export function readsOf<J>(
  judged: (text: string, from: number, to: number, mode: Mode) => J | typeof REFUSED,
  answer: (judgement: J, text: string, from: number, to: number) => unknown,
  call: (
    value: (...parts: never[]) => unknown,
    judgement: J,
    text: string,
    from: number,
    to: number,
  ) => unknown,
  checkValue: (value: unknown) => void = valueFunction,
): Reads {
  return {
    read(text: string, from = 0, to?: number): unknown {
      const string = stringOf(text);
      const end = ranged(string, from, to);
      return answer(judged(string, from, end, 'read') as J, string, from, end);
    },
    tryRead(text: string, from = 0, to?: number): unknown {
      if (typeof text !== 'string') return undefined;
      const end = ranged(text, from, to);
      const read = judged(text, from, end, 'quiet');
      return read === REFUSED ? undefined : answer(read, text, from, end);
    },
    readValue(text: string, value: never, from = 0, to?: number): unknown {
      const string = stringOf(text);
      checkValue(value);
      const make = value as (...parts: never[]) => unknown;
      const end = ranged(string, from, to);
      const read = judged(string, from, end, 'read') as J;
      return made(call(make, read, string, from, end));
    },
    tryReadValue(text: string, value: never, from = 0, to?: number): unknown {
      checkValue(value);
      const make = value as (...parts: never[]) => unknown;
      if (typeof text !== 'string') return undefined;
      const end = ranged(text, from, to);
      const read = judged(text, from, end, 'quiet');
      return read === REFUSED ? undefined : made(call(make, read, text, from, end));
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
      return judged(text, from, ranged(text, from, to), 'quiet') !== REFUSED;
    },
  };
}

/** Where an index the grammar names is into a range: moved to the text's start, or none. */
export function moved(index: number | undefined, from: number): number | undefined {
  return index === undefined ? undefined : from + index;
}

/** Whether `text` is ASCII throughout. */
export function isAsciiText(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

/**
 * `detail`, a host's detail of a range that begins at `from`, its label named by its index in the
 * text the read was given, as the error's own index is. An index of a character within a U-label
 * counts from the label's start, and is left as it is.
 */
export function movedDetail(detail: string, from: number): string {
  return from === 0
    ? detail
    : detail.replace(
        /\b(label at index )(\d+)/gu,
        (_whole, words: string, at: string) => `${words}${String(Number(at) + from)}`,
      );
}
