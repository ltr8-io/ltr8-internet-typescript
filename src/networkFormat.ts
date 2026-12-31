/**
 * The formats of CIDR networks: each reads a network of one family and writes it, judging it
 * against the options in this order: its host bits must be zero, always; its prefix length must
 * lie within `minPrefix` and `maxPrefix` where they are set; it must be a subnet of at least one
 * `within` network where that list is given; and it must overlap none of the `excluding` networks.
 * Overlap and not containment, so that a network wider than an excluded one cannot carry it in.
 */

import { addressText } from './address.js';
import { familyOctets, scanCidr } from './addressGrammar.js';
import { heldList, networkList, type OptionViolation } from './addressFormat.js';
import {
  bitsContainNetwork,
  bitsHostZero,
  readNetwork,
  type CidrNetwork,
  type Ipv4Network,
  type Ipv6Network,
  type NetworkBits,
} from './cidr.js';
import {
  CidrConstraintError,
  CidrSyntaxError,
  InternetAddressSyntaxError,
  InternetTextError,
  type AddressFamily,
  type CidrConstraint,
  type CidrSyntaxReason,
  type InternetTextReason,
} from './errors.js';
import {
  bitsOf16,
  bitsOf4,
  checkIpv4Bits,
  checkIpv6Bits,
  made,
  numberOption,
  octetsOf16,
  octetsOf4,
  optionsOf,
  ranged,
  refusalOption,
  REFUSED,
  sliced,
  stringOf,
  valueFunction,
  type Mode,
  isIpv4Bits,
  isIpv6Bits,
} from './format.js';

/** A network's constraint on a list: the networks it must be within, or must overlap none of. */
export type CidrListConstraint = Extract<CidrConstraint, 'WITHIN' | 'EXCLUDING'>;

/** A network's bound on its prefix length. */
export type CidrBoundConstraint = Extract<CidrConstraint, 'MIN_PREFIX' | 'MAX_PREFIX'>;

/** The options of a network format, each unset until given. */
interface NetworkOptions<N extends CidrNetwork, R, W> {
  /** The shortest prefix length admitted, the widest network: an integer of 0 to the width. */
  readonly minPrefix?: number;
  /** The longest prefix length admitted, the narrowest network: an integer of 0 to the width. */
  readonly maxPrefix?: number;
  /**
   * The networks a network must be a subnet of one of; unset, every network is admitted. An empty
   * list admits none, so no format is made with it.
   */
  readonly within?: readonly N[];
  /** The networks a network must overlap none of; an empty list excludes none. */
  readonly excluding?: readonly N[];
  /** What a read throws in place of a text it refuses. Default the family's library refusal. */
  readonly readRefusal?: R;
  /** What a write throws in place of what it refuses. Default the family's library refusal. */
  readonly writeRefusal?: W;
}

/** The options a network format holds, frozen: each as given, absent where it restricts nothing. */
interface ResolvedNetworkOptions<N extends CidrNetwork> {
  readonly minPrefix?: number;
  readonly maxPrefix?: number;
  readonly within?: readonly N[];
  readonly excluding?: readonly N[];
}

/** The options of an IPv4 network format. */
export type Ipv4NetworkFormatOptions = NetworkOptions<
  Ipv4Network,
  Ipv4NetworkReadRefusal,
  Ipv4NetworkWriteRefusal
>;
/** The options of an IPv6 network format. */
export type Ipv6NetworkFormatOptions = NetworkOptions<
  Ipv6Network,
  Ipv6NetworkReadRefusal,
  Ipv6NetworkWriteRefusal
>;
/** The options an IPv4 network format holds. */
export type ResolvedIpv4NetworkFormatOptions = ResolvedNetworkOptions<Ipv4Network>;
/** The options an IPv6 network format holds. */
export type ResolvedIpv6NetworkFormatOptions = ResolvedNetworkOptions<Ipv6Network>;

/**
 * Makes the value of an IPv4 network a read admits, from its address's 32 bits as an
 * `Ipv4AddressValue` is handed them, its host bits as written, and its prefix length, 0 to 32.
 * Called once for a text admitted, after the options are judged, and never for one refused; it
 * must not answer `null` or `undefined`. It is handed what {@link Ipv4NetworkFormat.writeParts}
 * writes.
 */
export type Ipv4NetworkValue<T> = (address: number, prefixLength: number) => T;

/** Makes the value of an IPv6 network as {@link Ipv4NetworkValue} does, of 128 bits and 0 to 128. */
export type Ipv6NetworkValue<T> = (address: bigint, prefixLength: number) => T;

/**
 * What a read of a network format throws in place of a text it refuses. Each method is handed the
 * very text the read was given and the range, then the format that refused, then why and its
 * figures, and answers the error to throw. It is called only where a read refuses. No method has a
 * default.
 */
interface NetworkReadRefusal<F> {
  /**
   * The error for `[from, to)` of `text`, which is not a network of the family, for `reason` at
   * `index`, an index into `text` counted from its start.
   */
  syntax(
    text: string,
    from: number,
    to: number,
    format: F,
    reason: CidrSyntaxReason,
    index: number,
  ): Error;
  /** The error for a network that breaks `within` or `excluding`. */
  constraint(
    text: string,
    from: number,
    to: number,
    format: F,
    constraint: CidrListConstraint,
  ): Error;
  /**
   * The error for a network with a bit set past its prefix of `prefixLength`, which every format
   * refuses. No bound is broken, so none is handed.
   */
  hostBits(text: string, from: number, to: number, format: F, prefixLength: number): Error;
  /** The error for a network whose `prefixLength` breaks `constraint`, the option `bound`. */
  bound(
    text: string,
    from: number,
    to: number,
    format: F,
    constraint: CidrBoundConstraint,
    prefixLength: number,
    bound: number,
  ): Error;
}

/**
 * What a write of a network format throws in place of what it refuses. Each method is handed
 * text, never the value: the caller's own text of a `writeString`, and of a write of a network or
 * its parts the network's text, spelt only for the refusal; `unwritable` is handed nothing of the
 * value, which has no text.
 */
interface NetworkWriteRefusal<F> {
  syntax(text: string, format: F, reason: CidrSyntaxReason, index: number): Error;
  constraint(text: string, format: F, constraint: CidrListConstraint): Error;
  hostBits(text: string, format: F, prefixLength: number): Error;
  bound(
    text: string,
    format: F,
    constraint: CidrBoundConstraint,
    prefixLength: number,
    bound: number,
  ): Error;
  /** The error for parts whose prefix length is outside the family's: `PREFIX_LENGTH`. */
  unwritable(format: F, reason: InternetTextReason): Error;
}

/** What a read of an IPv4 network format throws in place of a text it refuses. */
export type Ipv4NetworkReadRefusal = NetworkReadRefusal<Ipv4NetworkFormat>;
/** What a write of an IPv4 network format throws in place of what it refuses. */
export type Ipv4NetworkWriteRefusal = NetworkWriteRefusal<Ipv4NetworkFormat>;
/** What a read of an IPv6 network format throws in place of a text it refuses. */
export type Ipv6NetworkReadRefusal = NetworkReadRefusal<Ipv6NetworkFormat>;
/** What a write of an IPv6 network format throws in place of what it refuses. */
export type Ipv6NetworkWriteRefusal = NetworkWriteRefusal<Ipv6NetworkFormat>;

/**
 * Reads a network of one family and writes it, judging host bits and the options. A read takes a
 * whole text or a range `[from, to)` of one; every index it hands or throws is into the text given,
 * counted from its start. Its value is the network's canonical text, the prefix as an address of
 * the family, a `/` and the prefix length. A write answers that text, which the format reads back
 * to the same network, and refuses where the read would.
 */
export interface NetworkFormat<N extends CidrNetwork, P> {
  /** The options the format holds. */
  readonly options: ResolvedNetworkOptions<N>;
  /**
   * The network the text over `[from, to)` names, if it has no host bits and the options admit
   * it.
   *
   * @throws what the format's read refusal answers, by default a `CidrSyntaxError` or a
   *   `CidrConstraintError`
   * @throws TypeError if `text` is not a string
   * @throws RangeError if `[from, to)` is not a range of it
   */
  readonly read: (text: string, from?: number, to?: number) => N;
  /** What {@link read} answers, or `undefined` where it would refuse the text. */
  readonly tryRead: (text: string, from?: number, to?: number) => N | undefined;
  /** What `value` makes of the network's address bits and prefix length. */
  readonly readValue: <T>(
    text: string,
    value: (address: P, prefixLength: number) => T,
    from?: number,
    to?: number,
  ) => T;
  /** What {@link readValue} answers, or `undefined` where it would refuse the text. */
  readonly tryReadValue: <T>(
    text: string,
    value: (address: P, prefixLength: number) => T,
    from?: number,
    to?: number,
  ) => T | undefined;
  /** The text over `[from, to)` as given, where {@link read} would read it. */
  readonly readString: (text: string, from?: number, to?: number) => string;
  /** What {@link readString} answers, or `undefined` where it would refuse the text. */
  readonly tryReadString: (text: string, from?: number, to?: number) => string | undefined;
  /** Whether {@link read} would answer a network: no refusal is called and no error made. */
  readonly isValid: (text: string, from?: number, to?: number) => boolean;
  /**
   * The network's text, where it has no host bits and the options admit it.
   *
   * @throws what the format's write refusal answers, handed the network's text
   * @throws TypeError if `network` is not a network of the family
   */
  readonly write: (network: N) => string;
  /**
   * The text of the network of these parts, as a value function is handed them.
   *
   * @throws what the write refusal's `unwritable` answers, `PREFIX_LENGTH`, where the prefix
   *   length is not an integer of 0 to the family's width; or what its other methods answer
   * @throws TypeError if `address` is not of the family's type of bits
   * @throws RangeError if `address` is outside the family's bits
   */
  readonly writeParts: (address: P, prefixLength: number) => string;
  /** `text` as given, where {@link readString} reads it. */
  readonly writeString: (text: string) => string;
  /**
   * Whether {@link write} would write the network. No refusal is called and no error made.
   * It answers `false` for what is no value of the form, where {@link write} throws `TypeError`.
   */
  readonly isWritable: (network: N) => boolean;
  /**
   * Whether {@link writeParts} would write the parts.
   *
   * It answers `false` where {@link writeParts} throws `TypeError` or `RangeError`.
   */
  readonly isWritableParts: (address: P, prefixLength: number) => boolean;
  /** Whether {@link writeString} would write `text`: what {@link isValid} answers of it. */
  readonly isWritableString: (text: string) => boolean;
}

/** Reads and writes IPv4 networks: made by {@link ipv4NetworkFormat}. */
export type Ipv4NetworkFormat = NetworkFormat<Ipv4Network, number>;
/** Reads and writes IPv6 networks: made by {@link ipv6NetworkFormat}. */
export type Ipv6NetworkFormat = NetworkFormat<Ipv6Network, bigint>;

/**
 * The error of a syntax refusal of `[from, to)` of `text`, with the address's own as its cause. The
 * cause's index counts from the address's start, which is the range's, as a mailbox's cause counts
 * from its domain's.
 */
function cidrSyntaxErrorOf(
  family: AddressFamily,
  text: string,
  from: number,
  to: number,
  reason: CidrSyntaxReason,
  index: number,
): CidrSyntaxError {
  const scanned = scanCidr(family, text, from, to, undefined);
  const cause =
    typeof scanned !== 'number' &&
    scanned.reason === reason &&
    scanned.index === index &&
    scanned.cause !== undefined
      ? new InternetAddressSyntaxError(family, scanned.cause.reason, scanned.cause.index - from)
      : undefined;
  return new CidrSyntaxError(family, reason, index, cause);
}

function readRefusalOf(family: AddressFamily): NetworkReadRefusal<unknown> {
  return Object.freeze({
    syntax: (
      text: string,
      from: number,
      to: number,
      _format: unknown,
      reason: CidrSyntaxReason,
      index: number,
    ) => cidrSyntaxErrorOf(family, text, from, to, reason, index),
    constraint: (
      _text: string,
      _from: number,
      _to: number,
      _format: unknown,
      constraint: CidrListConstraint,
    ) => new CidrConstraintError(constraint),
    hostBits: () => new CidrConstraintError('ZERO_HOST_BITS'),
    bound: (
      _text: string,
      _from: number,
      _to: number,
      _format: unknown,
      constraint: CidrBoundConstraint,
      _prefixLength: number,
      bound: number,
    ) => new CidrConstraintError(constraint, bound),
  });
}

function writeRefusalOf(family: AddressFamily): NetworkWriteRefusal<unknown> {
  return Object.freeze({
    syntax: (text: string, _format: unknown, reason: CidrSyntaxReason, index: number) =>
      cidrSyntaxErrorOf(family, text, 0, text.length, reason, index),
    constraint: (_text: string, _format: unknown, constraint: CidrListConstraint) =>
      new CidrConstraintError(constraint),
    hostBits: () => new CidrConstraintError('ZERO_HOST_BITS'),
    bound: (
      _text: string,
      _format: unknown,
      constraint: CidrBoundConstraint,
      _prefixLength: number,
      bound: number,
    ) => new CidrConstraintError(constraint, bound),
    unwritable: (_format: unknown, reason: InternetTextReason) => new InternetTextError(reason),
  });
}

/**
 * The refusal an IPv4 network format reads with where it is given none: a {@link CidrSyntaxError},
 * the address's own refusal its cause where there is one, or a {@link CidrConstraintError},
 * holding nothing of the text.
 */
export const IPV4_NETWORK_READ_REFUSAL: Ipv4NetworkReadRefusal = readRefusalOf('IPV4');
/**
 * The refusal an IPv4 network format writes with where it is given none: those of the read, and
 * an {@link InternetTextError} for parts with no text.
 */
export const IPV4_NETWORK_WRITE_REFUSAL: Ipv4NetworkWriteRefusal = writeRefusalOf('IPV4');
/** The refusal an IPv6 network format reads with where it is given none. */
export const IPV6_NETWORK_READ_REFUSAL: Ipv6NetworkReadRefusal = readRefusalOf('IPV6');
/** The refusal an IPv6 network format writes with where it is given none. */
export const IPV6_NETWORK_WRITE_REFUSAL: Ipv6NetworkWriteRefusal = writeRefusalOf('IPV6');

const READ_METHODS = ['syntax', 'constraint', 'hostBits', 'bound'] as const;
const WRITE_METHODS = [...READ_METHODS, 'unwritable'] as const;

type CidrOption = 'minPrefix' | 'maxPrefix' | 'within' | 'excluding';

function familyLabel(family: AddressFamily): string {
  return family === 'IPV4' ? 'IPv4' : 'IPv6';
}

function checkBound(
  family: AddressFamily,
  option: 'minPrefix' | 'maxPrefix',
  value: number | undefined,
  violations: OptionViolation<CidrOption>[],
): void {
  const bits = familyOctets(family) * 8;
  if (value !== undefined && (!Number.isInteger(value) || value < 0 || value > bits)) {
    violations.push(
      Object.freeze({
        rule: 'OUT_OF_RANGE',
        option,
        message:
          `${option} ${String(value)} is outside 0-${String(bits)}, the prefix lengths of an ` +
          `${familyLabel(family)} network`,
      }),
    );
  }
}

interface Judgement {
  readonly violations: OptionViolation<CidrOption>[];
  readonly minPrefix: number | undefined;
  readonly maxPrefix: number | undefined;
  readonly within: NetworkBits[] | undefined;
  readonly excluding: NetworkBits[];
}

function judgeOptions(
  family: AddressFamily,
  options: NetworkOptions<CidrNetwork, unknown, unknown>,
): Judgement {
  options = optionsOf(options, ['minPrefix', 'maxPrefix', 'within', 'excluding']);
  const violations: OptionViolation<CidrOption>[] = [];
  const minPrefix = numberOption(options.minPrefix, 'minPrefix');
  const maxPrefix = numberOption(options.maxPrefix, 'maxPrefix');
  checkBound(family, 'minPrefix', minPrefix, violations);
  checkBound(family, 'maxPrefix', maxPrefix, violations);
  if (minPrefix !== undefined && maxPrefix !== undefined && minPrefix > maxPrefix) {
    violations.push(
      Object.freeze({
        rule: 'CONFLICT',
        option: 'minPrefix',
        other: 'maxPrefix',
        message: `minPrefix ${String(minPrefix)} is above maxPrefix ${String(maxPrefix)}`,
      }),
    );
  }
  const within = networkList<CidrOption>(family, 'within', options.within, violations);
  const excluding =
    networkList<CidrOption>(family, 'excluding', options.excluding, violations) ?? [];
  return { violations, minPrefix, maxPrefix, within, excluding };
}

/** What a network breaks first, in judging order, or `undefined`. */
type Broken =
  | { readonly kind: 'hostBits' }
  | { readonly kind: 'bound'; readonly constraint: CidrBoundConstraint; readonly bound: number }
  | { readonly kind: 'constraint'; readonly constraint: CidrListConstraint };

const HOST_BITS: Broken = Object.freeze({ kind: 'hostBits' });

/** The network of a network value of the family, or `undefined` where it is none. */
function networkValueBits(family: AddressFamily, network: unknown): NetworkBits | undefined {
  if (typeof network !== 'string') return undefined;
  const read = readNetwork(family, network);
  return 'prefix' in read &&
    `${addressText(family, read.prefix)}/${String(read.prefixLength)}` === network
    ? read
    : undefined;
}

function networkFormat(
  family: AddressFamily,
  options: NetworkOptions<CidrNetwork, NetworkReadRefusal<unknown>, NetworkWriteRefusal<unknown>>,
  libraryRead: NetworkReadRefusal<unknown>,
  libraryWrite: NetworkWriteRefusal<unknown>,
): NetworkFormat<CidrNetwork, unknown> {
  options = optionsOf(options, [
    'minPrefix',
    'maxPrefix',
    'within',
    'excluding',
    'readRefusal',
    'writeRefusal',
  ]);
  const { violations, minPrefix, maxPrefix, within, excluding } = judgeOptions(family, options);
  const first = violations[0];
  if (first !== undefined) {
    throw new RangeError(first.message);
  }
  const readRefusal = refusalOption('readRefusal', options.readRefusal, READ_METHODS, libraryRead);
  const writeRefusal = refusalOption(
    'writeRefusal',
    options.writeRefusal,
    WRITE_METHODS,
    libraryWrite,
  );
  const settledWithin = heldList('within', options.within);
  const settledExcluding = heldList('excluding', options.excluding);
  const settled = Object.freeze({
    ...(minPrefix === undefined ? {} : { minPrefix }),
    ...(maxPrefix === undefined ? {} : { maxPrefix }),
    ...(settledWithin === undefined ? {} : { within: settledWithin }),
    ...(settledExcluding === undefined ? {} : { excluding: settledExcluding }),
  });
  const width = familyOctets(family);

  function broken(network: NetworkBits): Broken | undefined {
    if (!bitsHostZero(network)) return HOST_BITS;
    if (minPrefix !== undefined && network.prefixLength < minPrefix) {
      return { kind: 'bound', constraint: 'MIN_PREFIX', bound: minPrefix };
    }
    if (maxPrefix !== undefined && network.prefixLength > maxPrefix) {
      return { kind: 'bound', constraint: 'MAX_PREFIX', bound: maxPrefix };
    }
    if (within !== undefined && !within.some((outer) => bitsContainNetwork(outer, network))) {
      return { kind: 'constraint', constraint: 'WITHIN' };
    }
    const overlaps = excluding.some(
      (other) => bitsContainNetwork(other, network) || bitsContainNetwork(network, other),
    );
    return overlaps ? { kind: 'constraint', constraint: 'EXCLUDING' } : undefined;
  }

  function readBroken(
    text: string,
    from: number,
    to: number,
    network: NetworkBits,
    why: Broken,
  ): Error {
    switch (why.kind) {
      case 'hostBits':
        return readRefusal.hostBits(text, from, to, format, network.prefixLength);
      case 'bound':
        return readRefusal.bound(
          text,
          from,
          to,
          format,
          why.constraint,
          network.prefixLength,
          why.bound,
        );
      case 'constraint':
        return readRefusal.constraint(text, from, to, format, why.constraint);
    }
  }

  function writeBroken(text: string, network: NetworkBits, why: Broken): Error {
    switch (why.kind) {
      case 'hostBits':
        return writeRefusal.hostBits(text, format, network.prefixLength);
      case 'bound':
        return writeRefusal.bound(text, format, why.constraint, network.prefixLength, why.bound);
      case 'constraint':
        return writeRefusal.constraint(text, format, why.constraint);
    }
  }

  /** The network of the range, or the refusal thrown, or {@link REFUSED} where `mode` is quiet. */
  function judged(
    text: string,
    from: number,
    to: number,
    mode: Mode,
  ): NetworkBits | typeof REFUSED {
    const prefix = new Uint8Array(width);
    const scanned = scanCidr(family, text, from, to, prefix);
    if (typeof scanned !== 'number') {
      if (mode === 'quiet') return REFUSED;
      throw mode === 'read'
        ? readRefusal.syntax(text, from, to, format, scanned.reason, scanned.index)
        : writeRefusal.syntax(text, format, scanned.reason, scanned.index);
    }
    const network: NetworkBits = { family, prefix, prefixLength: scanned };
    const why = broken(network);
    if (why === undefined) return network;
    if (mode === 'quiet') return REFUSED;
    throw mode === 'read'
      ? readBroken(text, from, to, network, why)
      : writeBroken(text, network, why);
  }

  function textOf(network: NetworkBits): CidrNetwork {
    return `${addressText(family, network.prefix)}/${String(network.prefixLength)}` as CidrNetwork;
  }

  function partsOf(network: NetworkBits): unknown {
    return family === 'IPV4' ? bitsOf4(network.prefix) : bitsOf16(network.prefix);
  }

  function writeNetwork(network: NetworkBits): string {
    const why = broken(network);
    if (why !== undefined) throw writeBroken(textOf(network), network, why);
    return textOf(network);
  }

  function partsNetwork(address: unknown, prefixLength: number): NetworkBits | undefined {
    const prefix =
      family === 'IPV4' ? octetsOf4(checkIpv4Bits(address)) : octetsOf16(checkIpv6Bits(address));
    if (typeof prefixLength !== 'number') {
      throw new TypeError('prefixLength must be a number');
    }
    return Number.isInteger(prefixLength) && prefixLength >= 0 && prefixLength <= width * 8
      ? { family, prefix, prefixLength: prefixLength + 0 }
      : undefined;
  }

  /** The bits of `network`, which must be a network of the family as its read answers one. */
  function checkedBits(network: unknown): NetworkBits {
    const bits = networkValueBits(family, network);
    if (bits === undefined) {
      throw new TypeError(
        `network must be an ${family === 'IPV4' ? 'Ipv4Network' : 'Ipv6Network'}`,
      );
    }
    return bits;
  }

  const format: NetworkFormat<CidrNetwork, unknown> = Object.freeze({
    options: settled,
    read(text: string, from = 0, to?: number): CidrNetwork {
      const string = stringOf(text);
      return textOf(judged(string, from, ranged(string, from, to), 'read') as NetworkBits);
    },
    tryRead(text: string, from = 0, to?: number): CidrNetwork | undefined {
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : textOf(read);
    },
    readValue<T>(
      text: string,
      value: (address: unknown, prefixLength: number) => T,
      from = 0,
      to?: number,
    ): T {
      const string = stringOf(text);
      const make = valueFunction(value);
      const read = judged(string, from, ranged(string, from, to), 'read') as NetworkBits;
      return made(make(partsOf(read), read.prefixLength));
    },
    tryReadValue<T>(
      text: string,
      value: (address: unknown, prefixLength: number) => T,
      from = 0,
      to?: number,
    ): T | undefined {
      const make = valueFunction(value);
      if (typeof text !== 'string') return undefined;
      const read = judged(text, from, ranged(text, from, to), 'quiet');
      return read === REFUSED ? undefined : made(make(partsOf(read), read.prefixLength));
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
    write(network: CidrNetwork): string {
      return writeNetwork(checkedBits(network));
    },
    writeParts(address: unknown, prefixLength: number): string {
      const network = partsNetwork(address, prefixLength);
      if (network === undefined) throw writeRefusal.unwritable(format, 'PREFIX_LENGTH');
      return writeNetwork(network);
    },
    writeString(text: string): string {
      const string = stringOf(text);
      judged(string, 0, string.length, 'write');
      return string;
    },
    isWritable(network: CidrNetwork): boolean {
      const bits = networkValueBits(family, network);
      return bits !== undefined && broken(bits) === undefined;
    },
    isWritableParts(address: unknown, prefixLength: number): boolean {
      if (family === 'IPV4' ? !isIpv4Bits(address) : !isIpv6Bits(address)) return false;
      if (typeof prefixLength !== 'number') return false;
      const network = partsNetwork(address, prefixLength);
      return network !== undefined && broken(network) === undefined;
    },
    isWritableString(text: string): boolean {
      return typeof text === 'string' && judged(text, 0, text.length, 'quiet') !== REFUSED;
    },
  });
  return format;
}

/**
 * Every reason `options` makes no IPv4 network format, in the order they are found: `minPrefix`
 * outside 0 to 32, `maxPrefix` outside it, `minPrefix` above `maxPrefix`, an empty `within`, a
 * `within` entry of the other family, then an `excluding` entry of it. Empty where a format can be
 * made. The refusals are not judged.
 *
 * @throws TypeError if a bound is not a number, a list is not an array, or an entry is not a
 *   network
 */
export function ipv4NetworkOptionViolations(
  options: Ipv4NetworkFormatOptions = {},
): readonly OptionViolation<CidrOption>[] {
  return Object.freeze(judgeOptions('IPV4', options).violations);
}

/**
 * A format of IPv4 networks, which judges host bits and the options it is given. With no option it
 * reads every IPv4 network whose host bits are zero, as {@link STANDARD_IPV4_NETWORK_FORMAT} does.
 *
 * @throws RangeError at the first of {@link ipv4NetworkOptionViolations}
 * @throws TypeError if `options` is not an object, a bound is not a number, a list is not an array,
 *   an entry is not a network, or a refusal is not an object whose every method is a function
 */
export function ipv4NetworkFormat(options: Ipv4NetworkFormatOptions = {}): Ipv4NetworkFormat {
  return networkFormat(
    'IPV4',
    options,
    IPV4_NETWORK_READ_REFUSAL,
    IPV4_NETWORK_WRITE_REFUSAL,
  ) as Ipv4NetworkFormat;
}

/**
 * Every reason `options` makes no IPv6 network format, as {@link ipv4NetworkOptionViolations}
 * answers for IPv4, the prefix lengths 0 to 128.
 *
 * @throws TypeError as {@link ipv4NetworkOptionViolations} throws it
 */
export function ipv6NetworkOptionViolations(
  options: Ipv6NetworkFormatOptions = {},
): readonly OptionViolation<CidrOption>[] {
  return Object.freeze(judgeOptions('IPV6', options).violations);
}

/**
 * A format of IPv6 networks, which judges host bits and the options it is given. With no option it
 * reads every IPv6 network whose host bits are zero, as {@link STANDARD_IPV6_NETWORK_FORMAT} does.
 *
 * @throws RangeError at the first of {@link ipv6NetworkOptionViolations}
 * @throws TypeError as {@link ipv4NetworkFormat} throws it
 */
export function ipv6NetworkFormat(options: Ipv6NetworkFormatOptions = {}): Ipv6NetworkFormat {
  return networkFormat(
    'IPV6',
    options,
    IPV6_NETWORK_READ_REFUSAL,
    IPV6_NETWORK_WRITE_REFUSAL,
  ) as Ipv6NetworkFormat;
}

/** The format of every IPv4 network with no host bits: no option set, and the library's refusals. */
export const STANDARD_IPV4_NETWORK_FORMAT: Ipv4NetworkFormat = ipv4NetworkFormat();

/** The format of every IPv6 network with no host bits: no option set, and the library's refusals. */
export const STANDARD_IPV6_NETWORK_FORMAT: Ipv6NetworkFormat = ipv6NetworkFormat();
