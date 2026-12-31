import { describe, expect, it } from 'vitest';
import {
  HostPortSyntaxError,
  type HostPortSyntaxReason,
  HostSyntaxError,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  hostPort,
  hostPortFormat,
  hostPortHost,
  hostPortOptionViolations,
  hostPortPort,
} from '../src/index.js';
import { refusalOf, thrownOf } from './support.js';

function refused(text: string): { reason: HostPortSyntaxReason; index?: number } {
  try {
    STANDARD_HOST_PORT_FORMAT.read(text);
  } catch (error) {
    if (!(error instanceof HostPortSyntaxError)) throw error;
    expect(refusalOf(STANDARD_HOST_PORT_FORMAT, text)).toMatchObject({ reason: error.reason });
    return 'index' in error
      ? { reason: error.reason, index: error.index }
      : { reason: error.reason };
  }
  throw new Error(`accepted: ${text}`);
}

describe('a host and port (RFC 3986 sections 3.2.2 and 3.2.3)', () => {
  it('reads a host name, an IPv4 address and a bracketed IPv6 address, each with a port or none', () => {
    expect(STANDARD_HOST_PORT_FORMAT.read('Example.COM:8080')).toBe('example.com:8080');
    expect(STANDARD_HOST_PORT_FORMAT.read('192.0.2.1')).toBe('192.0.2.1');
    expect(STANDARD_HOST_PORT_FORMAT.read('192.0.2.1:80')).toBe('192.0.2.1:80');
    expect(STANDARD_HOST_PORT_FORMAT.read('[::1]:443')).toBe('[::1]:443');
    expect(STANDARD_HOST_PORT_FORMAT.read('[0:0:0:0:0:0:0:1]')).toBe('[::1]');
    expect(STANDARD_HOST_PORT_FORMAT.read('bücher.example:1')).toBe('bücher.example:1');
    expect(STANDARD_HOST_PORT_FORMAT.read('xn--bcher-kva.example:1')).toBe('bücher.example:1');
  });

  it('is its canonical text, so one value is one string', () => {
    expect(STANDARD_HOST_PORT_FORMAT.read('[::1]:0443')).toBe(
      STANDARD_HOST_PORT_FORMAT.read('[0::1]:443'),
    );
    expect(STANDARD_HOST_PORT_FORMAT.read('example.com:')).toBe(
      STANDARD_HOST_PORT_FORMAT.read('example.com'),
    );
    expect(STANDARD_HOST_PORT_FORMAT.read('[::1]:')).toBe('[::1]');
    expect(STANDARD_HOST_PORT_FORMAT.read('h:00000')).toBe('h:0');
    expect(STANDARD_HOST_PORT_FORMAT.read('h:65535')).toBe('h:65535');
  });

  it('gives its host, an IPv6 address unbracketed, and its port', () => {
    const v6 = STANDARD_HOST_PORT_FORMAT.read('[2001:DB8::1]:8443');
    expect(hostPortHost(v6)).toBe('2001:db8::1');
    expect(hostPortPort(v6)).toBe(8443);
    expect(hostPortHost(STANDARD_HOST_PORT_FORMAT.read('example.com'))).toBe('example.com');
    expect(hostPortPort(STANDARD_HOST_PORT_FORMAT.read('example.com:'))).toBeUndefined();
    expect(hostPortPort(STANDARD_HOST_PORT_FORMAT.read('example.com:0'))).toBe(0);
  });

  it('is made from a host and a port', () => {
    expect(hostPort(STANDARD_HOST_FORMAT.read('::1'), 443)).toBe('[::1]:443');
    expect(hostPort(STANDARD_HOST_FORMAT.read('example.com'))).toBe('example.com');
    expect(() => hostPort(STANDARD_HOST_FORMAT.read('example.com'), 65536)).toThrow(RangeError);
    expect(() => hostPort(STANDARD_HOST_FORMAT.read('example.com'), 1.5)).toThrow(RangeError);
  });

  it('refuses a second colon outside brackets as an IPv6 address unbracketed, at that colon', () => {
    expect(refused('::1')).toEqual({ reason: 'UNBRACKETED_IPV6', index: 1 });
    expect(refused('2001:db8::1:443')).toEqual({ reason: 'UNBRACKETED_IPV6', index: 8 });
    expect(refused('example.com:80:90')).toEqual({ reason: 'UNBRACKETED_IPV6', index: 14 });
  });

  it('refuses a bracket left open, and anything but a port after one closed', () => {
    expect(refused('[::1')).toEqual({ reason: 'UNCLOSED_IP_LITERAL', index: 0 });
    expect(refused('[::1]x')).toEqual({ reason: 'AFTER_IP_LITERAL', index: 5 });
    expect(refused('[::1]]')).toEqual({ reason: 'AFTER_IP_LITERAL', index: 5 });
  });

  it('judges the delimiters before the host', () => {
    expect(refused('[[::1]]:80')).toEqual({ reason: 'AFTER_IP_LITERAL', index: 6 });
    expect(refused('-bad::80')).toEqual({ reason: 'UNBRACKETED_IPV6', index: 5 });
  });

  it('refuses a host name over 253 octets with no index, its NAME_TOO_LONG the cause', () => {
    const long = `${'a'.repeat(63)}.`.repeat(4).slice(0, 254);
    const refusal = refusalOf(STANDARD_HOST_PORT_FORMAT, `${long}:80`);
    expect(refusal).toMatchObject({ reason: 'HOST_TOO_LONG', cause: { reason: 'NAME_TOO_LONG' } });
    expect(refusal !== undefined && 'index' in refusal).toBe(false);
    expect(refused(`${long}:80`)).toEqual({ reason: 'HOST_TOO_LONG' });
  });

  it('refuses a host as a host is refused, at its index, the host refusal its cause', () => {
    expect(refused(':8080')).toEqual({ reason: 'HOST', index: 0 });
    expect(refused('-bad.example:80')).toEqual({ reason: 'HOST', index: 0 });
    expect(refused('[v1.x]:80')).toEqual({ reason: 'HOST', index: 1 });
    expect(refused('[fe80::1%25eth0]')).toEqual({ reason: 'HOST', index: 8 });
    try {
      STANDARD_HOST_PORT_FORMAT.read('a..b:1');
    } catch (error) {
      expect(error).toBeInstanceOf(HostPortSyntaxError);
      expect((error as HostPortSyntaxError).cause).toBeInstanceOf(HostSyntaxError);
      expect((error as HostPortSyntaxError).cause?.reason).toBe('EMPTY_LABEL');
    }
    expect(refusalOf(STANDARD_HOST_PORT_FORMAT, 'a..b:1')).toMatchObject({
      reason: 'HOST',
      index: 2,
      cause: { reason: 'EMPTY_LABEL', index: 2 },
    });
  });

  it('judges the host before the port', () => {
    expect(refused('-bad:x')).toEqual({ reason: 'HOST', index: 0 });
  });

  it('refuses a port of other than digits, or above 65535', () => {
    expect(refused('h:8o')).toEqual({ reason: 'PORT', index: 3 });
    // A character beyond the Basic Multilingual Plane before it is two units of the index.
    expect(refused('\u{20BB7}.example:8a')).toEqual({ reason: 'PORT', index: 12 });
    expect(refused('h:+80')).toEqual({ reason: 'PORT', index: 2 });
    expect(refused('h:65536')).toEqual({ reason: 'PORT_RANGE', index: 2 });
    expect(refused('h:000065536')).toEqual({ reason: 'PORT_RANGE', index: 2 });
    expect(refused('h:99999999999999999999999')).toEqual({ reason: 'PORT_RANGE', index: 2 });
  });

  it('answers undefined and false, and throws nothing, for a text refused or a non-string', () => {
    expect(STANDARD_HOST_PORT_FORMAT.tryRead('::1')).toBeUndefined();
    expect(STANDARD_HOST_PORT_FORMAT.isValid('::1')).toBe(false);
    expect(STANDARD_HOST_PORT_FORMAT.tryRead(42 as unknown as string)).toBeUndefined();
    expect(STANDARD_HOST_PORT_FORMAT.isValid(42 as unknown as string)).toBe(false);
    expect(refusalOf(STANDARD_HOST_PORT_FORMAT, 'example.com:80')).toBeUndefined();
    expect(Object.isFrozen(refusalOf(STANDARD_HOST_PORT_FORMAT, '::1'))).toBe(true);
  });
});

describe('a host and port parser', () => {
  it('reads every host and port with no option set', () => {
    const parser = hostPortFormat();
    expect(parser.read('bücher.example')).toBe('bücher.example');
    expect(parser.options).toEqual({ refuseIdn: false, refuseNoPort: false });
  });

  it('refuses an internationalized host name under refuseIdn as HOST, at the label, however written', () => {
    const parser = hostPortFormat({ refuseIdn: true });
    const idn = (text: string): unknown => {
      const refused = refusalOf(parser, text);
      return refused === undefined
        ? undefined
        : { reason: refused.reason, index: refused.index, cause: refused.cause?.reason };
    };
    expect(idn('xn--bcher-kva.example:80')).toEqual({
      reason: 'HOST',
      index: 0,
      cause: 'INTERNATIONALIZED_LABEL',
    });
    expect(idn('a.XN--bcher-kva:80')).toEqual({
      reason: 'HOST',
      index: 2,
      cause: 'INTERNATIONALIZED_LABEL',
    });
    expect(idn('www.b\u00fccher.example')).toEqual({
      reason: 'HOST',
      index: 4,
      cause: 'INTERNATIONALIZED_LABEL',
    });
    // The host's own faults before the label come first, and the delimiters before the host.
    expect(idn('a_b.b\u00fccher:1')).toEqual({
      reason: 'HOST',
      index: 1,
      cause: 'LABEL_CHARACTER',
    });
    expect(idn('b\u00fccher:1:2')).toEqual({
      reason: 'UNBRACKETED_IPV6',
      index: 8,
      cause: undefined,
    });
    expect(idn('ab--c.example:1')).toEqual({ reason: 'HOST', index: 2, cause: 'RESERVED_HYPHENS' });
    expect(parser.isValid('example.com:80')).toBe(true);
    expect(parser.isValid('[::1]:80')).toBe(true);
    expect(parser.isValid('192.0.2.1:80')).toBe(true);
    expect(() => parser.read('bücher.example')).toThrow(HostPortSyntaxError);
    expect(hostPortFormat({ refuseIdn: false }).read('xn--bcher-kva.example')).toBe(
      'bücher.example',
    );
  });

  it("holds the host's INTERNATIONALIZED_LABEL as the cause of HOST, its index into the host", () => {
    const thrown = thrownOf(() => hostPortFormat({ refuseIdn: true }).read('a.bücher.example:1'));
    expect(thrown.reason).toBe('HOST');
    expect(thrown.index).toBe(2);
    expect(thrown.cause).toMatchObject({ reason: 'INTERNATIONALIZED_LABEL', index: 2 });
    const error = (() => {
      try {
        hostPortFormat({ refuseIdn: true }).read('a.bücher.example:1');
      } catch (caught) {
        return caught;
      }
      return undefined;
    })();
    expect((error as Error).cause).toBeInstanceOf(HostSyntaxError);
  });

  it("refuses no port, an empty one included, under refuseNoPort, at the text's length", () => {
    const parser = hostPortFormat({ refuseNoPort: true });
    expect(refusalOf(parser, 'example.com')).toStrictEqual({ reason: 'MISSING_PORT', index: 11 });
    expect(refusalOf(parser, 'example.com:')).toStrictEqual({ reason: 'MISSING_PORT', index: 12 });
    expect(refusalOf(parser, '[::1]')).toStrictEqual({ reason: 'MISSING_PORT', index: 5 });
    expect(refusalOf(parser, '[::1]:')).toStrictEqual({ reason: 'MISSING_PORT', index: 6 });
    expect(refusalOf(parser, '192.0.2.1')).toStrictEqual({ reason: 'MISSING_PORT', index: 9 });
    // A port's characters and value are judged after its absence, and the host before it.
    expect(refusalOf(parser, 'example.com:x')).toStrictEqual({ reason: 'PORT', index: 12 });
    expect(refusalOf(parser, 'example.com:65536')).toStrictEqual({
      reason: 'PORT_RANGE',
      index: 12,
    });
    expect(refusalOf(parser, 'a_b')).toMatchObject({ reason: 'HOST', index: 1 });
    expect(refusalOf(parser, '[::1')).toStrictEqual({ reason: 'UNCLOSED_IP_LITERAL', index: 0 });
    expect(parser.isValid('example.com:0')).toBe(true);
    expect(hostPortFormat({ refuseNoPort: false }).isValid('example.com')).toBe(true);
  });

  it('refuses under both as the read is judged: the host, then the port', () => {
    const parser = hostPortFormat({ refuseIdn: true, refuseNoPort: true, minPort: 10 });
    expect(refusalOf(parser, 'bücher.example')).toMatchObject({ reason: 'HOST', index: 0 });
    expect(refusalOf(parser, 'example.com')).toStrictEqual({ reason: 'MISSING_PORT', index: 11 });
    expect(refusalOf(parser, 'example.com:1')).toStrictEqual({ constraint: 'MIN_PORT', bound: 10 });
  });

  it('writes a value as its text is read: HOST, then MISSING_PORT, then the bounds', () => {
    const parser = hostPortFormat({ refuseIdn: true, refuseNoPort: true, maxPort: 10 });
    const value = (text: string) => STANDARD_HOST_PORT_FORMAT.read(text);
    expect(thrownOf(() => parser.write(value('xn--bcher-kva.example')))).toMatchObject({
      reason: 'HOST',
      index: 0,
      cause: { reason: 'INTERNATIONALIZED_LABEL', index: 0 },
    });
    expect(thrownOf(() => parser.write(value('example.com')))).toStrictEqual({
      reason: 'MISSING_PORT',
      index: 11,
    });
    expect(thrownOf(() => parser.write(value('example.com:11')))).toStrictEqual({
      constraint: 'MAX_PORT',
      bound: 10,
    });
    expect(thrownOf(() => parser.writeIpv4(0xc0000201, undefined))).toStrictEqual({
      reason: 'MISSING_PORT',
      index: 9,
    });
    expect(thrownOf(() => parser.writeString('bücher.example:1'))).toMatchObject({
      reason: 'HOST',
    });
    expect(parser.isWritable(value('xn--bcher-kva.example:1'))).toBe(false);
    expect(parser.isWritable(value('example.com'))).toBe(false);
    expect(parser.isWritableIpv6(1n, undefined)).toBe(false);
    expect(parser.isWritableIpv6(1n, 1)).toBe(true);
    expect(parser.write(value('example.com:1'))).toBe('example.com:1');
  });

  it('holds a port to its bounds, and a value with no port to none of them', () => {
    const parser = hostPortFormat({ minPort: 1024, maxPort: 49151 });
    expect(refusalOf(parser, 'h:80')).toMatchObject({ constraint: 'MIN_PORT' });
    expect(refusalOf(parser, 'h:50000')).toMatchObject({ constraint: 'MAX_PORT' });
    expect(parser.isValid('h:8080')).toBe(true);
    expect(parser.isValid('h')).toBe(true);
    expect(parser.isWritable(STANDARD_HOST_PORT_FORMAT.read('h:80'))).toBe(false);
    expect(thrownOf(() => parser.write(STANDARD_HOST_PORT_FORMAT.read('h:80')))).toMatchObject({
      constraint: 'MIN_PORT',
    });
    expect(parser.options).toEqual({
      refuseIdn: false,
      refuseNoPort: false,
      minPort: 1024,
      maxPort: 49151,
    });
  });

  it('answers a syntax refusal before a constraint', () => {
    expect(refusalOf(hostPortFormat({ minPort: 10 }), '::1')).toEqual({
      reason: 'UNBRACKETED_IPV6',
      index: 1,
    });
  });

  it('makes no parser of bounds outside the ports, or crossed', () => {
    expect(hostPortOptionViolations({ minPort: -1, maxPort: 65536 })).toEqual([
      expect.objectContaining({ rule: 'OUT_OF_RANGE', option: 'minPort' }),
      expect.objectContaining({ rule: 'OUT_OF_RANGE', option: 'maxPort' }),
    ]);
    expect(hostPortOptionViolations({ minPort: 2, maxPort: 1 })).toEqual([
      expect.objectContaining({ rule: 'CONFLICT', option: 'minPort', other: 'maxPort' }),
    ]);
    expect(hostPortOptionViolations({ minPort: 0, maxPort: 65535 })).toEqual([]);
    expect(() => hostPortFormat({ minPort: 2, maxPort: 1 })).toThrow(RangeError);
    expect(() => hostPortFormat({ refuseIdn: 'no' as unknown as boolean })).toThrow(TypeError);
  });
});
