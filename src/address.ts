/**
 * IPv4 and IPv6 addresses read from text and written back: RFC 3986's `IPv4address` (four
 * `dec-octet`s, no leading zeros, no short or integer forms) and RFC 4291 section 2.2's IPv6 text
 * forms, written in RFC 5952's spelling.
 *
 * The grammar is stricter than the lenient literal parsing common to network stacks, which takes
 * `0177.0.0.1`, the short form `1.2.3` and a bare 32-bit integer: the leniency behind well-known
 * filter bypasses, where a validator and the stack disagree about the address a text names.
 */

import { familyOctets, scanAddress } from './addressGrammar.js';
import type { AddressFamily, InternetAddressSyntaxRefusal } from './errors.js';
import { requireString } from './text.js';
import { octetsSnapshot } from './octets.js';

declare const ipv4Brand: unique symbol;
declare const ipv6Brand: unique symbol;

/**
 * An IPv4 address: 32 bits, held as its dotted-quad text, four decimal octets with no leading
 * zero, as in `192.0.2.1`.
 *
 * It is a string, so it is immutable, two are the same address exactly when they are `===`, it is
 * a key of a `Map` and a member of a `Set` as it stands, and it is written wherever text is. Each
 * address has one such text. Only an address format, {@link ipv4AddressFromBytes} and the
 * other functions that answer one make one, and the type says so: a string that came from none
 * of them is not assignable to it.
 */
export type Ipv4Address = string & { readonly [ipv4Brand]: true };

/**
 * An IPv6 address: 128 bits, held as its text in RFC 5952's form: lower-case hexadecimal, no
 * leading zeros in a group, the longest run of two or more zero groups (the first, on a tie)
 * written `::`, and an IPv4-mapped address with its dotted tail, as in `2001:db8::1` and
 * `::ffff:192.0.2.1`. It carries no zone and no brackets.
 *
 * It is a string, so it is immutable, two are the same address exactly when they are `===`, and
 * it is a key of a `Map` as it stands: each 128 bits has one such text, so every spelling of an
 * address reads to one value. An IPv4 address and the IPv6 address that maps it are two values.
 * Only an address format, {@link ipv6AddressFromBytes} and the other functions that answer one
 * make one.
 */
export type Ipv6Address = string & { readonly [ipv6Brand]: true };

/** An address of either family. */
export type InternetAddress = Ipv4Address | Ipv6Address;

const DIGITS = '0123456789abcdef';

/** `octets[offset..offset + 4)` as dotted-quad text. */
export function ipv4Text(octets: Uint8Array, offset = 0): string {
  return (
    `${String(octets[offset] ?? 0)}.${String(octets[offset + 1] ?? 0)}.` +
    `${String(octets[offset + 2] ?? 0)}.${String(octets[offset + 3] ?? 0)}`
  );
}

function group(octets: Uint8Array, index: number): number {
  return ((octets[index * 2] ?? 0) << 8) | (octets[index * 2 + 1] ?? 0);
}

/**
 * Sixteen octets in RFC 5952's form. The form is one text for each 128 bits, which is what lets
 * the text be the value: a spelling that is not this one reads to it.
 */
export function ipv6Text(octets: Uint8Array): string {
  // RFC 5952 section 5: an IPv4-mapped address keeps its dotted tail, the spelling a reader of
  // one expects back.
  if (
    group(octets, 0) === 0 &&
    group(octets, 1) === 0 &&
    group(octets, 2) === 0 &&
    group(octets, 3) === 0 &&
    group(octets, 4) === 0 &&
    group(octets, 5) === 0xffff
  ) {
    return `::ffff:${ipv4Text(octets, 12)}`;
  }
  let bestStart = -1;
  // A run of one is never compressed (RFC 5952 section 4.2.2).
  let bestLength = 1;
  for (let i = 0; i < 8; i++) {
    if (group(octets, i) !== 0) continue;
    let end = i;
    while (end < 8 && group(octets, end) === 0) end++;
    if (end - i > bestLength) {
      bestStart = i;
      bestLength = end - i;
    }
    i = end;
  }
  let text = '';
  for (let i = 0; i < 8; i++) {
    if (i === bestStart) {
      // Always both colons: the run may end the address, and there is then no group after it to
      // supply the second one.
      text += '::';
      i += bestLength - 1;
      continue;
    }
    if (text.length > 0 && !text.endsWith(':')) text += ':';
    const value = group(octets, i);
    let digits = '';
    for (let shift = 12; shift >= 0; shift -= 4) {
      const nibble = (value >> shift) & 0xf;
      if (digits.length > 0 || nibble !== 0 || shift === 0) digits += DIGITS.charAt(nibble);
    }
    text += digits;
  }
  return text;
}

/** A family's canonical text of its octets. */
export function addressText(family: AddressFamily, octets: Uint8Array): InternetAddress {
  return (family === 'IPV4' ? ipv4Text(octets) : ipv6Text(octets)) as InternetAddress;
}

/** The octets `text` names as an address of `family`, or the refusal. */
export function readAddress(
  family: AddressFamily,
  text: string,
): Uint8Array<ArrayBuffer> | InternetAddressSyntaxRefusal {
  requireString(text);
  const out = new Uint8Array(familyOctets(family));
  return scanAddress(family, text, 0, text.length, out) ?? out;
}

/** The octets of an address value, whose text is of its family by construction. */
export function addressOctets(family: AddressFamily, address: string): Uint8Array<ArrayBuffer> {
  const read = readAddress(family, address);
  if (!(read instanceof Uint8Array)) {
    throw new TypeError(`not an ${family === 'IPV4' ? 'Ipv4Address' : 'Ipv6Address'}`);
  }
  return read;
}

function fromBytes(family: AddressFamily, given: Uint8Array): InternetAddress {
  const octets = octetsSnapshot(given);
  if (octets === undefined) {
    throw new TypeError('octets must be a Uint8Array');
  }
  const expected = familyOctets(family);
  if (octets.length !== expected) {
    throw new RangeError(`expected ${String(expected)} octets, found ${String(octets.length)}`);
  }
  return addressText(family, octets);
}

/**
 * The IPv4 address of four octets, the first the first of the dotted quad. The array is read and
 * not kept.
 *
 * @throws RangeError if `octets` does not hold exactly 4
 * @throws TypeError if `octets` is not a `Uint8Array`
 */
export function ipv4AddressFromBytes(octets: Uint8Array): Ipv4Address {
  return fromBytes('IPV4', octets) as Ipv4Address;
}

/** The four octets of an address, in a new array the caller may change. */
export function ipv4AddressToBytes(address: Ipv4Address): Uint8Array<ArrayBuffer> {
  return addressOctets('IPV4', address);
}

/**
 * The IPv6 address of sixteen octets, the first the most significant. The array is read and not
 * kept. Sixteen octets that map an IPv4 address make an IPv6 address, never an IPv4 one.
 *
 * @throws RangeError if `octets` does not hold exactly 16
 * @throws TypeError if `octets` is not a `Uint8Array`
 */
export function ipv6AddressFromBytes(octets: Uint8Array): Ipv6Address {
  return fromBytes('IPV6', octets) as Ipv6Address;
}

/** The sixteen octets of an address, in a new array the caller may change. */
export function ipv6AddressToBytes(address: Ipv6Address): Uint8Array<ArrayBuffer> {
  return addressOctets('IPV6', address);
}
