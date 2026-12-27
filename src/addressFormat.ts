/**
 * The formats of IPv4 and IPv6 addresses: each reads an address of one family and writes it, and
 * judges it against the networks it must lie within and those it must not. A format is frozen,
 * holds no state a call changes, and is safe to share.
 */

import {
  addressText,
  readAddress,
  type InternetAddress,
  type Ipv4Address,
  type Ipv6Address,
} from './address.js';
import { familyOctets, scanAddress } from './addressGrammar.js';
import {
  bitsContain,
  familyOf,
  readNetwork,
  type CidrNetwork,
  type Ipv4Network,
  type Ipv6Network,
  type NetworkBits,
} from './cidr.js';
import {
  InternetAddressConstraintError,
  InternetAddressSyntaxError,
  type AddressFamily,
  type InternetAddressConstraint,
  type InternetAddressSyntaxReason,
} from './errors.js';
import {
  bitsOf16,
  bitsOf4,
  checkIpv4Bits,
  checkIpv6Bits,
  made,
  optionsOf,
  ranged,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  valueFunction,
  octetsOf16,
  octetsOf4,
  type Mode,
  isIpv4Bits,
  isIpv6Bits,
} from './format.js';

/**
 * What is wrong with options that make no format:
 *
 * - `EMPTY`: `within` or `schemes` is an empty list, which admits nothing.
 * - `OUT_OF_RANGE`: the option's value, or the entry of its list at
 *   {@link OptionViolation.index}, is not one the option can have: a prefix length outside the
 *   family's, a network of the other family, or a text's length outside what the format takes.
 * - `CONFLICT`: the option and {@link OptionViolation.other} admit no value between them:
 *   `minPrefix` above `maxPrefix`, or `minLength` above `maxLength`, given or by default.
 *
 * A minor version may add a reason; a caller that matches every reason keeps a default case.
 */
export type OptionRule = 'EMPTY' | 'OUT_OF_RANGE' | 'CONFLICT';

/** One reason options make no format, as frozen plain data. */
export interface OptionViolation<Option extends string> {
  /** What is wrong. */
  readonly rule: OptionRule;
  /** The option at fault, named as the options object spells it. */
  readonly option: Option;
  /** For `CONFLICT`: the option it admits no value with. Absent otherwise. */
  readonly other?: Option;
  /** Where the fault is one entry of a list option: that entry's index in the list. */
  readonly index?: number;
  /** The violation in words, for reading: it may change. */
  readonly message: string;
}

function familyLabel(family: AddressFamily): string {
  return family === 'IPV4' ? 'IPv4' : 'IPv6';
}

function list(value: unknown, option: string): readonly unknown[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw new TypeError(`${option} must be an array of networks`);
  }
  return value as readonly unknown[];
}

/**
 * The entries of a list of networks as bits, `undefined` where the list is unset, and what is
 * wrong with each that is none. An empty `within` admits nothing, which no format is made to do.
 */
export function networkList<Option extends string>(
  family: AddressFamily,
  option: Option,
  value: unknown,
  violations: OptionViolation<Option>[],
): NetworkBits[] | undefined {
  const entries = list(value, option);
  if (entries === undefined) return undefined;
  if (option === 'within' && entries.length === 0) {
    violations.push(
      Object.freeze({
        rule: 'EMPTY',
        option,
        message: 'within is empty, so the format would admit nothing',
      }),
    );
  }
  const networks: NetworkBits[] = [];
  for (const [index, entry] of entries.entries()) {
    if (typeof entry !== 'string') {
      throw new TypeError(`${option} must hold networks`);
    }
    const read = readNetwork(familyOf(entry), entry);
    if (!('prefix' in read)) {
      throw new TypeError(`${option} must hold networks`);
    }
    if (read.family !== family) {
      violations.push(
        Object.freeze({
          rule: 'OUT_OF_RANGE',
          option,
          index,
          message: `${option} holds ${entry}, which is not an ${familyLabel(family)} network`,
        }),
      );
    } else {
      networks.push(read);
    }
  }
  return networks;
}

/** A list option as a format holds it: copied and frozen, absent where unset or, if `excluding`, empty. */
export function heldList<N>(
  option: 'within' | 'excluding',
  given: readonly N[] | undefined,
): readonly N[] | undefined {
  if (given === undefined || (option === 'excluding' && given.length === 0)) return undefined;
  return Object.freeze([...given]);
}

function anyContainsAddress(networks: readonly NetworkBits[], octets: Uint8Array): boolean {
  for (const network of networks) {
    if (bitsContain(network.prefix, network.prefixLength, octets)) return true;
  }
  return false;
}

/** The options of an address format, each unset until given. */
interface AddressOptions<N extends CidrNetwork, R, W> {
  /**
   * The networks an address must lie inside one of; unset, every address is admitted. The list is
   * the set it holds, and an empty one admits no address, so no format is made with it.
   */
  readonly within?: readonly N[];
  /** The networks an address must lie inside none of; an empty list excludes none. */
  readonly excluding?: readonly N[];
  /** What a read throws in place of a text it refuses. Default the family's library refusal. */
  readonly readRefusal?: R;
  /** What a write throws in place of what it refuses. Default the family's library refusal. */
  readonly writeRefusal?: W;
}

/** The options a format holds, frozen: each list as given, absent where it restricts nothing. */
interface ResolvedAddressOptions<N extends CidrNetwork> {
  readonly within?: readonly N[];
  readonly excluding?: readonly N[];
}

/** The options of an IPv4 address format. */
export type Ipv4AddressFormatOptions = AddressOptions<
  Ipv4Network,
  Ipv4AddressReadRefusal,
  Ipv4AddressWriteRefusal
>;
/** The options of an IPv6 address format. */
export type Ipv6AddressFormatOptions = AddressOptions<
  Ipv6Network,
  Ipv6AddressReadRefusal,
  Ipv6AddressWriteRefusal
>;
/** The options an IPv4 address format holds. */
export type ResolvedIpv4AddressFormatOptions = ResolvedAddressOptions<Ipv4Network>;
/** The options an IPv6 address format holds. */
export type ResolvedIpv6AddressFormatOptions = ResolvedAddressOptions<Ipv6Network>;

/**
 * Makes the value of an IPv4 address a read admits, from its 32 bits as an unsigned integer, the
 * first octet the most significant, as `192.0.2.1` is `0xC0000201`. Given at the read, it is
 * called once, after the text and the options are judged, and never for a text refused. It must
 * not answer `null` or `undefined`. It is handed what {@link Ipv4AddressFormat.writeParts} writes.
 */
export type Ipv4AddressValue<T> = (address: number) => T;

/**
 * Makes the value of an IPv6 address a read admits, from its 128 bits, the first octet the most
 * significant, as `2001:db8::1` is `0x20010db8000000000000000000000001n`. Called as an
 * {@link Ipv4AddressValue} is, and handed what {@link Ipv6AddressFormat.writeParts} writes.
 */
export type Ipv6AddressValue<T> = (address: bigint) => T;

/**
 * What a read of an address format throws in place of a text it refuses. Each method is handed
 * the very text the read was given and the range, then the format that refused, then why, and
 * answers the error to throw. It is called only where a read refuses, and never by a quiet read
 * or a check. No method has a default: a caller that answers some kinds as the library does
 * spreads the library's refusal.
 */
interface AddressReadRefusal<F> {
  /**
   * The error for `[from, to)` of `text`, which is not an address of the family, for `reason` at
   * `index`, an index into `text` counted from its start.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: F,
    reason: InternetAddressSyntaxReason,
    index: number,
  ): Error;
  /** The error for `[from, to)` of `text`, an address, which breaks `constraint`. */
  constraint(
    text: string,
    from: number,
    to: number,
    format: F,
    constraint: InternetAddressConstraint,
  ): Error;
}

/**
 * What a write of an address format throws in place of what it refuses. Each method is handed
 * text, never the value: the caller's own text of a `writeString`, and of a write of an address
 * or its bits the address's text, spelt only for the refusal.
 */
interface AddressWriteRefusal<F> {
  /** The error for `text`, written as given, which the format's read refuses for `reason` at `index`. */
  syntax(text: string, format: F, reason: InternetAddressSyntaxReason, index: number): Error;
  /** The error for `text`, an address, which breaks `constraint`. */
  constraint(text: string, format: F, constraint: InternetAddressConstraint): Error;
}

/** What a read of an IPv4 address format throws in place of a text it refuses. */
export type Ipv4AddressReadRefusal = AddressReadRefusal<Ipv4AddressFormat>;
/** What a write of an IPv4 address format throws in place of what it refuses. */
export type Ipv4AddressWriteRefusal = AddressWriteRefusal<Ipv4AddressFormat>;
/** What a read of an IPv6 address format throws in place of a text it refuses. */
export type Ipv6AddressReadRefusal = AddressReadRefusal<Ipv6AddressFormat>;
/** What a write of an IPv6 address format throws in place of what it refuses. */
export type Ipv6AddressWriteRefusal = AddressWriteRefusal<Ipv6AddressFormat>;

/**
 * Reads an address of one family and writes it, judging it against the networks it must lie
 * within and those it must not: `within` first, then `excluding`.
 *
 * A read takes a whole text or a range `[from, to)` of one, in UTF-16 units; every index it hands
 * or throws is into the text given, counted from its start. Its value is the address's canonical
 * text, the dotted quad or RFC 5952's form. A write answers that text, which the format reads back
 * to the same address, and refuses where the read would. `readString` and `writeString` keep a
 * text as it was given.
 */
export interface AddressFormat<A extends InternetAddress, N extends CidrNetwork, P> {
  /** The options the format holds. */
  readonly options: ResolvedAddressOptions<N>;
  /**
   * The address the text over `[from, to)` names, if the options admit it.
   *
   * @throws what the format's read refusal answers, by default an `InternetAddressSyntaxError`
   *   or an `InternetAddressConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => A;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => A | undefined;
  /** What `value` makes of the address's bits, where {@link read} would read the text. */
  readonly readValue: <T>(text: string, value: (address: P) => T, from?: number, to?: number) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: (address: P) => T,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer an address: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The address's text, where the options admit it.
   *
   * @throws what the write refusal's `constraint` answers, handed the address's text
   * @throws TypeError if `address` is not an address of the family
   */
  readonly write: (address: A) => string;
  /**
   * The text of the address of these bits, as a value function is handed them.
   *
   * @throws what the write refusal's `constraint` answers, handed the address's text
   * @throws TypeError if `address` is not of the family's type of bits
   * @throws RangeError if it is outside the family's bits
   */
  readonly writeParts: (address: P) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the address. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (address: A) => boolean;
  /**
   * Whether {@link writeParts} would write the bits.
   *
   * It answers `false` where {@link writeParts} throws `TypeError` or `RangeError`.
   */
  readonly isWritableParts: (address: P) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** Reads and writes IPv4 addresses: made by {@link ipv4AddressFormat}. */
export type Ipv4AddressFormat = AddressFormat<Ipv4Address, Ipv4Network, number>;
/** Reads and writes IPv6 addresses: made by {@link ipv6AddressFormat}. */
export type Ipv6AddressFormat = AddressFormat<Ipv6Address, Ipv6Network, bigint>;

function readRefusalOf(family: AddressFamily): AddressReadRefusal<unknown> {
  return Object.freeze({
    syntax: (
      _text: string,
      _from: number,
      _to: number,
      _format: unknown,
      reason: InternetAddressSyntaxReason,
      index: number,
    ) => new InternetAddressSyntaxError(family, reason, index),
    constraint: (
      _text: string,
      _from: number,
      _to: number,
      _format: unknown,
      constraint: InternetAddressConstraint,
    ) => new InternetAddressConstraintError(constraint),
  });
}

function writeRefusalOf(family: AddressFamily): AddressWriteRefusal<unknown> {
  return Object.freeze({
    syntax: (_text: string, _format: unknown, reason: InternetAddressSyntaxReason, index: number) =>
      new InternetAddressSyntaxError(family, reason, index),
    constraint: (_text: string, _format: unknown, constraint: InternetAddressConstraint) =>
      new InternetAddressConstraintError(constraint),
  });
}

/**
 * The refusal an IPv4 address format reads with where it is given none: an
 * {@link InternetAddressSyntaxError} or an {@link InternetAddressConstraintError}, holding nothing
 * of the text.
 */
export const IPV4_ADDRESS_READ_REFUSAL: Ipv4AddressReadRefusal = readRefusalOf('IPV4');
/** The refusal an IPv4 address format writes with where it is given none, holding nothing of the value. */
export const IPV4_ADDRESS_WRITE_REFUSAL: Ipv4AddressWriteRefusal = writeRefusalOf('IPV4');
/** The refusal an IPv6 address format reads with where it is given none. */
export const IPV6_ADDRESS_READ_REFUSAL: Ipv6AddressReadRefusal = readRefusalOf('IPV6');
/** The refusal an IPv6 address format writes with where it is given none. */
export const IPV6_ADDRESS_WRITE_REFUSAL: Ipv6AddressWriteRefusal = writeRefusalOf('IPV6');

const METHODS = ['syntax', 'constraint'] as const;

function addressOptionViolations(
  family: AddressFamily,
  options: AddressOptions<CidrNetwork, unknown, unknown>,
): OptionViolation<'within' | 'excluding'>[] {
  options = optionsOf(options, ['within', 'excluding']);
  const violations: OptionViolation<'within' | 'excluding'>[] = [];
  networkList(family, 'within', options.within, violations);
  networkList(family, 'excluding', options.excluding, violations);
  return violations;
}

/** The family's address of `text`, as a write of one is given it, or `undefined`. */
export function addressValueOctets(
  family: AddressFamily,
  address: unknown,
): Uint8Array | undefined {
  if (typeof address !== 'string') return undefined;
  const read = readAddress(family, address);
  return read instanceof Uint8Array && addressText(family, read) === address ? read : undefined;
}

function addressFormat(
  family: AddressFamily,
  options: AddressOptions<CidrNetwork, AddressReadRefusal<unknown>, AddressWriteRefusal<unknown>>,
  libraryRead: AddressReadRefusal<unknown>,
  libraryWrite: AddressWriteRefusal<unknown>,
): AddressFormat<InternetAddress, CidrNetwork, unknown> {
  options = optionsOf(options, ['within', 'excluding', 'readRefusal', 'writeRefusal']);
  const violations: OptionViolation<'within' | 'excluding'>[] = [];
  const within = networkList(family, 'within', options.within, violations);
  const excluding = networkList(family, 'excluding', options.excluding, violations) ?? [];
  const first = violations[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const readRefusal = refusalOption('readRefusal', options.readRefusal, METHODS, libraryRead);
  const writeRefusal = refusalOption('writeRefusal', options.writeRefusal, METHODS, libraryWrite);
  const settledWithin = heldList('within', options.within);
  const settledExcluding = heldList('excluding', options.excluding);
  const settled = Object.freeze({
    ...(settledWithin === undefined ? {} : { within: settledWithin }),
    ...(settledExcluding === undefined ? {} : { excluding: settledExcluding }),
  });
  const width = familyOctets(family);

  function broken(octets: Uint8Array): InternetAddressConstraint | undefined {
    if (within !== undefined && !anyContainsAddress(within, octets)) return 'WITHIN';
    return anyContainsAddress(excluding, octets) ? 'EXCLUDING' : undefined;
  }

  /** The octets of the range's address, or the refusal thrown, or {@link REFUSED}. */
  function judged(text: string, from: number, to: number, mode: Mode): Uint8Array | typeof REFUSED {
    const out = new Uint8Array(width);
    const refused = scanAddress(family, text, from, to, out);
    if (refused !== undefined) {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(text, from, to, format, refused.reason, refused.index)
        : writeRefusal.syntax(text, format, refused.reason, refused.index);
    }
    const constraint = broken(out);
    if (constraint === undefined) return out;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readRefusal.constraint(text, from, to, format, constraint)
      : writeRefusal.constraint(text, format, constraint);
  }

  const bits = family === 'IPV4' ? (octets: Uint8Array) => bitsOf4(octets) : bitsOf16;

  function partsOctets(address: unknown): Uint8Array {
    return family === 'IPV4'
      ? octetsOf4(checkIpv4Bits(address))
      : octetsOf16(checkIpv6Bits(address));
  }

  /** The octets of `address`, which must be an address of the family as its read answers one. */
  function checkedOctets(address: unknown): Uint8Array {
    const octets = addressValueOctets(family, address);
    if (octets === undefined) {
      throw new TypeError(
        `address must be an ${family === 'IPV4' ? 'Ipv4Address' : 'Ipv6Address'}`,
      );
    }
    return octets;
  }

  function writeOctets(octets: Uint8Array): string {
    const constraint = broken(octets);
    if (constraint !== undefined) {
      throw writeRefusal.constraint(addressText(family, octets), format, constraint);
    }
    return addressText(family, octets);
  }

  const format: AddressFormat<InternetAddress, CidrNetwork, unknown> = Object.freeze({
    options: settled,
    read(text: string, from = 0, to?: number): InternetAddress {
      const string = stringOf(text);
      const read = judged(string, from, ranged(string, from, to), 'read') as Uint8Array;
      return addressText(family, read);
    },
    tryRead(text: string, from = 0, to?: number): InternetAddress | undefined {
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : addressText(family, read);
    },
    readValue<T>(text: string, value: (address: unknown) => T, from = 0, to?: number): T {
      const string = stringOf(text);
      const make = valueFunction(value);
      const read = judged(string, from, ranged(string, from, to), 'read') as Uint8Array;
      return made(make(bits(read)));
    },
    tryReadValue<T>(
      text: string,
      value: (address: unknown) => T,
      from = 0,
      to?: number,
    ): T | undefined {
      const make = valueFunction(value);
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : made(make(bits(read)));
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
    write(address: InternetAddress): string {
      return writeOctets(checkedOctets(address));
    },
    writeParts(address: unknown): string {
      return writeOctets(partsOctets(address));
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(address: InternetAddress): boolean {
      const octets = addressValueOctets(family, address);
      return octets !== undefined && broken(octets) === undefined;
    },
    isWritableParts(address: unknown): boolean {
      return (
        (family === 'IPV4' ? isIpv4Bits(address) : isIpv6Bits(address)) &&
        broken(partsOctets(address)) === undefined
      );
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/**
 * Every reason `options` makes no IPv4 address format, in the order they are found: an empty
 * `within`, a `within` entry of the other family, then an `excluding` entry of it. Empty where a
 * format can be made. The refusals are not judged.
 *
 * @throws TypeError if a list is not an array, or an entry is not a network
 */
export function ipv4AddressOptionViolations(
  options: Ipv4AddressFormatOptions = {},
): readonly OptionViolation<'within' | 'excluding'>[] {
  return Object.freeze(addressOptionViolations('IPV4', options));
}

/**
 * A format of IPv4 addresses that lie within or outside networks. With no option it reads every
 * IPv4 address, as {@link STANDARD_IPV4_ADDRESS_FORMAT} does.
 *
 * @throws RangeError at the first of {@link ipv4AddressOptionViolations}
 * @throws TypeError if `options` is not an object, a list is not an array, an entry is not a
 *   network, or a refusal is not an object whose every method is a function
 */
export function ipv4AddressFormat(options: Ipv4AddressFormatOptions = {}): Ipv4AddressFormat {
  return addressFormat(
    'IPV4',
    options,
    IPV4_ADDRESS_READ_REFUSAL,
    IPV4_ADDRESS_WRITE_REFUSAL,
  ) as Ipv4AddressFormat;
}

/**
 * Every reason `options` makes no IPv6 address format, as {@link ipv4AddressOptionViolations}
 * answers for IPv4.
 *
 * @throws TypeError if a list is not an array, or an entry is not a network
 */
export function ipv6AddressOptionViolations(
  options: Ipv6AddressFormatOptions = {},
): readonly OptionViolation<'within' | 'excluding'>[] {
  return Object.freeze(addressOptionViolations('IPV6', options));
}

/**
 * A format of IPv6 addresses that lie within or outside networks. With no option it reads every
 * IPv6 address, as {@link STANDARD_IPV6_ADDRESS_FORMAT} does.
 *
 * @throws RangeError at the first of {@link ipv6AddressOptionViolations}
 * @throws TypeError as {@link ipv4AddressFormat} throws it
 */
export function ipv6AddressFormat(options: Ipv6AddressFormatOptions = {}): Ipv6AddressFormat {
  return addressFormat(
    'IPV6',
    options,
    IPV6_ADDRESS_READ_REFUSAL,
    IPV6_ADDRESS_WRITE_REFUSAL,
  ) as Ipv6AddressFormat;
}

/** The format of every IPv4 address: no option set, and the library's refusals. */
export const STANDARD_IPV4_ADDRESS_FORMAT: Ipv4AddressFormat = ipv4AddressFormat();

/** The format of every IPv6 address: no option set, and the library's refusals. */
export const STANDARD_IPV6_ADDRESS_FORMAT: Ipv6AddressFormat = ipv6AddressFormat();
