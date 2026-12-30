import { describe, expect, it } from 'vitest';
import {
  hostFormat,
  hostNameFormat,
  hostPortFormat,
  ipv4AddressFormat,
  ipv4NetworkFormat,
  ipv6AddressFormat,
  iriFormat,
  euiFormat,
  mailboxFormat,
  parseIpv4Network,
  uriTemplateFormat,
  type HostPortReadRefusal,
  type IriReadRefusal,
} from '../src/index.js';

/**
 * A caller that binds a field's type to one read and one write of a configured format, as a
 * schema-backed serializer does, through the public surface alone. TypeScript erases a type when
 * the program runs, so the binding is by name: a format's functions are bound to it already, and
 * a caller takes them as function values. A caller's own type binds through `readValue`, its
 * function inserted where the binding is made, and through `writeParts` or `writeString`.
 */

/** One read, the same read of a range, and one write of a field's type. */
interface Tie<T> {
  readonly read: (text: string) => T;
  readonly ranged: (text: string, from: number, to: number) => T;
  readonly write: (value: T) => string;
}

/** A caller's diagnostic, which its refusal makes so that the caller words its own message. */
class Diagnostic extends Error {}

/** Each tie reads `text` within a larger text as it reads it alone, and writes `written`. */
function holds<T>(tie: Tie<T>, text: string, written: string): void {
  const value = tie.read(text);
  const larger = `<${text}>`;
  expect(tie.ranged(larger, 1, larger.length - 1)).toEqual(value);
  expect(tie.write(value)).toBe(written);
  expect(tie.read(tie.write(value))).toEqual(value);
}

describe('a caller that binds a field to a format', () => {
  it('binds an IPv4 address to its host type, its text and a number of its own', () => {
    // The facets a schema states: the networks an address must lie in.
    const format = ipv4AddressFormat({ within: [parseIpv4Network('192.0.2.0/24')] });
    holds(
      { read: format.read, ranged: format.read, write: format.write },
      '192.0.2.1',
      '192.0.2.1',
    );
    holds(
      { read: format.readString, ranged: format.readString, write: format.writeString },
      '192.0.2.1',
      '192.0.2.1',
    );
    const bits = (address: number): number => address;
    holds<number>(
      {
        read: (text) => format.readValue(text, bits),
        ranged: (text, from, to) => format.readValue(text, bits, from, to),
        write: (address) => format.writeParts(address),
      },
      '192.0.2.1',
      '192.0.2.1',
    );
    expect(() => format.read('198.51.100.1')).toThrow(RangeError);
  });

  it('binds an IPv6 address and an IPv4 network to a value of its own', () => {
    const v6 = ipv6AddressFormat();
    holds<bigint>(
      {
        read: (text) => v6.readValue(text, (bits) => bits),
        ranged: (text, from, to) => v6.readValue(text, (bits) => bits, from, to),
        write: (bits) => v6.writeParts(bits),
      },
      '2001:DB8::1',
      '2001:db8::1',
    );
    /** A caller's network: its prefix's bits and its length. */
    class Block {
      constructor(
        readonly bits: number,
        readonly length: number,
      ) {}
    }
    const networks = ipv4NetworkFormat({ minPrefix: 8 });
    const block = (bits: number, length: number): Block => new Block(bits, length);
    holds<Block>(
      {
        read: (text) => networks.readValue(text, block),
        ranged: (text, from, to) => networks.readValue(text, block, from, to),
        write: (b) => networks.writeParts(b.bits, b.length),
      },
      '10.0.0.0/8',
      '10.0.0.0/8',
    );
  });

  it('binds an EUI to its octets and to a number of its own', () => {
    const format = euiFormat({ width: 'EUI_64' });
    holds(
      { read: format.read, ranged: format.read, write: format.write },
      '02-00-5e-10-00-00-00-01',
      '02-00-5E-10-00-00-00-01',
    );
    holds<bigint>(
      {
        read: (text) => format.readValue(text, (bits) => bits),
        ranged: (text, from, to) => format.readValue(text, (bits) => bits, from, to),
        write: (bits) => format.writeParts(bits),
      },
      '02-00-5E-10-00-00-00-01',
      '02-00-5E-10-00-00-00-01',
    );
  });

  it('binds a host to a value of its own, one function a kind of host', () => {
    type Kind =
      | { kind: 'name'; name: string }
      | { kind: 'ipv4'; bits: number }
      | { kind: 'ipv6'; bits: bigint };
    const format = hostFormat();
    const value = {
      name: (text: string, from: number, to: number): Kind => ({
        kind: 'name',
        name: text.slice(from, to),
      }),
      ipv4: (bits: number): Kind => ({ kind: 'ipv4', bits }),
      ipv6: (bits: bigint): Kind => ({ kind: 'ipv6', bits }),
    };
    const tie: Tie<Kind> = {
      read: (text) => format.readValue(text, value),
      ranged: (text, from, to) => format.readValue(text, value, from, to),
      write: (host) =>
        host.kind === 'name'
          ? format.writeString(host.name)
          : host.kind === 'ipv4'
            ? format.writeIpv4(host.bits)
            : format.writeIpv6(host.bits),
    };
    holds(tie, 'example.com', 'example.com');
    holds(tie, '192.0.2.1', '192.0.2.1');
    holds(tie, '[2001:DB8::1]', '2001:db8::1');
  });

  it("binds a host and port, its refusal the caller's own", () => {
    const diagnose: HostPortReadRefusal = {
      syntax: (_text, from, _to, _format, reason, index) =>
        new Diagnostic(
          `not a host and port: ${reason}${index === undefined ? '' : ` at ${String(index - from)}`}`,
        ),
      bound: (_text, _from, _to, _format, constraint, port, bound) =>
        new Diagnostic(`port ${String(port)} is past ${constraint} ${String(bound)}`),
    };
    const format = hostPortFormat({ minPort: 1024, refuseNoPort: true, readRefusal: diagnose });
    holds(
      { read: format.read, ranged: format.read, write: format.write },
      'example.com:8080',
      'example.com:8080',
    );
    expect(() => format.read('<example.com:80>', 1, 15)).toThrow(
      new Diagnostic('port 80 is past MIN_PORT 1024'),
    );
    expect(() => format.read('<a..b:8080>', 1, 10)).toThrow(
      new Diagnostic('not a host and port: HOST at 2'),
    );
    expect(() => format.read('<example.com>', 1, 12)).toThrow(
      new Diagnostic('not a host and port: MISSING_PORT at 11'),
    );
  });

  it('binds a host name, a mailbox, a reference and a template to their text', () => {
    const names = hostNameFormat({ refuseIdn: true });
    holds(
      { read: names.read, ranged: names.read, write: names.write },
      'Example.COM',
      'example.com',
    );
    const mailboxes = mailboxFormat();
    holds(
      { read: mailboxes.read, ranged: mailboxes.read, write: mailboxes.write },
      'ada@example.com',
      'ada@example.com',
    );
    const at = (text: string, from: number, to: number, sign: number): [string, string] => [
      text.slice(from, sign),
      text.slice(sign + 1, to),
    ];
    holds<[string, string]>(
      {
        read: (text) => mailboxes.readValue(text, at),
        ranged: (text, from, to) => mailboxes.readValue(text, at, from, to),
        write: ([local, domain]) => mailboxes.writeString(`${local}@${domain}`),
      },
      'ada@example.com',
      'ada@example.com',
    );
    const refuse: IriReadRefusal = {
      syntax: (_text, _from, _to, _format, reason) => new Diagnostic(reason),
      length: (_text, _from, _to, _format, constraint, count, bound) =>
        new Diagnostic(`${String(count)} past ${constraint} ${String(bound)}`),
      constraint: (_text, _from, _to, _format, constraint) => new Diagnostic(constraint),
    };
    const references = iriFormat({
      grammar: 'URI',
      maxLength: 64,
      schemes: ['https'],
      refuseRelative: true,
      readRefusal: refuse,
    });
    holds(
      { read: references.read, ranged: references.read, write: references.write },
      'https://example.com/a',
      'https://example.com/a',
    );
    expect(() => references.read(`https://example.com/${'a'.repeat(60)}`)).toThrow(
      new Diagnostic('80 past MAX_LENGTH 64'),
    );
    expect(() => references.read('http://example.com/')).toThrow(new Diagnostic('SCHEMES'));
    expect(() => references.read('/a')).toThrow(new Diagnostic('MISSING_SCHEME'));
    const templates = uriTemplateFormat({ maxLevel: 3 });
    holds(
      { read: templates.read, ranged: templates.read, write: templates.write },
      '/a{?b,c}',
      '/a{?b,c}',
    );
  });
});
