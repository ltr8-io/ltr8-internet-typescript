/**
 * The format of hosts: a host name, an IPv4 address or an IPv6 address, bare or in brackets, read
 * as `Host` describes one and written as its member's canonical text, an IPv6 address
 * unbracketed. It has no option.
 */

import { addressText, readAddress } from './address.js';
import { HostSyntaxError, type HostSyntaxReason } from './errors.js';
import {
  bitsOf16,
  bitsOf4,
  checkIpv4Bits,
  checkIpv6Bits,
  isAsciiText,
  moved,
  movedDetail,
  octetsOf16,
  octetsOf4,
  optionsOf,
  readsOf,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  type Mode,
  checked,
} from './format.js';
import { hostKind, judgeHost, type Host } from './host.js';
import { isRefusal } from './hostName.js';

/**
 * Makes the value of a host a read admits: of a host name from the range of the text it spans and
 * its kind, as a `HostNameValue` does, and of an address from its bits, as an `Ipv4AddressValue`
 * or an `Ipv6AddressValue` does. A read calls one of its methods once for a text it admits, and
 * none for a text it refuses; what it answers must not be `null` or `undefined`.
 */
export interface HostValue<T> {
  /** The value of a host name over `[from, to)` of `text`, as a `HostNameValue` is handed it. */
  name(text: string, from: number, to: number, idn: boolean): T;
  /** The value of an IPv4 address, from its 32 bits. */
  ipv4(address: number): T;
  /** The value of an IPv6 address, bracketed or bare, from its 128 bits. */
  ipv6(address: bigint): T;
}

/**
 * What a read of a {@link HostFormat} throws in place of a text it refuses. It is handed the very
 * text the read was given and the range, then the format, then why, and answers the error to
 * throw. A host format has no option, so it has no constraint to refuse.
 */
export interface HostReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is no host, for `reason` at `index`, an index
   * into `text`; `undefined` where the reason names no place (`NAME_TOO_LONG`).
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: HostFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ): Error;
}

/**
 * What a write of a {@link HostFormat} throws in place of what it refuses: only a text written as
 * given can be refused, since every host and every address's bits have a text.
 */
export interface HostWriteRefusal {
  /** The error for `text`, written as given, which the read refuses for `reason` at `index`. */
  syntax(
    text: string,
    format: HostFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ): Error;
}

/**
 * The error of a host's syntax refusal of `range`, which begins at `from` of the text read: the
 * reason and index handed, and the detail and IDNA2008 violation the judgement of the range gives,
 * which hold nothing of it. The detail names a label by its index in the text read.
 */
export function hostSyntaxErrorOf(
  range: string,
  reason: HostSyntaxReason,
  index: number | undefined,
  from = 0,
): HostSyntaxError {
  const judged = judgeHost(range);
  const fault = isRefusal(judged) && judged.reason === reason ? judged : undefined;
  return new HostSyntaxError(
    'a host',
    reason,
    index,
    fault === undefined ? 'is not a host' : movedDetail(fault.detail, from),
    fault?.idnaViolation,
  );
}

/**
 * The refusal a format reads with where it is given none: a {@link HostSyntaxError}, its detail
 * and IDNA2008 violation found again from the range it is handed, holding nothing of the text.
 */
export const HOST_READ_REFUSAL: HostReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    _format: HostFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ) => hostSyntaxErrorOf(sliced(text, from, to), reason, index, from),
});

/** The refusal a format writes with where it is given none, holding nothing of the value. */
export const HOST_WRITE_REFUSAL: HostWriteRefusal = Object.freeze({
  syntax: (
    text: string,
    _format: HostFormat,
    reason: HostSyntaxReason,
    index: number | undefined,
  ) => hostSyntaxErrorOf(text, reason, index),
});

/** The options of a format of hosts: its refusals alone. */
export interface HostFormatOptions {
  /** What a read throws in place of a text it refuses. Default {@link HOST_READ_REFUSAL}. */
  readonly readRefusal?: HostReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link HOST_WRITE_REFUSAL}. */
  readonly writeRefusal?: HostWriteRefusal;
}

/** The options a host format holds: none. */
export type ResolvedHostFormatOptions = Readonly<Record<string, never>>;

/**
 * Reads a host and writes it: made by {@link hostFormat}. It is frozen, holds no state of a read,
 * and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given. `read` answers the host's canonical text, an address
 * unbracketed and a name in its U-labels; `readString` the text as given. They coincide where the
 * text is already canonical. A write of a host, or of an address's bits, answers the canonical
 * text.
 */
export interface HostFormat {
  /** The options the format holds: none. */
  readonly options: ResolvedHostFormatOptions;
  /**
   * The host the text over `[from, to)` names.
   *
   * @throws what the format's read refusal answers, by default a `HostSyntaxError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   * @throws Error if a label is beyond ASCII and the runtime's Unicode data is too old to judge it
   */
  readonly read: (text: string, from?: number, to?: number) => Host;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => Host | undefined;
  /** What the method of `value` for the host's member makes of it. */
  readonly readValue: <T>(text: string, value: HostValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: HostValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a host: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The host's canonical text, which it is.
   *
   * @throws TypeError if `host` is not a `Host`: a string that is no host's canonical text
   */
  readonly write: (host: Host) => string;
  /**
   * The text of the IPv4 address of these 32 bits, as `HostValue.ipv4` is handed them.
   *
   * @throws TypeError if `address` is not a number
   * @throws RangeError if it is not an integer of 0 to 2^32 - 1
   */
  readonly writeIpv4: (address: number) => string;
  /**
   * The text of the IPv6 address of these 128 bits, as `HostValue.ipv6` is handed them, RFC
   * 5952's and unbracketed.
   *
   * @throws TypeError if `address` is not a bigint
   * @throws RangeError if it is outside 0 to 2^128 - 1
   */
  readonly writeIpv6: (address: bigint) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the host, which it does of every `Host`.
   *
   * It answers `false` for what is no `Host`, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (host: Host) => boolean;
  /**
   * Whether {@link writeIpv4} would write the bits.
   *
   * It answers `false` where {@link writeIpv4} throws `TypeError` or `RangeError`.
   */
  readonly isWritableIpv4: (address: number) => boolean;
  /**
   * Whether {@link writeIpv6} would write the bits.
   *
   * It answers `false` where {@link writeIpv6} throws `TypeError` or `RangeError`.
   */
  readonly isWritableIpv6: (address: bigint) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** Whether `host` is a host's canonical text, as a `Host` is. */
export function isHostValue(host: unknown): host is Host {
  if (typeof host !== 'string') return false;
  const judged = judgeHost(host);
  return !isRefusal(judged) && judged === host;
}

/** What a value function is handed of a host read, its canonical text, over `[from, to)`. */
export function callHost<T>(
  value: HostValue<T>,
  host: Host,
  text: string,
  from: number,
  to: number,
): T {
  switch (hostKind(host)) {
    case 'IPV4':
      return value.ipv4(bitsOf4(readAddress('IPV4', host) as Uint8Array));
    case 'IPV6':
      return value.ipv6(bitsOf16(readAddress('IPV6', host) as Uint8Array));
    case 'HOST_NAME':
      return value.name(text, from, to, !isAsciiText(host));
  }
}

/** Refuses a value function that is no object of the three methods. */
export function checkHostValue(value: unknown, methods: readonly string[]): void {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError(`value must be an object of the methods ${methods.join(', ')}`);
  }
  for (const method of methods) {
    if (typeof (value as Readonly<Record<string, unknown>>)[method] !== 'function') {
      throw new TypeError(`value.${method} must be a function`);
    }
  }
}

const VALUE_METHODS = ['name', 'ipv4', 'ipv6'] as const;
const METHODS = ['syntax'] as const;

/**
 * A format of hosts. It has no option but its refusals; {@link STANDARD_HOST_FORMAT} has the
 * library's.
 *
 * @throws TypeError if `options` is not an object, or a refusal is not an object whose every
 *   method is a function
 */
export function hostFormat(options: HostFormatOptions = {}): HostFormat {
  optionsOf(options);
  const readRefusal = refusalOption('readRefusal', options.readRefusal, METHODS, HOST_READ_REFUSAL);
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    METHODS,
    HOST_WRITE_REFUSAL,
  );

  function judged(text: string, from: number, to: number, mode: Mode): Host | typeof REFUSED {
    const host = judgeHost(sliced(text, from, to));
    if (!isRefusal(host)) return host;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.syntax(text, from, to, format, host.reason, moved(host.index, from))
      : writeRefusal.syntax(text, format, host.reason, host.index);
  }

  const reads = readsOf(
    judged,
    (host) => host,
    (value, host, text, from, to) =>
      callHost(value as unknown as HostValue<unknown>, host, text, from, to),
    (value) => {
      checkHostValue(value, VALUE_METHODS);
    },
  );

  const format: HostFormat = Object.freeze({
    options: Object.freeze({}),
    ...(reads as Pick<
      HostFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(host: Host): string {
      if (!isHostValue(host)) {
        throw new TypeError('host must be a Host');
      }
      return host;
    },
    writeIpv4(address: number): string {
      return addressText('IPV4', octetsOf4(checkIpv4Bits(address)));
    },
    writeIpv6(address: bigint): string {
      return addressText('IPV6', octetsOf16(checkIpv6Bits(address)));
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(host: Host): boolean {
      return checked(() => {
        format.write(host);
        return true;
      });
    },
    isWritableIpv4(address: number): boolean {
      return checked(() => {
        checkIpv4Bits(address);
        return true;
      });
    },
    isWritableIpv6(address: bigint): boolean {
      return checked(() => {
        checkIpv6Bits(address);
        return true;
      });
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of every host: the library's refusals. */
export const STANDARD_HOST_FORMAT: HostFormat = hostFormat();
