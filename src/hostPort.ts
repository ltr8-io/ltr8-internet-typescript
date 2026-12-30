/**
 * A host and port as RFC 3986 sections 3.2.2 and 3.2.3 write them in an authority with no
 * userinfo: `example.com:8080`, `[::1]:443`, `192.0.2.1`. What a listener binds and an allowlist
 * names.
 *
 * **The host is a {@link Host}**, a DNS name or an address, not the authority's `reg-name`, which
 * admits any `unreserved`, `sub-delims` or percent-encoding, the empty name included, and holds
 * no address a name can be resolved against. Two spellings differ from a host's: an IPv6 address
 * must be bracketed, the port's colon being ambiguous after a bare one, and nothing is empty.
 *
 * **The port is 0 to 65535** (RFC 6335 section 6), digits alone, leading zeros read as the number
 * they write. `host:` is read as `host`: section 3.2.3 has a producer omit an empty port, and
 * section 6.2.3 holds the two equivalent.
 */

import type { HostPortSyntaxReason } from './errors.js';
import { hostKind, judgeHost, type Host } from './host.js';
import { hostSyntaxError, hostSyntaxRefusal, isRefusal, type HostFault } from './hostName.js';
import { requireString } from './text.js';

declare const hostPortBrand: unique symbol;

/**
 * A host and port, its canonical text: the {@link Host}'s, an IPv6 address in brackets, then `:`
 * and the port in decimal without leading zeros where there is one. Two are the same exactly
 * when they are `===`: `[::1]:0443`, `[0:0:0:0:0:0:0:1]:443` and `[::1]:443` are one value, and
 * `example.com` and `example.com:` another. {@link hostPortHost} and {@link hostPortPort} read
 * its parts.
 */
export type HostPort = string & { readonly [hostPortBrand]: true };

/** The highest port, RFC 6335 section 6's. */
export const MAX_PORT = 65535;

/** A host and port read: the host's canonical text, and the port where there is one. */
export interface ReadHostPort {
  readonly host: Host;
  readonly port: number | undefined;
}

/** A refusal as the reading finds it, the host's own within it for `HOST`. */
export interface HostPortFault {
  readonly reason: HostPortSyntaxReason;
  readonly index?: number;
  /** The host's own refusal, for `HOST` and `HOST_TOO_LONG`. */
  readonly host?: HostFault;
}

export function isFault(read: ReadHostPort | Host | HostPortFault): read is HostPortFault {
  return typeof read !== 'string' && 'reason' in read;
}

/** The port `text` holds from `start`, or its refusal; `undefined` where nothing follows. */
function readPort(text: string, start: number): number | undefined | HostPortFault {
  if (start === text.length) return undefined;
  let value = 0;
  for (let i = start; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit < 0x30 || unit > 0x39) {
      return { reason: 'PORT', index: i };
    }
    // Held at the first value past the bound, so a long run of digits cannot lose precision.
    value = Math.min(value * 10 + (unit - 0x30), MAX_PORT + 1);
  }
  return value > MAX_PORT ? { reason: 'PORT_RANGE', index: start } : value;
}

/**
 * The host `hostText` names, standing at `start` in the text, or its refusal: `HOST` at the
 * host's index, or `HOST_TOO_LONG` where the host's refusal names no place.
 */
function readHost(hostText: string, start: number, refuseIdn: boolean): Host | HostPortFault {
  const judged = judgeHost(hostText, refuseIdn);
  if (!isRefusal(judged)) return judged;
  return judged.index === undefined
    ? { reason: 'HOST_TOO_LONG', host: judged }
    : { reason: 'HOST', index: start + judged.index, host: judged };
}

/**
 * The host and port `text` names, or the refusal of it: the delimiters first, then the host, its
 * name refused where `refuseIdn` refuses one, then where `refuseNoPort` is set the port's absence,
 * then the port's characters, then its value.
 */
export function judgeHostPort(
  text: string,
  refuseIdn = false,
  refuseNoPort = false,
): ReadHostPort | HostPortFault {
  let host: Host | HostPortFault;
  let portStart: number;
  if (text.startsWith('[')) {
    const close = text.indexOf(']');
    if (close < 0) {
      return { reason: 'UNCLOSED_IP_LITERAL', index: 0 };
    }
    if (close + 1 < text.length && text.charCodeAt(close + 1) !== 0x3a) {
      return { reason: 'AFTER_IP_LITERAL', index: close + 1 };
    }
    host = readHost(text.slice(0, close + 1), 0, refuseIdn);
    if (isFault(host)) return host;
    portStart = close + 2;
  } else {
    const colon = text.indexOf(':');
    const second = colon < 0 ? -1 : text.indexOf(':', colon + 1);
    if (second >= 0) {
      return { reason: 'UNBRACKETED_IPV6', index: second };
    }
    host = readHost(colon < 0 ? text : text.slice(0, colon), 0, refuseIdn);
    if (isFault(host)) return host;
    portStart = colon < 0 ? text.length : colon + 1;
  }
  if (refuseNoPort && portStart >= text.length) {
    return { reason: 'MISSING_PORT', index: text.length };
  }
  const port = readPort(text, Math.min(portStart, text.length));
  if (typeof port === 'object') return port;
  return { host, port };
}

/** A value's canonical text, from its parts. */
export function hostPortText(host: Host, port: number | undefined): HostPort {
  const written = hostKind(host) === 'IPV6' ? `[${host}]` : host;
  return (port === undefined ? written : `${written}:${String(port)}`) as HostPort;
}

/**
 * The host and port of a host and a port, or of a host alone.
 *
 * @param host - a host as a host format reads one, in any of its spellings
 * @param port - a port of 0 to 65535, or `undefined` for none
 * @throws HostSyntaxError if `host` is not a host
 * @throws RangeError if `port` is given and is not an integer of 0 to 65535
 * @throws TypeError if `host` is not a string
 */
export function hostPort(host: Host, port?: number): HostPort {
  requireString(host, 'host');
  const read = judgeHost(host);
  if (isRefusal(read)) {
    throw hostSyntaxError('a host', hostSyntaxRefusal(read));
  }
  if (port !== undefined && !(Number.isInteger(port) && port >= 0 && port <= MAX_PORT)) {
    throw new RangeError(`port ${String(port)} is not an integer of 0 to 65535`);
  }
  return hostPortText(read, port);
}

/** The end of the host in a value's text: after the `]` of an IPv6 address, or at the `:`. */
function hostEnd(value: string): number {
  if (value.startsWith('[')) return value.indexOf(']') + 1;
  const colon = value.indexOf(':');
  return colon < 0 ? value.length : colon;
}

/** The host of a host and port, its canonical text: an IPv6 address without brackets. */
export function hostPortHost(value: HostPort): Host {
  requireString(value, 'value');
  const end = hostEnd(value);
  return (value.startsWith('[') ? value.slice(1, end - 1) : value.slice(0, end)) as Host;
}

/** The port of a host and port, or `undefined` where it has none. */
export function hostPortPort(value: HostPort): number | undefined {
  requireString(value, 'value');
  const end = hostEnd(value);
  return end < value.length ? Number(value.slice(end + 1)) : undefined;
}
