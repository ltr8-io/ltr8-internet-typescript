/**
 * The format of a host and port: it reads one as `HostPort` describes it, refusing as syntax an
 * internationalized host name under `refuseIdn` and no port under `refuseNoPort`, then judges the
 * port's bounds, which a value with no port is not held to; and writes it as its canonical text, an
 * IPv6 address bracketed and the port in its fewest digits.
 */

import { addressText, readAddress } from './address.js';
import type { OptionViolation } from './addressFormat.js';
import {
  HostPortConstraintError,
  HostPortSyntaxError,
  InternetTextError,
  type HostPortConstraint,
  type HostPortSyntaxReason,
  type HostSyntaxReason,
  type InternetTextReason,
} from './errors.js';
import {
  bitsOf16,
  bitsOf4,
  checkIpv4Bits,
  checkIpv6Bits,
  flagOption,
  isAsciiText,
  moved,
  numberOption,
  octetsOf16,
  octetsOf4,
  optionsOf,
  readsOf,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  type Mode,
  isIpv4Bits,
  isIpv6Bits,
} from './format.js';
import { checkHostValue } from './hostFormat.js';
import { hostKind, type Host } from './host.js';
import { hostSyntaxError, hostSyntaxRefusal } from './hostName.js';
import {
  hostPortText,
  isFault,
  judgeHostPort,
  MAX_PORT,
  type HostPort,
  type ReadHostPort,
} from './hostPort.js';

/** A host and port's bound on its port. */
export type HostPortBoundConstraint = Extract<HostPortConstraint, 'MIN_PORT' | 'MAX_PORT'>;

/**
 * Makes the value of a host and port a read admits: the three methods of a `HostValue`, each also
 * handed the port, or `undefined` where the text has none. A read calls one of them once for a
 * text it admits, after the options are judged, and none for a text it refuses; what it answers
 * must not be `null` or `undefined`.
 */
export interface HostPortValue<T> {
  /** The value of a host name over `[from, to)` of `text`, as a `HostNameValue` is handed it. */
  name(text: string, from: number, to: number, idn: boolean, port: number | undefined): T;
  /** The value of an IPv4 address, from its 32 bits. */
  ipv4(address: number, port: number | undefined): T;
  /** The value of a bracketed IPv6 address, from its 128 bits. */
  ipv6(address: bigint, port: number | undefined): T;
}

/**
 * What a read of a {@link HostPortFormat} throws in place of a text it refuses. Each method is
 * handed the very text the read was given and the range, then the format, then why and its
 * figures, and answers the error to throw. No method has a default.
 */
export interface HostPortReadRefusal {
  /**
   * The error for `[from, to)` of `text`, which is no host and port, or one `refuseIdn` or
   * `refuseNoPort` refuses, for `reason` at `index`, an index into `text`; `undefined` where the
   * reason names no place (`HOST_TOO_LONG`). `hostReason` is the reason of the host's own refusal,
   * under the format's options, `refuseIdn` among them, for `HOST` and `HOST_TOO_LONG`, the reasons
   * the library's own refusal carries the host's refusal for as its cause; `undefined` for every
   * other reason. `HOST`'s `index` is the place of the host's fault in `text`.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: HostPortFormat,
    reason: HostPortSyntaxReason,
    index: number | undefined,
    hostReason: HostSyntaxReason | undefined,
  ): Error;
  /** The error for a host and port whose `port` breaks `constraint`, the option `bound`. */
  bound(
    text: string,
    from: number,
    to: number,
    format: HostPortFormat,
    constraint: HostPortBoundConstraint,
    port: number,
    bound: number,
  ): Error;
}

/**
 * What a write of a {@link HostPortFormat} throws in place of what it refuses. Each method is
 * handed text, never the value: the caller's own text of a `writeString`, and of a write of a
 * value or its parts the canonical text it would have answered; `unwritable` is handed nothing of
 * the value.
 */
export interface HostPortWriteRefusal {
  /**
   * The error for `text` that the read refuses for `reason` at `index`, an index into `text`: of
   * a value's write, or of its parts', the canonical text, so that `refuseIdn` refuses a host name
   * with an internationalized label at that label's U-label, and `refuseNoPort` a value with no
   * port at the text's length. `hostReason` is the host's own reason, as the read's refusal is
   * handed it: for `HOST` and `HOST_TOO_LONG`, and `undefined` for every other reason.
   */
  syntax(
    text: string,
    format: HostPortFormat,
    reason: HostPortSyntaxReason,
    index: number | undefined,
    hostReason: HostSyntaxReason | undefined,
  ): Error;
  bound(
    text: string,
    format: HostPortFormat,
    constraint: HostPortBoundConstraint,
    port: number,
    bound: number,
  ): Error;
  /** The error for parts whose port is not an integer of 0 to 65535, nor `undefined`: `PORT`. */
  unwritable(format: HostPortFormat, reason: InternetTextReason): Error;
}

/**
 * The error of a syntax refusal of `range`, the host's own refusal its cause where there is one:
 * for `HOST` and `HOST_TOO_LONG`, whose cause is read again under the format's options, since the
 * cause holds the host's index, detail and IDNA violation, which its reason alone does not. Every
 * other reason has no cause, and is not read again.
 */
function hostPortSyntaxError(
  range: string,
  format: HostPortFormat,
  reason: HostPortSyntaxReason,
  index: number | undefined,
): HostPortSyntaxError {
  if (reason !== 'HOST' && reason !== 'HOST_TOO_LONG') {
    return new HostPortSyntaxError(reason, index, undefined);
  }
  const { refuseIdn, refuseNoPort } = format.options;
  const read = judgeHostPort(range, refuseIdn, refuseNoPort);
  const cause =
    isFault(read) && read.reason === reason && read.host !== undefined
      ? hostSyntaxError('a host', hostSyntaxRefusal(read.host))
      : undefined;
  return new HostPortSyntaxError(reason, index, cause);
}

/**
 * The refusal a format reads with where it is given none: a {@link HostPortSyntaxError}, the
 * host's own refusal its cause where the host is refused, or a {@link HostPortConstraintError},
 * holding nothing of the text. The cause's index is into the host.
 */
export const HOST_PORT_READ_REFUSAL: HostPortReadRefusal = Object.freeze({
  syntax: (
    text: string,
    from: number,
    to: number,
    format: HostPortFormat,
    reason: HostPortSyntaxReason,
    index: number | undefined,
  ) => hostPortSyntaxError(sliced(text, from, to), format, reason, index),
  bound: (
    _text: string,
    _from: number,
    _to: number,
    _format: HostPortFormat,
    constraint: HostPortBoundConstraint,
    _port: number,
    bound: number,
  ) => new HostPortConstraintError(constraint, bound),
});

/**
 * The refusal a format writes with where it is given none: those of the read, and an
 * {@link InternetTextError} for a port with no text, holding nothing of the value.
 */
export const HOST_PORT_WRITE_REFUSAL: HostPortWriteRefusal = Object.freeze({
  syntax: (
    text: string,
    format: HostPortFormat,
    reason: HostPortSyntaxReason,
    index: number | undefined,
  ) => hostPortSyntaxError(text, format, reason, index),
  bound: (
    _text: string,
    _format: HostPortFormat,
    constraint: HostPortBoundConstraint,
    _port: number,
    bound: number,
  ) => new HostPortConstraintError(constraint, bound),
  unwritable: (_format: HostPortFormat, reason: InternetTextReason) =>
    new InternetTextError(reason),
});

/** The options of a format of hosts and ports, each at its default where it is left out. */
export interface HostPortFormatOptions {
  /**
   * Whether a host that is a host name with an internationalized label, written as a U-label or
   * an A-label alike, is refused, as `HOST` at the label's start; false, the default, reads one.
   */
  readonly refuseIdn?: boolean;
  /**
   * Whether a value with no port, `host` and `host:` alike, is refused, as `MISSING_PORT` at the
   * text's length; false, the default, reads one.
   */
  readonly refuseNoPort?: boolean;
  /** The lowest port admitted, an integer of 0 to 65535; unset, any. */
  readonly minPort?: number;
  /** The highest port admitted, an integer of 0 to 65535; unset, any. */
  readonly maxPort?: number;
  /** What a read throws in place of a text it refuses. Default {@link HOST_PORT_READ_REFUSAL}. */
  readonly readRefusal?: HostPortReadRefusal;
  /** What a write throws in place of what it refuses. Default {@link HOST_PORT_WRITE_REFUSAL}. */
  readonly writeRefusal?: HostPortWriteRefusal;
}

/** The options a format holds, frozen: the flags in force, a bound only where it is given. */
export interface ResolvedHostPortFormatOptions {
  readonly refuseIdn: boolean;
  readonly refuseNoPort: boolean;
  readonly minPort?: number;
  readonly maxPort?: number;
}

/**
 * Reads a host and port and writes it: made by {@link hostPortFormat}. It is frozen, holds no
 * state of a read, and its functions need no `this`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given. `read` answers the value's canonical text; `readString` the
 * text as given; they coincide where the text is already canonical. A write of a value, or of an
 * address's bits and a port, answers the canonical text.
 */
export interface HostPortFormat {
  /** The options the format holds. */
  readonly options: ResolvedHostPortFormatOptions;
  /**
   * The host and port the text over `[from, to)` names, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default a `HostPortSyntaxError` or a
   *   `HostPortConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => HostPort;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => HostPort | undefined;
  /** What the method of `value` for the host's member makes of it and the port. */
  readonly readValue: <T>(text: string, value: HostPortValue<T>, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: HostPortValue<T>,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a value: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The value's canonical text, which it is, where the options admit it.
   *
   * @throws what the write refusal's `syntax` or `bound` answers
   * @throws TypeError if `value` is not a `HostPort`
   */
  readonly write: (value: HostPort) => string;
  /**
   * The text of an IPv4 address of these bits and a port, `undefined` for none.
   *
   * @throws what the write refusal's `unwritable` answers, `PORT`, where `port` is not an integer
   *   of 0 to 65535 nor `undefined`; or what its `syntax` or `bound` answers
   * @throws TypeError if `address` is not a number
   * @throws RangeError if it is not an integer of 0 to 2^32 - 1
   */
  readonly writeIpv4: (address: number, port: number | undefined) => string;
  /** The text of a bracketed IPv6 address of these bits and a port, as {@link writeIpv4}. */
  readonly writeIpv6: (address: bigint, port: number | undefined) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the value. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (value: HostPort) => boolean;
  /**
   * Whether {@link writeIpv4} would write the parts.
   *
   * It answers `false` where {@link writeIpv4} throws `TypeError` or `RangeError`.
   */
  readonly isWritableIpv4: (address: number, port: number | undefined) => boolean;
  /**
   * Whether {@link writeIpv6} would write the parts.
   *
   * It answers `false` where {@link writeIpv6} throws `TypeError` or `RangeError`.
   */
  readonly isWritableIpv6: (address: bigint, port: number | undefined) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

type HostPortOption = 'minPort' | 'maxPort';

/** What is wrong with the options, in the order found, beside the bounds as given. */
function judgeOptions(options: HostPortFormatOptions): {
  readonly violations: OptionViolation<HostPortOption>[];
  readonly refuseIdn: boolean;
  readonly refuseNoPort: boolean;
  readonly minPort: number | undefined;
  readonly maxPort: number | undefined;
} {
  options = optionsOf(
    options,
    ['refuseIdn', 'refuseNoPort', 'minPort', 'maxPort'],
    ['allowIdn', 'allowNoPort'],
  );
  const refuseIdn = flagOption(options.refuseIdn, 'refuseIdn', false);
  const refuseNoPort = flagOption(options.refuseNoPort, 'refuseNoPort', false);
  const minPort = numberOption(options.minPort, 'minPort');
  const maxPort = numberOption(options.maxPort, 'maxPort');
  const violations: OptionViolation<HostPortOption>[] = [];
  for (const [option, value] of [
    ['minPort', minPort],
    ['maxPort', maxPort],
  ] as const) {
    if (value !== undefined && !isPort(value)) {
      violations.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option,
          message: `${option} ${String(value)} is outside 0-65535, the ports`,
        }),
      );
    }
  }
  if (minPort !== undefined && maxPort !== undefined && minPort > maxPort) {
    violations.push(
      Object.freeze({
        rule: 'CONFLICT',
        option: 'minPort',
        other: 'maxPort',
        message: `minPort ${String(minPort)} is above maxPort ${String(maxPort)}`,
      }),
    );
  }
  return { violations, refuseIdn, refuseNoPort, minPort, maxPort };
}

function isPort(port: number): boolean {
  return Number.isInteger(port) && port >= 0 && port <= MAX_PORT;
}

/**
 * Every reason `options` makes no host and port format, in the order they are found: `minPort`
 * outside 0 to 65535 or not an integer, `maxPort` likewise, then `minPort` above `maxPort`. Empty
 * where a format can be made. The refusals are not judged.
 *
 * @throws TypeError if `options` is not an object, a flag is not a boolean or a bound not a number,
 *   or `allowIdn` or `allowNoPort`, options no more, is given
 */
export function hostPortOptionViolations(
  options: HostPortFormatOptions = {},
): readonly OptionViolation<HostPortOption>[] {
  return Object.freeze(judgeOptions(options).violations);
}

/** The bound a value breaks first, in judging order. */
interface Broken {
  readonly constraint: HostPortBoundConstraint;
  readonly port: number;
  readonly bound: number;
}

const VALUE_METHODS = ['name', 'ipv4', 'ipv6'] as const;
const READ_METHODS = ['syntax', 'bound'] as const;
const WRITE_METHODS = [...READ_METHODS, 'unwritable'] as const;

/** The end of the host in a range: after an IPv6 literal's `]`, or at the port's `:`. */
function hostEnd(range: string): number {
  if (range.startsWith('[')) return range.indexOf(']') + 1;
  const colon = range.indexOf(':');
  return colon < 0 ? range.length : colon;
}

/** Whether `value` is a host and port's canonical text, as a `HostPort` is. */
export function isHostPortValue(value: unknown): value is HostPort {
  if (typeof value !== 'string') return false;
  const read = judgeHostPort(value);
  return !isFault(read) && hostPortText(read.host, read.port) === value;
}

/**
 * A format of hosts and ports that may refuse an internationalized host name, a value with no
 * port, or a port outside bounds. With no option it reads every host and port, as
 * {@link STANDARD_HOST_PORT_FORMAT} does.
 *
 * @throws RangeError at the first of {@link hostPortOptionViolations}
 * @throws TypeError if `options` is not an object, a flag is not a boolean, a bound not a number,
 *   a refusal is not an object whose every method is a function, or `allowIdn` or `allowNoPort`,
 *   options no more, is given
 */
export function hostPortFormat(options: HostPortFormatOptions = {}): HostPortFormat {
  options = optionsOf(
    options,
    ['refuseIdn', 'refuseNoPort', 'minPort', 'maxPort', 'readRefusal', 'writeRefusal'],
    ['allowIdn', 'allowNoPort'],
  );
  const { violations, refuseIdn, refuseNoPort, minPort, maxPort } = judgeOptions(options);
  const first = violations[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const readRefusal = refusalOption(
    'readRefusal',
    options.readRefusal,
    READ_METHODS,
    HOST_PORT_READ_REFUSAL,
  );
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    WRITE_METHODS,
    HOST_PORT_WRITE_REFUSAL,
  );

  function broken(read: ReadHostPort): Broken | undefined {
    if (read.port === undefined) return undefined;
    if (minPort !== undefined && read.port < minPort) {
      return { constraint: 'MIN_PORT', port: read.port, bound: minPort };
    }
    if (maxPort !== undefined && read.port > maxPort) {
      return { constraint: 'MAX_PORT', port: read.port, bound: maxPort };
    }
    return undefined;
  }

  function writeBroken(text: string, why: Broken): Error {
    return writeRefusal.bound(text, format, why.constraint, why.port, why.bound);
  }

  function judged(
    text: string,
    from: number,
    to: number,
    mode: Mode,
  ): ReadHostPort | typeof REFUSED {
    const read = judgeHostPort(sliced(text, from, to), refuseIdn, refuseNoPort);
    if (isFault(read)) {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(
            text,
            from,
            to,
            format,
            read.reason,
            moved(read.index, from),
            read.host?.reason,
          )
        : writeRefusal.syntax(text, format, read.reason, read.index, read.host?.reason);
    }
    const why = broken(read);
    if (why === undefined) return read;
    if (mode === 'quiet') return REFUSED;
    if (mode === 'write') throw writeBroken(text, why);
    throw readRefusal.bound(text, from, to, format, why.constraint, why.port, why.bound);
  }

  /**
   * Whether `read`, a value of the form, is one the read of its text refuses for `refuseIdn` or
   * `refuseNoPort`: a host name of a label beyond ASCII, its canonical text's U-label, or no port.
   */
  function narrowed(read: ReadHostPort): boolean {
    return (
      (refuseIdn && hostKind(read.host) === 'HOST_NAME' && !isAsciiText(read.host)) ||
      (refuseNoPort && read.port === undefined)
    );
  }

  function call(
    value: HostPortValue<unknown>,
    read: ReadHostPort,
    text: string,
    from: number,
    to: number,
  ): unknown {
    switch (hostKind(read.host)) {
      case 'IPV4':
        return value.ipv4(bitsOf4(readAddress('IPV4', read.host) as Uint8Array), read.port);
      case 'IPV6':
        return value.ipv6(bitsOf16(readAddress('IPV6', read.host) as Uint8Array), read.port);
      case 'HOST_NAME': {
        const end = from + hostEnd(text.slice(from, to));
        return value.name(text, from, end, !isAsciiText(read.host), read.port);
      }
    }
  }

  /** Whether `port` is of a port's type, a number or `undefined`, whatever its figure. */
  function isPortPart(port: unknown): port is number | undefined {
    return port === undefined || typeof port === 'number';
  }

  /** The value of an address's text and a port, or `undefined` where the port has no text. */
  function partsValue(host: Host, port: unknown): ReadHostPort | undefined {
    if (!isPortPart(port)) {
      throw new TypeError('port must be a number or undefined');
    }
    return port === undefined || isPort(port)
      ? { host, port: port === undefined ? port : port + 0 }
      : undefined;
  }

  function writeRead(read: ReadHostPort): string {
    const text = hostPortText(read.host, read.port);
    if (narrowed(read)) judged(text, 0, text.length, 'write');
    const why = broken(read);
    if (why !== undefined) throw writeBroken(text, why);
    return text;
  }

  function writeParts(host: Host, port: unknown): string {
    const read = partsValue(host, port);
    if (read === undefined) throw writeRefusal.unwritable(format, 'PORT');
    return writeRead(read);
  }

  function writableParts(host: Host, port: unknown): boolean {
    const read = partsValue(host, port);
    return read !== undefined && !narrowed(read) && broken(read) === undefined;
  }

  const reads = readsOf(
    judged,
    (read) => hostPortText(read.host, read.port),
    (value, read, text, from, to) =>
      call(value as unknown as HostPortValue<unknown>, read, text, from, to),
    (value) => {
      checkHostValue(value, VALUE_METHODS);
    },
  );

  const format: HostPortFormat = Object.freeze({
    options: Object.freeze({
      refuseIdn,
      refuseNoPort,
      ...(minPort === undefined ? {} : { minPort }),
      ...(maxPort === undefined ? {} : { maxPort }),
    }),
    ...(reads as Pick<
      HostPortFormat,
      'read' | 'tryRead' | 'readValue' | 'tryReadValue' | 'readString' | 'tryReadString' | 'isValid'
    >),
    write(value: HostPort): string {
      if (!isHostPortValue(value)) {
        throw new TypeError('value must be a HostPort');
      }
      return writeRead(judgeHostPort(value) as ReadHostPort);
    },
    writeIpv4(address: number, port: number | undefined): string {
      return writeParts(addressText('IPV4', octetsOf4(checkIpv4Bits(address))), port);
    },
    writeIpv6(address: bigint, port: number | undefined): string {
      return writeParts(addressText('IPV6', octetsOf16(checkIpv6Bits(address))), port);
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(value: HostPort): boolean {
      const read = isHostPortValue(value) ? (judgeHostPort(value) as ReadHostPort) : undefined;
      return read !== undefined && !narrowed(read) && broken(read) === undefined;
    },
    isWritableIpv4(address: number, port: number | undefined): boolean {
      return (
        isIpv4Bits(address) &&
        isPortPart(port) &&
        writableParts(addressText('IPV4', octetsOf4(address)), port)
      );
    },
    isWritableIpv6(address: bigint, port: number | undefined): boolean {
      return (
        isIpv6Bits(address) &&
        isPortPart(port) &&
        writableParts(addressText('IPV6', octetsOf16(address)), port)
      );
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/** The format of every host and port: no option set, and the library's refusals. */
export const STANDARD_HOST_PORT_FORMAT: HostPortFormat = hostPortFormat();
