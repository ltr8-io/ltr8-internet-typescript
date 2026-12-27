import { describe, expect, it } from 'vitest';
import {
  STANDARD_IPV4_ADDRESS_FORMAT,
  STANDARD_IPV6_ADDRESS_FORMAT,
  STANDARD_MAC_ADDRESS_FORMAT,
  ipv4AddressToBytes,
  ipv6AddressToBytes,
} from '../src/index.js';
import { EUI_64_FORMAT } from './support.js';

describe('the octets returned', () => {
  it('are over an ArrayBuffer of their own, by their type and as they are', () => {
    // What takes octets over an `ArrayBuffer` alone, as `Blob` and `crypto.subtle` do.
    const own = (octets: Uint8Array<ArrayBuffer>): boolean =>
      octets.buffer instanceof ArrayBuffer && octets.buffer.byteLength === octets.length;
    expect(own(ipv4AddressToBytes(STANDARD_IPV4_ADDRESS_FORMAT.read('192.0.2.1')))).toBe(true);
    expect(own(ipv6AddressToBytes(STANDARD_IPV6_ADDRESS_FORMAT.read('2001:db8::1')))).toBe(true);
    expect(own(STANDARD_MAC_ADDRESS_FORMAT.read('00-1B-63-84-45-E6'))).toBe(true);
    expect(own(EUI_64_FORMAT.read('00-1B-63-FF-FE-84-45-E6'))).toBe(true);
    const tried = [
      STANDARD_MAC_ADDRESS_FORMAT.tryRead('00-1B-63-84-45-E6'),
      EUI_64_FORMAT.tryRead('00-1B-63-FF-FE-84-45-E6'),
    ];
    for (const octets of tried) {
      expect(octets !== undefined && own(octets)).toBe(true);
    }
  });
});
