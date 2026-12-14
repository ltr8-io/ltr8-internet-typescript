import { describe, expect, it } from 'vitest';
import {
  ipv4AddressToBytes,
  ipv6AddressToBytes,
  parseEui48,
  parseEui64,
  parseIpv4Address,
  parseIpv6Address,
  tryParseEui48,
  tryParseEui64,
} from '../src/index.js';

describe('the octets returned', () => {
  it('are over an ArrayBuffer of their own, by their type and as they are', () => {
    // What takes octets over an `ArrayBuffer` alone, as `Blob` and `crypto.subtle` do.
    const own = (octets: Uint8Array<ArrayBuffer>): boolean =>
      octets.buffer instanceof ArrayBuffer && octets.buffer.byteLength === octets.length;
    expect(own(ipv4AddressToBytes(parseIpv4Address('192.0.2.1')))).toBe(true);
    expect(own(ipv6AddressToBytes(parseIpv6Address('2001:db8::1')))).toBe(true);
    expect(own(parseEui48('00-1B-63-84-45-E6'))).toBe(true);
    expect(own(parseEui64('00-1B-63-FF-FE-84-45-E6'))).toBe(true);
    const tried = [tryParseEui48('00-1B-63-84-45-E6'), tryParseEui64('00-1B-63-FF-FE-84-45-E6')];
    for (const octets of tried) {
      expect(octets !== undefined && own(octets)).toBe(true);
    }
  });
});
