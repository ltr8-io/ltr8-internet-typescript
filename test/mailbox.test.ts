import { describe, expect, it } from 'vitest';
import {
  HostSyntaxError,
  type MailboxFormat,
  MailboxSyntaxError,
  type MailboxSyntaxReason,
  STANDARD_MAILBOX_FORMAT,
  mailboxDomain,
  mailboxFormat,
  mailboxLocalPart,
} from '../src/index.js';

type Refusal = readonly [string, MailboxSyntaxReason, number | undefined];

const SMTP = mailboxFormat();
const DOT_ATOM = mailboxFormat({ allowDotAtomDomain: true });
const INTERNATIONALIZED = mailboxFormat({ allowInternationalized: true });
const BOTH = mailboxFormat({ allowDotAtomDomain: true, allowInternationalized: true });

function refusal(text: string, parser: MailboxFormat = SMTP): MailboxSyntaxError {
  try {
    parser.read(text);
  } catch (error) {
    if (error instanceof MailboxSyntaxError) return error;
    throw error;
  }
  throw new Error(`accepted ${text}`);
}

function refuses(
  parser: MailboxFormat,
  text: string,
  reason: MailboxSyntaxReason,
  index?: number,
): void {
  const thrown = refusal(text, parser);
  expect([thrown.reason, thrown.index], text).toEqual([reason, index]);
  expect('index' in thrown, text).toBe(index !== undefined);
  expect(thrown).toBeInstanceOf(SyntaxError);
  expect(parser.isValid(text), text).toBe(false);
  expect(parser.tryRead(text), text).toBeUndefined();
}

describe("a mailbox (RFC 5321's Mailbox with a Dot-string local part)", () => {
  const refused: readonly Refusal[] = [
    ['', 'MISSING_AT', 0],
    ['ada', 'MISSING_AT', 3],
    ['ada.', 'MISSING_AT', 4],
    ['a.b.c', 'MISSING_AT', 5],
    ['a@b@c', 'SECOND_AT', 3],
    ['a@@b', 'SECOND_AT', 2],
    ['a@b@', 'SECOND_AT', 3],
    ['@', 'EMPTY_LOCAL_PART', 0],
    ['@example.com', 'EMPTY_LOCAL_PART', 0],
    ['@@', 'EMPTY_LOCAL_PART', 0],
    ['a@', 'EMPTY_DOMAIN', 2],
    ['a.b@', 'EMPTY_DOMAIN', 4],
    ['.', 'EMPTY_ATOM', 0],
    ['.a@b', 'EMPTY_ATOM', 0],
    ['a..b@c', 'EMPTY_ATOM', 2],
    ['a.@b', 'EMPTY_ATOM', 2],
    ['a@.b', 'DOMAIN', 2],
    ['a@b..c', 'DOMAIN', 4],
    ['a@b.', 'DOMAIN', 3],
    ['a@b.c.', 'DOMAIN', 5],
    ['a b@c', 'CHARACTER', 1],
    ['"a b"@example.com', 'CHARACTER', 0],
    ['a@[192.0.2.1]', 'DOMAIN', 2],
    ['a(note)@b', 'CHARACTER', 1],
    ['a@b\n', 'DOMAIN', 3],
    ['jörg@example.com', 'CHARACTER', 1],
    ['a😀@b', 'CHARACTER', 1],
    ['a@b\uDE00', 'CHARACTER', 3],
    ['a@bücher.example', 'CHARACTER', 3],
    // A fullwidth commercial at is no at-sign.
    ['a＠b', 'CHARACTER', 1],
    [`${'a'.repeat(65)}@b`, 'LOCAL_PART_TOO_LONG', undefined],
    ['a@-example.com', 'DOMAIN', 2],
    ['a@#.com', 'DOMAIN', 2],
    ['a@192.0.2.1', 'DOMAIN', 10],
    [`a@${'b'.repeat(64)}.com`, 'DOMAIN', 2],
    [`a@${`${'b'.repeat(63)}.`.repeat(3)}${'b'.repeat(62)}`, 'DOMAIN_TOO_LONG', undefined],
  ];

  it.each(refused)('%j is refused as %s at %s', (text, reason, index) => {
    refuses(SMTP, text, reason, index);
    const thrown = (() => {
      try {
        STANDARD_MAILBOX_FORMAT.read(text);
      } catch (error) {
        return error;
      }
      return undefined;
    })();
    expect(thrown).toBeInstanceOf(MailboxSyntaxError);
    expect(STANDARD_MAILBOX_FORMAT.isValid(text)).toBe(false);
    expect(STANDARD_MAILBOX_FORMAT.tryRead(text)).toBeUndefined();
  });

  it('judges the local part, then its length, an empty domain, a second @, and the domain', () => {
    refuses(SMTP, `${'a'.repeat(65)}@`, 'LOCAL_PART_TOO_LONG');
    refuses(SMTP, 'a@b@#', 'SECOND_AT', 3);
    refuses(SMTP, 'a@#é@', 'SECOND_AT', 4);
    refuses(SMTP, 'a@#é', 'CHARACTER', 3);
    refuses(SMTP, 'a@bé#', 'CHARACTER', 3);
    refuses(INTERNATIONALIZED, 'a@-bücher.example', 'DOMAIN', 2);
    refuses(DOT_ATOM, 'a@b@#', 'SECOND_AT', 3);
    refuses(DOT_ATOM, 'a@#é', 'CHARACTER', 3);
  });

  it('reports the first fault from the left', () => {
    refuses(SMTP, '.a@@b', 'EMPTY_ATOM', 0);
    refuses(SMTP, 'a b@@', 'CHARACTER', 1);
    refuses(SMTP, 'a@b@.c ', 'SECOND_AT', 3);
    refuses(SMTP, 'a.@', 'EMPTY_ATOM', 2);
    refuses(DOT_ATOM, 'a@b. ', 'CHARACTER', 4);
    refuses(SMTP, 'a@b. ', 'DOMAIN', 4);
  });

  it('reads a dot-atom domain from the left, as the local part is', () => {
    refuses(DOT_ATOM, 'a@.b', 'EMPTY_ATOM', 2);
    refuses(DOT_ATOM, 'a@b..c', 'EMPTY_ATOM', 4);
    refuses(DOT_ATOM, 'a@b.', 'EMPTY_ATOM', 4);
    refuses(DOT_ATOM, 'a@b.c.', 'EMPTY_ATOM', 6);
    refuses(DOT_ATOM, 'a@[192.0.2.1]', 'CHARACTER', 2);
    refuses(DOT_ATOM, 'a@b\n', 'CHARACTER', 3);
  });

  it.each([
    'ada@example.com',
    'x@y',
    "a!#$%&'*+/=?^_`{|}~-@example.com",
    'a.b.c@d.e.f',
    'UPPER@EXAMPLE.COM',
  ])('the three forms agree on %s', (text) => {
    expect(STANDARD_MAILBOX_FORMAT.read(text)).toBe(text);
    expect(STANDARD_MAILBOX_FORMAT.tryRead(text)).toBe(text);
    expect(STANDARD_MAILBOX_FORMAT.isValid(text)).toBe(true);
    expect(SMTP.read(text)).toBe(text);
    expect(STANDARD_MAILBOX_FORMAT.isValid(` ${text} `)).toBe(false);
  });

  it('is its text as written', () => {
    const mailbox = STANDARD_MAILBOX_FORMAT.read('Ada.Lovelace+notes@Example.COM');
    expect(mailbox).toBe('Ada.Lovelace+notes@Example.COM');
    expect(mailboxLocalPart(mailbox)).toBe('Ada.Lovelace+notes');
    expect(mailboxDomain(mailbox)).toBe('Example.COM');
    const international = INTERNATIONALIZED.read('用户@例え.テスト');
    expect(mailboxLocalPart(international)).toBe('用户');
    expect(mailboxDomain(international)).toBe('例え.テスト');
  });

  it('two are the same exactly when their texts are', () => {
    const mailbox = STANDARD_MAILBOX_FORMAT.read('ada@example.com');
    expect(STANDARD_MAILBOX_FORMAT.read('ada@example.com')).toBe(mailbox);
    expect(STANDARD_MAILBOX_FORMAT.read('Ada@example.com')).not.toBe(mailbox);
    expect(STANDARD_MAILBOX_FORMAT.read('ada@Example.com')).not.toBe(mailbox);
    expect(STANDARD_MAILBOX_FORMAT.read('ada@example.com.au')).not.toBe(mailbox);
  });

  it('refuses what is not a string, and answers undefined and false for it', () => {
    expect(() => STANDARD_MAILBOX_FORMAT.read(null as unknown as string)).toThrow(TypeError);
    expect(STANDARD_MAILBOX_FORMAT.tryRead(null as unknown as string)).toBeUndefined();
    expect(STANDARD_MAILBOX_FORMAT.isValid(undefined as unknown as string)).toBe(false);
    expect(() => BOTH.read(5 as unknown as string)).toThrow(TypeError);
    expect(BOTH.tryRead(5 as unknown as string)).toBeUndefined();
    expect(BOTH.isValid({} as unknown as string)).toBe(false);
  });

  it('a refusal names the fault and the index where there is one, and nothing of the text', () => {
    expect(refusal('a..b@c').message).toBe('not a mailbox: expected an atom at index 2');
    expect(refusal(`${'a'.repeat(65)}@b`).message).toBe(
      'not a mailbox: expected a local part of at most 64 octets',
    );
  });

  it("a refusal of the domain carries the host name's own", () => {
    const thrown = refusal('ab@-example.com');
    expect([thrown.reason, thrown.index]).toEqual(['DOMAIN', 3]);
    expect(thrown.cause).toBeInstanceOf(HostSyntaxError);
    expect([thrown.cause?.reason, thrown.cause?.index]).toEqual(['LABEL_HYPHEN', 0]);
    expect(refusal('a..b@c').cause).toBeUndefined();
    const long = refusal(`a@${`${'b'.repeat(63)}.`.repeat(3)}${'b'.repeat(62)}`);
    expect(long.cause?.reason).toBe('NAME_TOO_LONG');
  });

  it('a length counts the octets of UTF-8', () => {
    expect(INTERNATIONALIZED.isValid(`${'é'.repeat(32)}@example.com`)).toBe(true);
    refuses(INTERNATIONALIZED, `${'é'.repeat(33)}@example.com`, 'LOCAL_PART_TOO_LONG');
    // A supplementary character is four octets, and two UTF-16 units.
    expect(INTERNATIONALIZED.isValid(`${'😀'.repeat(16)}@example.com`)).toBe(true);
    refuses(INTERNATIONALIZED, `${'😀'.repeat(16)}a@example.com`, 'LOCAL_PART_TOO_LONG');
    expect(INTERNATIONALIZED.isValid(`${'用'.repeat(21)}a@example.com`)).toBe(true);
    refuses(INTERNATIONALIZED, `${'用'.repeat(21)}ab@example.com`, 'LOCAL_PART_TOO_LONG');
  });

  it('an index counts UTF-16 units', () => {
    // The supplementary character before the fault is two units and one code point.
    refuses(INTERNATIONALIZED, '😀 @example.com', 'CHARACTER', 2);
    refuses(INTERNATIONALIZED, '😀@-b', 'DOMAIN', 3);
    refuses(BOTH, '😀@b..c', 'EMPTY_ATOM', 5);
  });

  it('where it differs from each standard, under each option', () => {
    const longDomain = `${'b'.repeat(253)}.cd`;
    for (const text of [
      'a@-example.com',
      'a@example-.com',
      'a@_dmarc.example.com',
      'a@ex!ample.com',
      'a@#.com',
      'a@192.0.2.1',
      `a@${'b'.repeat(64)}.com`,
      `a@${longDomain}`,
      `${'a'.repeat(65)}@example.com`,
    ]) {
      expect(STANDARD_MAILBOX_FORMAT.isValid(text), text).toBe(false);
      expect(DOT_ATOM.isValid(text), text).toBe(true);
    }
    for (const text of [
      'a@localhost',
      'a@xn--bcher-kva.example',
      `${'a'.repeat(64)}@${`${'b'.repeat(63)}.`.repeat(3)}${'b'.repeat(61)}`,
    ]) {
      expect(STANDARD_MAILBOX_FORMAT.isValid(text), text).toBe(true);
      expect(DOT_ATOM.isValid(text), text).toBe(true);
    }
    for (const text of [
      'jörg@example.com',
      '用户@example.com',
      'a@bücher.example',
      '用户@例え.テスト',
    ]) {
      expect(STANDARD_MAILBOX_FORMAT.isValid(text), text).toBe(false);
      expect(DOT_ATOM.isValid(text), text).toBe(false);
      expect(INTERNATIONALIZED.isValid(text), text).toBe(true);
      expect(BOTH.isValid(text), text).toBe(true);
    }
    expect(INTERNATIONALIZED.isValid('é@-bücher.example')).toBe(false);
    expect(BOTH.isValid('é@-bücher.example')).toBe(true);
  });

  it.each([
    'a@[192.0.2.1]',
    'a@[IPv6:2001:db8::1]',
    '"a b"@example.com',
    '"a\\"b"@example.com',
    'a(note)@example.com',
    'a@example.com (note)',
    'a@example.com ',
    'a. b@example.com',
    '"a".b@example.com',
    'a@example .com',
    'a\uD800@example.com',
  ])('%j is a form no option reads', (text) => {
    for (const parser of [SMTP, DOT_ATOM, INTERNATIONALIZED, BOTH]) {
      expect(parser.isValid(text)).toBe(false);
    }
  });

  it('a parser is frozen and states its options as resolved', () => {
    expect(SMTP.options).toEqual({
      minLength: 0,
      maxLength: 1024,
      allowDotAtomDomain: false,
      allowInternationalized: false,
    });
    expect(BOTH.options).toEqual({
      minLength: 0,
      maxLength: 1024,
      allowDotAtomDomain: true,
      allowInternationalized: true,
    });
    expect(Object.isFrozen(BOTH)).toBe(true);
    expect(Object.isFrozen(BOTH.options)).toBe(true);
    expect(() => mailboxFormat({ allowDotAtomDomain: 1 as unknown as boolean })).toThrow(TypeError);
    expect(() => mailboxFormat({ allowInternationalized: 'yes' as unknown as boolean })).toThrow(
      TypeError,
    );
  });
});
