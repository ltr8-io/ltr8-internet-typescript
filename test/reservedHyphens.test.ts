import { describe, expect, it } from 'vitest';
import {
  type HostSyntaxReason,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  hostKind,
  hostNameAscii,
  hostNameFormat,
  hostPortHost,
  mailboxFormat,
} from '../src/index.js';
import { refusalOf } from './support.js';

/**
 * RFC 5891 section 4.2.3.1 keeps `--` out of a U-label's third and fourth characters, and
 * U+20BB7 is one character in two UTF-16 units.
 */
const HAN = '\u{20BB7}';

/** A name refused, with its reason and the index in UTF-16 units. */
const REFUSED: readonly (readonly [string, HostSyntaxReason, number])[] = [
  [`${HAN}a--b.example`, 'RESERVED_HYPHENS', 3],
  ['xn--a--b-zy06c.example', 'RESERVED_HYPHENS', 0],
  [`${HAN}---`, 'RESERVED_HYPHENS', 3],
  [`${HAN}--`, 'LABEL_HYPHEN', 3],
  [`a${HAN}--b.example`, 'RESERVED_HYPHENS', 3],
  [`${HAN}${HAN}--a.example`, 'RESERVED_HYPHENS', 4],
  [`x.${HAN}a--b`, 'RESERVED_HYPHENS', 5],
  ['例a--b.example', 'RESERVED_HYPHENS', 2],
  ['例--', 'LABEL_HYPHEN', 2],
  ['ab--c.example', 'RESERVED_HYPHENS', 2],
];

/** A name read, with its A-label form. */
const READ: readonly (readonly [string, string])[] = [
  [`${HAN}--a.example`, 'xn----a-1m15b.example'],
  ['xn----a-1m15b.example', 'xn----a-1m15b.example'],
  ['例--a.example', 'xn----a-uc0e.example'],
  ['a--b.example', 'a--b.example'],
];

const MAILBOX = mailboxFormat({ allowInternationalized: true });

describe("a label's hyphens for its third and fourth characters", () => {
  it.each(REFUSED)('are refused of a name and of a host, %j: %s at %i', (text, reason, index) => {
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, text)).toMatchObject({ reason, index });
    expect(refusalOf(hostNameFormat(), text)).toMatchObject({ reason, index });
    expect(refusalOf(STANDARD_HOST_FORMAT, text)).toMatchObject({ reason, index });
    expect(() => STANDARD_HOST_NAME_FORMAT.read(text)).toThrow(
      expect.objectContaining({ reason, index }) as Error,
    );
    expect(() => STANDARD_HOST_FORMAT.read(text)).toThrow(
      expect.objectContaining({ reason, index }) as Error,
    );
    expect(STANDARD_HOST_NAME_FORMAT.tryRead(text)).toBeUndefined();
    expect(STANDARD_HOST_FORMAT.tryRead(text)).toBeUndefined();
    expect(STANDARD_HOST_NAME_FORMAT.isValid(text)).toBe(false);
    expect(STANDARD_HOST_FORMAT.isValid(text)).toBe(false);
  });

  it.each(REFUSED)('are refused beside a port and in a mailbox, %j', (text, reason, index) => {
    const cause = { reason, index };
    expect(refusalOf(STANDARD_HOST_PORT_FORMAT, `${text}:80`)).toMatchObject({
      reason: 'HOST',
      index,
      cause,
    });
    expect(STANDARD_HOST_PORT_FORMAT.tryRead(`${text}:80`)).toBeUndefined();
    expect(STANDARD_HOST_PORT_FORMAT.isValid(`${text}:80`)).toBe(false);
    expect(refusalOf(MAILBOX, `a@${text}`)).toMatchObject({
      reason: 'DOMAIN',
      index: index + 2,
      cause,
    });
    expect(MAILBOX.isValid(`a@${text}`)).toBe(false);
  });

  it.each(READ)('are no others, so %j is read by every format', (text, ascii) => {
    const name = STANDARD_HOST_NAME_FORMAT.read(text);
    expect(hostNameAscii(name)).toBe(ascii);
    expect(STANDARD_HOST_NAME_FORMAT.read(ascii)).toBe(name);
    expect(STANDARD_HOST_FORMAT.read(text)).toBe(name);
    expect(hostKind(STANDARD_HOST_FORMAT.read(text))).toBe('HOST_NAME');
    expect(hostPortHost(STANDARD_HOST_PORT_FORMAT.read(`${text}:80`))).toBe(name);
    expect(MAILBOX.read(`a@${text}`)).toBe(`a@${text}`);
  });
});
