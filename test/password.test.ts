import { quote } from '@ltr8/unicode-units';
import { describe, expect, it } from 'vitest';
import {
  expandUriTemplate,
  IriConstraintError,
  iriParser,
  iriRefusal,
  IriSyntaxError,
  parseHost,
  parseHostPort,
  parseIri,
  parseMailbox,
  parseUri,
  parseUriTemplate,
  uriParser,
  uriRefusal,
} from '../src/index.js';
import { maskPasswords } from '../src/password.js';

/**
 * A refused URI or IRI reference's message quotes the text with the password of each userinfo
 * written `***`, by a lexical rule, and its detail names a character of the password by its index
 * alone. The indexes count in the text as given.
 */
const SECRET = 'Zq7Wv3Kx';

/** Every piece of the secret long enough to be recognised, so that no part of it leaks. */
const PIECES = ['Zq7', 'q7W', '7Wv', 'Wv3', 'v3K', '3Kx'];

function refusalOf(parse: () => unknown): Error {
  try {
    parse();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('not refused');
}

function holdsNoSecret(said: string): void {
  for (const piece of PIECES) expect(said).not.toContain(piece);
}

describe('a refused reference with a password', () => {
  const syntax: readonly (readonly [string, () => unknown, string, number, string])[] = [
    [
      'refused after the authority',
      () => parseUri(`https://user:${SECRET}@example.com/a^b`),
      'not a URI reference: character at index 35 in "https://user:***@example.com/a^b"',
      35,
      'has "^" at index 35, which a URI may not hold in the path',
    ],
    [
      'refused at an index inside the password',
      () => parseUri('https://user:Zq7^Wv3Kx@example.com/'),
      'not a URI reference: character at index 16 in "https://user:***@example.com/"',
      16,
      "has a character at index 16 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), which a URI may not hold in the userinfo",
    ],
    [
      'refused at a character beyond US-ASCII inside the password',
      () => parseUri('https://user:Zq7éWv3Kx@example.com/'),
      'not a URI reference: non ascii at index 16 in "https://user:***@example.com/"',
      16,
      "has a character at index 16 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), beyond the US-ASCII of a URI (RFC 3986 §2)",
    ],
    [
      'refused at a private-use character inside the password',
      () => parseIri('https://user:Zq7Wv3Kx@example.com/'),
      'not an IRI reference: private use at index 16 in "https://user:***@example.com/"',
      16,
      "has a character at index 16 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), a private-use character RFC 3987 admits only in the query",
    ],
    [
      'refused at a port that runs into the password',
      () => parseUri(`https://u:${SECRET}@h:1x@y/`),
      'not a URI reference: port at index 22 in "https://u:***@y/"',
      22,
      "has a character at index 22 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1) in the port, which is digits only",
    ],
    [
      'refused at an IP literal that runs into the password',
      () => parseUri(`https://u:${SECRET}@[v1.x@y]/`),
      'not a URI reference: ip future at index 20 in "https://u:***@y]/"',
      20,
      "has an IP literal at index 20 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), which is not an IPvFuture literal (RFC 3986 §3.2.2)",
    ],
    [
      'refused after an IP literal, inside the password',
      () => parseUri(`https://u:${SECRET}@[::1]x@y/`),
      'not a URI reference: after ip literal at index 24 in "https://u:***@y/"',
      24,
      "has a character at index 24 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), where only a port may follow an IP literal",
    ],
    [
      'refused before the authority',
      () => parseUri(`ht^tp://user:${SECRET}@example.com/`),
      'not a URI reference: colon in first segment at index 5 in "ht^tp://user:***@example.com/"',
      5,
      "has ':' at index 5 in its first segment, which a relative reference may not hold (RFC 3986 §4.2) and a scheme may not precede",
    ],
    [
      'refused before the authority for a character beyond US-ASCII',
      () => parseUri(`hé://user:${SECRET}@example.com/`),
      'not a URI reference: non ascii at index 1 in "hé://user:***@example.com/"',
      1,
      'has U+00E9 at index 1, beyond the US-ASCII of a URI (RFC 3986 §2)',
    ],
    [
      'that is no URI at all',
      () => parseUri(`see //user:${SECRET}@host for it`),
      'not a URI reference: character at index 3 in "see //user:***@host for it"',
      3,
      'has " " at index 3, which a URI may not hold in the path',
    ],
    [
      'whose query holds another',
      () => parseIri(`https://a:${SECRET}@h/?next=//b:${SECRET}@i/^`),
      'not an IRI reference: character at index 42 in "https://a:***@h/?next=//b:***@i/^"',
      42,
      'has "^" at index 42, which an IRI may not hold in the query',
    ],
    [
      'whose userinfo holds two @',
      () => parseUri('https://u:Zq7@Wv3Kx@h/'),
      'not a URI reference: character at index 19 in "https://u:***@h/"',
      19,
      'has "@" at index 19, which a URI may not hold in the host',
    ],
  ];

  it.each(syntax)(
    '%s quotes it masked and keeps the index',
    (_name, parse, message, index, detail) => {
      const error = refusalOf(parse);
      expect(error).toBeInstanceOf(IriSyntaxError);
      if (!(error instanceof IriSyntaxError)) return;
      expect(error.message).toBe(message);
      expect(error.index).toBe(index);
      expect(error.detail).toBe(detail);
      holdsNoSecret(error.message);
      holdsNoSecret(error.detail);
    },
  );

  it('answers the refusal as data with the same index and detail, the text masked', () => {
    const text = 'https://user:Zq7^Wv3Kx@example.com/';
    expect(text.indexOf('^')).toBe(16);
    expect(uriRefusal(text)).toStrictEqual({
      reason: 'CHARACTER',
      index: 16,
      text: 'https://user:***@example.com/',
      detail:
        "has a character at index 16 after the first ':' of the userinfo, which is not shown (RFC 3986 §3.2.1), which a URI may not hold in the userinfo",
    });
    expect(iriRefusal(text)).toMatchObject({ index: 16 });
  });

  const constraint: readonly (readonly [string, () => unknown, string])[] = [
    [
      'a relative one',
      () => uriParser({ allowRelative: false }).parse(`//u:${SECRET}@h/`),
      '"//u:***@h/" is a relative reference, and a scheme is required',
    ],
    [
      'a scheme outside the list',
      () => iriParser({ schemes: ['https'] }).parse(`http://u:${SECRET}@h/`),
      '"http://u:***@h/" has a scheme outside the list admitted',
    ],
    [
      'a fragment',
      () => uriParser({ allowFragment: false }).parse(`http://u:${SECRET}@h/#f`),
      '"http://u:***@h/#f" has a fragment, which is refused',
    ],
    [
      'a length, for which nothing is read',
      () => uriParser({ maxLength: 4 }).parse(`http://u:${SECRET}@h/^`),
      '"http://u:***@h/^" is longer than maxLength, 4 code points',
    ],
    [
      'the expansion of a URI Template',
      () =>
        expandUriTemplate(
          parseUriTemplate('http://u:{p}@h/'),
          { p: SECRET },
          uriParser({ schemes: ['https'] }),
        ),
      '"http://u:***@h/" has a scheme outside the list admitted',
    ],
  ];

  it.each(constraint)('an option refuses for %s quotes it masked', (_name, parse, message) => {
    const error = refusalOf(parse);
    expect(error).toBeInstanceOf(IriConstraintError);
    expect(error.message).toBe(message);
  });

  it.each(constraint)('an option refuses for %s and holds the text masked', (_name, parse) => {
    const error = refusalOf(parse);
    expect(error).toBeInstanceOf(IriConstraintError);
    if (!(error instanceof IriConstraintError)) return;
    if (error.iri !== undefined) holdsNoSecret(error.iri);
    for (const value of Object.values(error)) holdsNoSecret(String(value));
  });

  it('holds the reference masked, a reference still, in an option refusal as data', () => {
    const text = `http://u:${SECRET}@h/#f`;
    const refusal = uriParser({ allowFragment: false }).refusal(text);
    expect(refusal).toStrictEqual({ constraint: 'ALLOW_FRAGMENT', iri: 'http://u:***@h/#f' });
    expect(parseUri('http://u:***@h/#f')).toBe('http://u:***@h/#f');
    expect(parseIri('http://u:***@h/#f')).toBe('http://u:***@h/#f');
  });

  it('holds the text masked in a syntax error, its index counting in the text as given', () => {
    const text = `https://u:${SECRET}@exa^mple.com/`;
    const error = refusalOf(() => parseUri(text));
    expect(error).toBeInstanceOf(IriSyntaxError);
    if (!(error instanceof IriSyntaxError)) return;
    expect(error.text).toBe('https://u:***@exa^mple.com/');
    expect(error.index).toBe(text.indexOf('^'));
    for (const value of Object.values(error)) holdsNoSecret(String(value));
    expect(uriRefusal(text)).toMatchObject({ text: error.text });
    expect(iriRefusal(text)).toMatchObject({ text: error.text });
  });

  it('is masked where a caller makes the error', () => {
    const error = new IriConstraintError('ALLOW_FRAGMENT', `http://u:${SECRET}@h/#f`);
    expect(error.message).toBe('"http://u:***@h/#f" has a fragment, which is refused');
    expect(error.iri).toBe('http://u:***@h/#f');
    const syntax = new IriSyntaxError('URI', 'CHARACTER', 9, 'has it', `http://u:${SECRET}@h/`);
    expect(syntax.text).toBe('http://u:***@h/');
  });
});

describe('a refused reference with nothing the rule masks', () => {
  it('quotes a userinfo with no colon as it is', () => {
    const text = `https://${SECRET}@example.com/^`;
    expect(refusalOf(() => parseUri(text)).message).toBe(
      `not a URI reference: character at index 29 in ${quote(text)}`,
    );
  });

  it('quotes an @ in the path after the authority as it is', () => {
    const text = `https://example.com/a:${SECRET}@b/^`;
    expect(refusalOf(() => parseUri(text)).message).toBe(
      `not a URI reference: character at index 33 in ${quote(text)}`,
    );
  });
});

describe('the lexical rule', () => {
  it.each([
    ['https://user:secret@host/', 'https://user:***@host/'],
    ['https://user:@host/', 'https://user:***@host/'],
    ['https://user@host/', 'https://user@host/'],
    ['https://host/a:b@c', 'https://host/a:b@c'],
    ['//a:b@c?//d:e@f#//g:h@i', '//a:***@c?//d:***@f#//g:***@i'],
    ['///a:b@c', '///a:***@c'],
    ['//a:b@c:d@e', '//a:***@e'],
    ['//a@b:c@d', '//a@b:***@d'],
    ['//a:b?c@d', '//a:b?c@d'],
    ['//a:b@', '//a:***@'],
    ['no reference', 'no reference'],
  ])('masks %s as %s', (text, masked) => {
    expect(maskPasswords(text)).toBe(masked);
  });
});

describe('a refusal of another format with a userinfo-like text', () => {
  const text = `//u:${SECRET}@h`;
  it.each([
    ['a mailbox', () => parseMailbox(text)],
    ['a host', () => parseHost(text)],
    ['a host and port', () => parseHostPort(text)],
    ['a URI Template', () => parseUriTemplate(`${text}/{`)],
  ])('quotes %s as it is', (_name, parse) => {
    const message = refusalOf(parse).message;
    expect(message).toContain(SECRET);
    expect(message).not.toContain('***');
  });
});
