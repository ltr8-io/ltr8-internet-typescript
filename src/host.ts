/**
 * A host as RFC 3987's `ihost` names one, profiled to DNS: a host name, an IPv4 address or an
 * IPv6 address -- what a listener binds and what an allowlist names. One value, never both: a
 * name never equals an address.
 *
 * **Brackets are a second spelling of an IPv6 address.** A URI brackets one so that it can find
 * the port after it, and operators copy `[::1]` out of URLs; the address is the value, so `[::1]`
 * and `::1` are one, written back unbracketed. A zone identifier (`fe80::1%eth0`) is refused, as
 * is any percent-encoding.
 */

import { addressText, type Ipv4Address, type Ipv6Address } from './address.js';
import { scanIpv4, scanIpv6 } from './addressGrammar.js';
import { isRefusal, judgeHostName, type HostFault, type HostName } from './hostName.js';
import { requireString } from './text.js';

/**
 * A host: a {@link HostName}, an `Ipv4Address` or an `Ipv6Address`, each its canonical text: the
 * name's U-labels, a dotted quad, RFC 5952's text without brackets.
 *
 * Each member keeps its own equality, and all three are strings, so two hosts are the same host
 * exactly when they are `===`: `::1` and `0:0:0:0:0:0:0:1` read to one value, and `127.0.0.1`
 * and its IPv4-mapped `::ffff:127.0.0.1` to two. {@link hostKind} says which member a host is.
 */
export type Host = HostName | Ipv4Address | Ipv6Address;

/** Which member of {@link Host} a value is. */
export type HostKind = 'HOST_NAME' | 'IPV4' | 'IPV6';

/** Whether `text` is not empty and holds digits and dots alone. */
function isDottedDigits(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (!(unit === 0x2e || (unit >= 0x30 && unit <= 0x39))) return false;
  }
  return text.length > 0;
}

/** `NOT_IPV6`'s index in text refused as an IPv6 host. */
function ipv6Refused(text: string, bracketed: boolean): number {
  if (!bracketed) {
    return scanIpv6(text, 0, text.length, undefined)?.index ?? text.length;
  }
  const close = text.indexOf(']');
  const scanned = scanIpv6(text, 1, close < 0 ? text.length : close, undefined);
  if (scanned !== undefined) return scanned.index;
  return close < 0 ? text.length : close + 1;
}

/**
 * The host `text` names, or the refusal of it, as `hostPort.ts` reads a host too, where
 * `refuseIdn` refuses a name with an internationalized label.
 */
export function judgeHost(text: string, refuseIdn = false): Host | HostFault {
  const bracketed = text.startsWith('[');
  if (bracketed || text.includes(':')) {
    const percent = text.indexOf('%');
    if (percent >= 0) {
      return {
        reason: 'ZONE_IDENTIFIER',
        index: percent,
        detail: 'carries a zone identifier, which is local to one machine and not part of a host',
      };
    }
    const octets = new Uint8Array(16);
    const accepted =
      bracketed && !text.endsWith(']')
        ? false
        : bracketed
          ? scanIpv6(text, 1, text.length - 1, octets) === undefined
          : scanIpv6(text, 0, text.length, octets) === undefined;
    if (!accepted) {
      return {
        reason: 'NOT_IPV6',
        index: ipv6Refused(text, bracketed),
        detail: "is not an IPv6 address, and a host holding ':' or '[' must be one",
      };
    }
    return addressText('IPV6', octets);
  }
  const ipv4 = scanIpv4(text, 0, text.length, undefined, 0);
  if (ipv4 === undefined) {
    // RFC 3986's grammar has one spelling of each IPv4 address, so the text read is the value.
    return text as Ipv4Address;
  }
  if (isDottedDigits(text)) {
    return {
      reason: 'NOT_IPV4',
      index: ipv4.index,
      detail: "is not an IPv4 address, and a host name's last label begins with a letter",
    };
  }
  const name = judgeHostName(text, refuseIdn);
  return isRefusal(name) ? name : (name.unicode as HostName);
}

/**
 * Which member a host is, read from its text: only an IPv6 address holds a colon, and of the
 * other two only an IPv4 address has a last label that begins with a digit.
 */
export function hostKind(host: Host): HostKind {
  requireString(host, 'host');
  if (host.includes(':')) return 'IPV6';
  return scanIpv4(host, 0, host.length, undefined, 0) === undefined ? 'IPV4' : 'HOST_NAME';
}
