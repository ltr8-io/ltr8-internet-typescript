import { describe, expect, it } from 'vitest';

import {
  InternetTextError,
  PunycodeLimitError,
  PunycodeSyntaxError,
  decodePunycode,
  encodePunycode,
  isPunycodeParserError,
  parsePunycode,
  punycodeRefusal,
  writePunycode,
} from '../src/index.js';

/** What a call threw, or `undefined` where it answered. */
function thrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** The limit refusal of a write: `TOO_LONG`, the bound 256 as data, and no index. */
function expectWriteLimit(text: string): void {
  const thrown = thrownBy(() => writePunycode(text));
  expect(thrown).toBeInstanceOf(PunycodeLimitError);
  const error = thrown as PunycodeLimitError;
  expect(error.limit).toBe('TOO_LONG');
  expect(error.bound).toBe(256);
  expect('index' in error).toBe(false);
  expect(error.index).toBeUndefined();
  expect(error.message).toBe('Punycode past its limit: more than 256 code points');
  expect(isPunycodeParserError(error)).toBe(true);
  expect(encodePunycode(text)).toBeUndefined();
}

/** The refusal of a text holding a lone surrogate. */
function expectWriteCodePoint(text: string): void {
  const thrown = thrownBy(() => writePunycode(text));
  expect(thrown).toBeInstanceOf(InternetTextError);
  const error = thrown as InternetTextError;
  expect(error.reason).toBe('CODE_POINT');
  expect(error.message).toBe(
    'the value has no text of the form: it holds a lone surrogate, whose Punycode every read refuses',
  );
  expect('index' in error).toBe(false);
  expect(isPunycodeParserError(error)).toBe(false);
  expect(encodePunycode(text)).toBeUndefined();
}

describe('writePunycode', () => {
  it('writes what encodePunycode writes', () => {
    for (const [text, encoded] of [
      ['bücher', 'bcher-kva'],
      ['\u{1F600}', 'e28h'],
      ['', ''],
      ['abc', 'abc-'],
    ] as const) {
      expect(writePunycode(text)).toBe(encoded);
      expect(encodePunycode(text)).toBe(encoded);
      expect(parsePunycode(writePunycode(text))).toBe(text);
    }
  });

  it('refuses a text of more than 256 code points, in the BMP and beyond, before it is read', () => {
    for (const unit of ['a', 'é', '\u4e00', '\u{20BB7}', '\u{10FFFF}']) {
      expectWriteLimit(unit.repeat(257));
      expectWriteLimit(unit.repeat(500_000));
    }
  });

  it('refuses a text of 256 code points whose Punycode would pass 256', () => {
    for (const unit of ['a', 'é', '\u{20BB7}']) expectWriteLimit(unit.repeat(256));
  });

  it('writes Punycode of exactly 256 code points, and refuses one of 257', () => {
    const longest = `${'a'.repeat(252)}é`;
    expect(writePunycode(longest)).toHaveLength(256);
    expectWriteLimit(`a${longest}`);
    expect(writePunycode('a'.repeat(255))).toHaveLength(256);
    const pairs = '\u{20BB7}'.repeat(200);
    expect(decodePunycode(writePunycode(pairs))).toBe(pairs);
  });

  it('refuses a lone surrogate, wherever it stands', () => {
    for (const text of ['\uD800', 'a\uDFFF', 'a\uD800b', '\uDC00\uD800', 'é\uDBFF']) {
      expectWriteCodePoint(text);
    }
  });

  it("judges in the hub's order: the count, then a lone surrogate, then the Punycode's length", () => {
    // punycode.value.17: 257 code points, the last a surrogate, refused for the count.
    expectWriteLimit(`${'a'.repeat(256)}\uD800`);
    expectWriteLimit(`\uD800${'a'.repeat(256)}`);
    // punycode.value.18: 101 code points whose Punycode would be 284, refused for the surrogate.
    const steps = Array.from({ length: 100 }, (_, i) => String.fromCodePoint(0x4e00 + 37 * i));
    expectWriteCodePoint(`${steps.join('')}\uD800`);
    expectWriteCodePoint(`\uD800${steps.join('')}`);
    // punycode.length.value.2: 256 code points and no surrogate, refused for the Punycode's length.
    expectWriteLimit(steps.join(''));
    // 256 code points with a surrogate: the count passes, the surrogate is judged first.
    expectWriteCodePoint(`${'a'.repeat(255)}\uD800`);
  });

  it('refuses what is no string with a TypeError', () => {
    for (const value of [undefined, null, 1, ['a'], { toString: () => 'a' }]) {
      expect(() => writePunycode(value as never)).toThrow(TypeError);
    }
  });

  it("gives a read's limit the index 0 and a write's none", () => {
    const read = thrownBy(() => parsePunycode('a'.repeat(257))) as PunycodeLimitError;
    expect(read).toBeInstanceOf(PunycodeLimitError);
    expect(read.index).toBe(0);
    expect(read.bound).toBe(256);
    expect(read.message).toBe('Punycode past its limit: more than 256 code points at index 0');
    expect(punycodeRefusal('a'.repeat(257))).toEqual({ limit: 'TOO_LONG', bound: 256, index: 0 });
    expect(parsePunycode(`${'a'.repeat(255)}-`)).toBe('a'.repeat(255));
    expect(new PunycodeLimitError('TOO_LONG', 256, undefined)).not.toHaveProperty('index');
  });

  it('holds nothing of the text in its refusals', () => {
    const texts = [
      `${'secret'.repeat(50)}\uD800`,
      `secret\uD800`,
      'secret'.repeat(60),
      '\u{1F512}'.repeat(300),
    ];
    for (const text of texts) {
      const error = thrownBy(() => writePunycode(text)) as Error;
      expect(error).toBeInstanceOf(Error);
      expect(error.message).not.toMatch(/sec|cre|\u{1F512}/u);
      expect(error.cause).toBeUndefined();
      expect(Object.values(error).some((v) => typeof v === 'string' && v.includes('sec'))).toBe(
        false,
      );
    }
  });
});

/** A text of Punycode or of what it encodes, drawn from small alphabets and lengths about 256. */
function generated(seed: number, count: number): string[] {
  let state = seed;
  const next = () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
  const alphabet = [
    'a',
    'z',
    'A',
    '0',
    '9',
    '-',
    'é',
    'ü',
    '\u4e00',
    '\u{20BB7}',
    '\u{1F600}',
    '\u{10FFFF}',
    '\uD800',
    '\uDC00',
    '\u0080',
    '\u007f',
    '.',
    '\u00df',
  ];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const r = next();
    const length =
      r < 0.6
        ? Math.floor(next() * 12)
        : r < 0.9
          ? 240 + Math.floor(next() * 30)
          : Math.floor(next() * 300);
    let text = '';
    for (let j = 0; j < length; j++) text += alphabet[Math.floor(next() * alphabet.length)] ?? '';
    out.push(text);
  }
  return out;
}

describe('the quiet forms answer exactly where the raising ones refuse', () => {
  it('over 300,000 generated texts, written and read', () => {
    let written = 0;
    let refusedWritten = 0;
    let read = 0;
    let refusedRead = 0;
    for (const text of generated(0x9e3779b9, 300_000)) {
      const quiet = encodePunycode(text);
      const thrown = thrownBy(() => writePunycode(text));
      if (quiet === undefined) {
        refusedWritten++;
        expect(thrown instanceof PunycodeLimitError || thrown instanceof InternetTextError).toBe(
          true,
        );
      } else {
        written++;
        expect(thrown).toBeUndefined();
        expect(writePunycode(text)).toBe(quiet);
      }
      const decoded = decodePunycode(text);
      const readThrown = thrownBy(() => parsePunycode(text));
      if (decoded === undefined) {
        refusedRead++;
        expect(
          readThrown instanceof PunycodeSyntaxError || readThrown instanceof PunycodeLimitError,
        ).toBe(true);
      } else {
        read++;
        expect(readThrown).toBeUndefined();
        expect(parsePunycode(text)).toBe(decoded);
      }
    }
    // Each side is met, so the differential is of both answers.
    expect(Math.min(written, refusedWritten, read, refusedRead)).toBeGreaterThan(1000);
  });
});
