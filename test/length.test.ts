import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hostNameRefusal,
  hostPortRefusal,
  hostRefusal,
  IriConstraintError,
  iriOptionViolations,
  iriParser,
  iriRefusal,
  IriSyntaxError,
  isValidHostName,
  isValidIri,
  isValidMailbox,
  isValidUri,
  isValidUriTemplate,
  MailboxConstraintError,
  mailboxParser,
  mailboxRefusal,
  MailboxSyntaxError,
  parseHostName,
  parseIri,
  parseUri,
  parseUriTemplate,
  tryParseIri,
  tryParseUri,
  tryParseUriTemplate,
  UriTemplateConstraintError,
  uriOptionViolations,
  uriParser,
  uriRefusal,
  uriTemplateOptionViolations,
  uriTemplateParser,
  uriTemplateRefusal,
  UriTemplateSyntaxError,
} from '../src/index.js';

/**
 * A text's length is judged before the text is, in code points: of a reference, a URI Template and
 * a mailbox with any `dot-atom` as its domain, by the plain reads at the default and by a parser at
 * the lengths it was made with. A host name's labels are judged by their size before anything else.
 */

interface Reads {
  readonly parse: (text: string) => unknown;
  readonly tryParse: (text: string) => unknown;
  readonly isValid: (text: string) => boolean;
  readonly refusal: (text: string) => object | undefined;
}

interface Lengths {
  readonly minLength?: number;
  readonly maxLength?: number;
}

interface Read {
  readonly name: string;
  /** The library's own reads, where it has any of the format with a limit. */
  readonly plain?: Reads;
  readonly parser: (options?: Lengths) => Reads & { readonly options: Lengths };
  readonly violations?: (options: Lengths) => readonly object[];
  readonly least: number;
  readonly usual: number;
  readonly most: number;
  readonly constraint: new (...args: never[]) => RangeError;
  readonly syntax: new (...args: never[]) => SyntaxError;
  /** The field of the error and of the data that holds the value an option refused. */
  readonly value?: string;
  /** A text the format refuses, of one character. */
  readonly malformed: string;
  /** What a text of the format begins and ends with. */
  readonly around: readonly [string, string];
}

const REFERENCE = {
  least: 0,
  usual: 8192,
  most: 65_536,
  constraint: IriConstraintError,
  syntax: IriSyntaxError,
  value: 'iri',
  malformed: '^',
  around: ['', ''],
} as const;

const FORMATS: readonly Read[] = [
  {
    ...REFERENCE,
    name: 'a URI reference',
    plain: { parse: parseUri, tryParse: tryParseUri, isValid: isValidUri, refusal: uriRefusal },
    parser: uriParser,
    violations: uriOptionViolations,
  },
  {
    ...REFERENCE,
    name: 'an IRI reference',
    plain: { parse: parseIri, tryParse: tryParseIri, isValid: isValidIri, refusal: iriRefusal },
    parser: iriParser,
    violations: iriOptionViolations,
  },
  {
    ...REFERENCE,
    name: 'a URI Template',
    plain: {
      parse: parseUriTemplate,
      tryParse: tryParseUriTemplate,
      isValid: isValidUriTemplate,
      refusal: uriTemplateRefusal,
    },
    parser: uriTemplateParser,
    violations: uriTemplateOptionViolations,
    constraint: UriTemplateConstraintError,
    syntax: UriTemplateSyntaxError,
    value: 'template',
  },
  {
    name: 'a mailbox of any dot-atom domain',
    parser: (options) => mailboxParser({ ...options, allowDotAtomDomain: true }),
    least: 1,
    usual: 1024,
    most: 8192,
    constraint: MailboxConstraintError,
    syntax: MailboxSyntaxError,
    malformed: ' ',
    around: ['a@', ''],
  },
];

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe.each(FORMATS)('the length of $name', (format) => {
  const { least, usual, most, malformed, around } = format;

  /** A text of the format of `length` characters, 3 at the least. */
  const ofLength = (length: number): string =>
    around[0] + 'a'.repeat(length - around[0].length - around[1].length) + around[1];

  /** Holds each read to refusing `text` for `constraint`, with no value and no index. */
  function expectRefused(reads: Reads, text: string, constraint: string): void {
    const answered = reads.refusal(text);
    expect(answered).toStrictEqual({ constraint });
    expect(Object.isFrozen(answered)).toBe(true);
    expect(reads.tryParse(text)).toBeUndefined();
    expect(reads.isValid(text)).toBe(false);
    const error = thrownBy(() => reads.parse(text));
    expect(error).toBeInstanceOf(format.constraint);
    expect(error).toBeInstanceOf(RangeError);
    expect(error).toMatchObject({ name: format.constraint.name, constraint });
    expect(error).not.toHaveProperty('index');
    if (format.value !== undefined) expect(error).not.toHaveProperty(format.value);
  }

  it('is at most the usual where no other is given', () => {
    for (const reads of [
      ...(format.plain === undefined ? [] : [format.plain]),
      format.parser(),
      format.parser({}),
    ]) {
      expect(reads.isValid(ofLength(usual))).toBe(true);
      expect(reads.tryParse(ofLength(usual))).toBeDefined();
      for (const text of [ofLength(usual + 1), malformed.repeat(usual + 1), ofLength(1 << 20)]) {
        expectRefused(reads, text, 'MAX_LENGTH');
      }
      expect(thrownBy(() => reads.parse(malformed.repeat(usual)))).toBeInstanceOf(format.syntax);
    }
    expect(format.parser().options.maxLength).toBe(usual);
    expect('minLength' in format.parser().options).toBe(false);
  });

  it('is raised to the greatest, and no further', () => {
    const parser = format.parser({ maxLength: most });
    expect(parser.isValid(ofLength(most))).toBe(true);
    expectRefused(parser, ofLength(most + 1), 'MAX_LENGTH');
  });

  it('is at least the least given, judged first', () => {
    const parser = format.parser({ minLength: 4, maxLength: 5 });
    expect(parser.options).toMatchObject({ minLength: 4, maxLength: 5 });
    for (const text of ['', ofLength(3), malformed]) {
      expectRefused(parser, text, 'MIN_LENGTH');
    }
    expect(parser.isValid(ofLength(4))).toBe(true);
    expect(parser.isValid(ofLength(5))).toBe(true);
    expectRefused(parser, ofLength(6), 'MAX_LENGTH');
    expect(parser.refusal(malformed.repeat(4))).toHaveProperty('reason');
  });

  it('is stated by the message, with no more of the text than any refusal quotes', () => {
    expect(thrownBy(() => format.parser().parse(ofLength(usual + 1)))).toMatchObject({
      message: `"${ofLength(40)}..." is longer than maxLength, ${String(usual)} code points`,
    });
    expect(thrownBy(() => format.parser({ minLength: 5 }).parse(ofLength(3)))).toMatchObject({
      message: `"${ofLength(3)}" is shorter than minLength, 5 code points`,
    });
  });

  it('is of code points, a surrogate pair or one standing alone counting one', () => {
    for (const [text, length] of [
      ['\u007f', 1],
      ['\u0080', 1],
      ['\u0800', 1],
      ['\u{10000}', 1],
      ['\ud800', 1],
      ['\udc00', 1],
      ['\udc00\ud800', 2],
      ['\u00e9\u{1F600}\ud800', 3],
    ] as const) {
      const said = JSON.stringify(text);
      const at = format.parser({ minLength: length, maxLength: length }).refusal(text);
      expect(at ?? { reason: 'none' }, said).toHaveProperty('reason');
      if (length > least) {
        expectRefused(format.parser({ maxLength: length - 1 }), text, 'MAX_LENGTH');
      }
      expectRefused(format.parser({ minLength: length + 1 }), text, 'MIN_LENGTH');
    }
  });

  it('admits a text longer in UTF-8 bytes or in UTF-16 units than in code points', () => {
    // 5 code points: 17 UTF-8 bytes, a lone surrogate taking 3, and 8 UTF-16 units.
    const wide = `${'\u{1F600}'.repeat(3)}\ud800\u00e9`;
    for (const options of [{ maxLength: 5 }, { minLength: 5, maxLength: 5 }]) {
      expect(format.parser(options).refusal(wide), JSON.stringify(options)).toHaveProperty(
        'reason',
      );
    }
    expectRefused(format.parser({ maxLength: 4 }), wide, 'MAX_LENGTH');
    expectRefused(format.parser({ minLength: 6 }), wide, 'MIN_LENGTH');
  });

  it('makes no parser where it is no integer of its range', () => {
    for (const [option, from] of [
      ['minLength', 0],
      ['maxLength', least],
    ] as const) {
      const message = `${option} must be an integer of ${String(from)} to ${String(most)}`;
      for (const value of [from - 1, most + 1, 0.5, NaN, Infinity, -Infinity]) {
        const violations = format.violations?.({ [option]: value });
        if (violations !== undefined) {
          expect(violations, String(value)).toEqual([{ rule: 'OUT_OF_RANGE', option, message }]);
          expect(Object.isFrozen(violations[0])).toBe(true);
        }
        const error = thrownBy(() => format.parser({ [option]: value }));
        expect(error, String(value)).toEqual(new RangeError(message));
        expect(error, String(value)).not.toBeInstanceOf(format.constraint);
      }
      for (const value of ['5', 5n, null, true, {}]) {
        const wrong = new TypeError(`${option} must be a number`);
        expect(thrownBy(() => format.parser({ [option]: value }))).toEqual(wrong);
      }
    }
    expect(Object.is(format.parser({ minLength: -0 }).options.minLength, 0)).toBe(true);
    expect(format.parser({ maxLength: least }).options.maxLength).toBe(least);
  });

  it('makes no parser where the least is above the greatest, given or by default', () => {
    for (const [options, greatest] of [
      [{ minLength: usual + 1 }, usual],
      [{ minLength: 8, maxLength: 7 }, 7],
    ] as const) {
      const message = `minLength, ${String(options.minLength)}, is above maxLength, ${String(greatest)}, and no text is of both`;
      const violations = format.violations?.(options);
      if (violations !== undefined) {
        expect(violations).toEqual([
          { rule: 'CONFLICT', option: 'minLength', other: 'maxLength', message },
        ]);
        expect(Object.isFrozen(violations[0])).toBe(true);
      }
      expect(thrownBy(() => format.parser(options))).toEqual(new RangeError(message));
    }
    expect(format.parser({ minLength: usual }).isValid(ofLength(usual))).toBe(true);
  });
});

describe('a length beside the other options', () => {
  it('is judged before them, and no value is judged by it', () => {
    const references = iriParser({ maxLength: 8, allowRelative: false, allowFragment: false });
    expect(references.refusal('a/b#cdefg')).toStrictEqual({ constraint: 'MAX_LENGTH' });
    expect(references.refusal('a/b#cdef')).toStrictEqual({
      constraint: 'ALLOW_RELATIVE',
      iri: 'a/b#cdef',
    });
    expect(references.violation(parseIri('https://example.com/a'))).toBeUndefined();

    const templates = uriTemplateParser({ maxLength: 4, maxLevel: 1 });
    expect(templates.refusal('{+ab}')).toStrictEqual({ constraint: 'MAX_LENGTH' });
    expect(templates.refusal('{+a}')).toMatchObject({ constraint: 'MAX_LEVEL' });
    expect(templates.violation(parseUriTemplate('/{abcdef}'))).toBeUndefined();
  });

  it('is told of before another option that makes no parser', () => {
    const said = (violations: readonly { rule: string; option: string }[]): string[] =>
      violations.map(({ rule, option }) => `${option} ${rule}`);
    expect(said(iriOptionViolations({ minLength: -1, maxLength: -1, schemes: [] }))).toEqual([
      'minLength OUT_OF_RANGE',
      'maxLength OUT_OF_RANGE',
      'schemes EMPTY',
    ]);
    expect(said(uriTemplateOptionViolations({ minLength: 2, maxLength: 1, maxLevel: 5 }))).toEqual([
      'minLength CONFLICT',
      'maxLevel OUT_OF_RANGE',
    ]);
  });

  it('may be 0 of a reference and of a template, of which the empty text is one', () => {
    expect(uriParser({ maxLength: 0 }).parse('')).toBe('');
    expect(uriTemplateParser({ maxLength: 0 }).isValid('')).toBe(true);
    expect(uriParser({ maxLength: 0 }).refusal('a')).toStrictEqual({ constraint: 'MAX_LENGTH' });
  });
});

describe('a text of more UTF-8 bytes than code points', () => {
  it('is read to the limit in code points, and refused past it', () => {
    const astral = '\u{1F600}';
    for (const [plain, refusal, text] of [
      [parseIri, iriRefusal, 'é'.repeat(8192)],
      [parseIri, iriRefusal, astral.repeat(8192)],
      [(t: string) => parseUriTemplate(t).text, uriTemplateRefusal, astral.repeat(8192)],
    ] as const) {
      expect(plain(text)).toBe(text);
      expect(refusal(`${text}a`)).toStrictEqual({ constraint: 'MAX_LENGTH' });
    }
    expect(iriParser({ maxLength: 65_536 }).parse(astral.repeat(65_536))).toHaveLength(131_072);
    const mailboxes = mailboxParser({ allowDotAtomDomain: true, allowInternationalized: true });
    expect(mailboxes.parse(`${'é'.repeat(1020)}@b.c`)).toHaveLength(1024);
    expect(mailboxes.refusal(`${'é'.repeat(1021)}@b.c`)).toStrictEqual({
      constraint: 'MAX_LENGTH',
    });
  });
});

describe('the length of a mailbox RFC 5321 bounds', () => {
  it('is no option, and its parser states none', () => {
    for (const option of ['minLength', 'maxLength'] as const) {
      for (const options of [{}, { allowInternationalized: true }, { allowDotAtomDomain: false }]) {
        expect(thrownBy(() => mailboxParser({ ...options, [option]: 9 }))).toEqual(
          new RangeError(
            `${option} is set without allowDotAtomDomain, and a mailbox is then bounded by RFC 5321`,
          ),
        );
      }
    }
    expect(mailboxParser().options).toStrictEqual({
      allowDotAtomDomain: false,
      allowInternationalized: false,
    });
  });

  it('is judged by its parts, a long text as any other', () => {
    expect(mailboxRefusal(`${'a'.repeat(5000)}@b`)).toStrictEqual({
      reason: 'LOCAL_PART_TOO_LONG',
    });
    expect(mailboxRefusal(`a@${'b'.repeat(5000)}`)).toMatchObject({ reason: 'DOMAIN', index: 2 });
    expect(isValidMailbox(`${'a'.repeat(64)}@b`)).toBe(true);
  });
});

describe("a host name's label longer than any may be", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const tooLong = (index: number): object => ({ reason: 'LABEL_TOO_LONG', index });

  it('is refused for that before anything else of it', () => {
    for (const label of [
      '_'.repeat(64),
      `-${'a'.repeat(63)}`,
      `xn--${'!'.repeat(60)}`,
      // Not in Normalization Form C, and beginning with a mark.
      `́${'é'.repeat(30)}`,
      `é${'A'.repeat(59)}`,
      '\u{20BB7}'.repeat(60),
    ]) {
      expect(hostNameRefusal(`a.${label}.b`), JSON.stringify(label)).toMatchObject(tooLong(2));
      expect(hostRefusal(`a.${label}`)).toMatchObject(tooLong(2));
      expect(hostPortRefusal(`a.${label}:80`)).toMatchObject({ reason: 'HOST', index: 2 });
    }
  });

  it('is judged by characters, and one no longer by its other rules', () => {
    expect(hostNameRefusal('_'.repeat(63))).toMatchObject({ reason: 'LABEL_CHARACTER', index: 0 });
    expect(hostNameRefusal(`${'\u{20BB7}'.repeat(58)}_`)).toMatchObject({
      reason: 'CHARACTER_NOT_PERMITTED',
    });
    expect(hostNameRefusal(`${'\u{20BB7}'.repeat(58)}\u{1F600}`)).toMatchObject({
      reason: 'CHARACTER_NOT_PERMITTED',
    });
    // 59 characters, and more than 63 octets as an A-label.
    expect(hostNameRefusal('\u{20BB7}é'.repeat(29))).toMatchObject(tooLong(0));
    expect(isValidHostName('a'.repeat(63))).toBe(true);
    expect(isValidHostName(`é${'a'.repeat(50)}`)).toBe(true);
  });

  it('is told of in words that state no length it was not encoded to find', () => {
    expect(hostNameRefusal('a'.repeat(64))).toMatchObject({
      detail: `has the label "${'a'.repeat(40)}...", which is 64 octets as an A-label, and a label is at most 63 octets`,
    });
    expect(hostNameRefusal('é'.repeat(60))).toMatchObject({
      detail: `has the label "${'é'.repeat(40)}...", which is too long as an A-label, and a label is at most 63 octets`,
    });
  });

  it('is never normalized, nor is a text longer than any name it could be another spelling of', () => {
    const spied = vi.spyOn(String.prototype, 'normalize');
    const marks = '̣́'.repeat(5000);
    for (const text of [`e${marks}`, `a.e${marks}.b`, `É${marks}`, `É.e${marks}`]) {
      expect(isValidHostName(text)).toBe(false);
      expect(() => parseHostName(text)).toThrow(SyntaxError);
      expect(hostNameRefusal(text)).toBeDefined();
    }
    const lengths = spied.mock.contexts.map((text) => String(text).length);
    expect(Math.max(0, ...lengths)).toBeLessThanOrEqual(2024);
    spied.mockRestore();
    // Another spelling of a name is still offered, one of many more characters than the name too.
    const label = '\u1ebf'.repeat(50);
    expect(hostNameRefusal(`É.${`${label}.`.repeat(3)}b`.normalize('NFD'))).toMatchObject({
      detail: expect.stringContaining(`-- write "é.${label.slice(0, 38)}..."`) as string,
    });
    expect(hostNameRefusal('BÜCHER.example')).toMatchObject({
      detail: expect.stringContaining('bücher.example') as string,
    });
  });
});

describe('README.md', () => {
  it('states the limits the library holds', () => {
    const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
    const row = (start: string): string[] | undefined =>
      readme
        .split('\n')
        .find((line) => line.startsWith(`| ${start}`))
        ?.split('|')
        .slice(2, 4)
        .map((cell) => cell.trim());
    const said = (figure: number): string => figure.toLocaleString('en-US');
    const limits = ({ usual, most }: { usual: number; most: number }): string[] => [
      said(usual),
      said(most),
    ];
    expect(row('A URI reference, an IRI reference, a URI Template')).toEqual(limits(REFERENCE));
    expect(row('A mailbox read with `allowDotAtomDomain`')).toEqual(
      limits({ usual: 1024, most: 8192 }),
    );
    expect(row('Punycode, read or written')).toEqual(['256', '256']);
    expect(iriParser().options.maxLength).toBe(REFERENCE.usual);
    expect(readme).toContain('is longer than maxLength, 8192 code points');
  });
});
