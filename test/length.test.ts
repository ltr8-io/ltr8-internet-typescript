import { readFileSync } from 'node:fs';
import { codePointLength } from '@ltr8/unicode-units';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  IriConstraintError,
  IriSyntaxError,
  MailboxConstraintError,
  MailboxSyntaxError,
  STANDARD_HOST_FORMAT,
  STANDARD_HOST_NAME_FORMAT,
  STANDARD_HOST_PORT_FORMAT,
  STANDARD_IRI_FORMAT,
  STANDARD_MAILBOX_FORMAT,
  STANDARD_URI_FORMAT,
  STANDARD_URI_TEMPLATE_FORMAT,
  UriTemplateConstraintError,
  UriTemplateSyntaxError,
  iriFormat,
  iriOptionViolations,
  mailboxFormat,
  uriTemplateFormat,
  uriTemplateOptionViolations,
} from '../src/index.js';
import { refusalOf, uriFormat } from './support.js';

/**
 * A text's length is judged before the text is, in code points: of a reference, a URI Template and
 * a mailbox with any `dot-atom` as its domain, by the plain reads at the default and by a parser at
 * the lengths it was made with. A host name's labels are judged by their size before anything else.
 */

interface Reads {
  readonly read: (text: string) => unknown;
  readonly tryRead: (text: string) => unknown;
  readonly isValid: (text: string) => boolean;
}

interface Lengths {
  readonly minLength?: number;
  readonly maxLength?: number;
}

interface Read {
  readonly name: string;
  /** The library's standard format, where it has one with a limit. */
  readonly plain?: Reads;
  readonly parser: (options?: Lengths) => Reads & { readonly options: Lengths };
  readonly violations?: (options: Lengths) => readonly object[];
  readonly least: number;
  readonly usual: number;
  readonly most: number;
  readonly constraint: new (...args: never[]) => RangeError;
  readonly syntax: new (...args: never[]) => SyntaxError;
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
  malformed: '^',
  around: ['', ''],
} as const;

const FORMATS: readonly Read[] = [
  {
    ...REFERENCE,
    name: 'a URI reference',
    plain: STANDARD_URI_FORMAT,
    parser: uriFormat,
    violations: iriOptionViolations,
  },
  {
    ...REFERENCE,
    name: 'an IRI reference',
    plain: STANDARD_IRI_FORMAT,
    parser: iriFormat,
    violations: iriOptionViolations,
  },
  {
    ...REFERENCE,
    name: 'a URI Template',
    plain: STANDARD_URI_TEMPLATE_FORMAT,
    parser: uriTemplateFormat,
    violations: uriTemplateOptionViolations,
    constraint: UriTemplateConstraintError,
    syntax: UriTemplateSyntaxError,
  },
  {
    name: 'a mailbox of any dot-atom domain',
    parser: (options) => mailboxFormat({ ...options, allowDotAtomDomain: true }),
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

  /**
   * Holds each read to refusing `text` for `constraint`, with no value and no index, the figure
   * the length was held to as its `bound`, and the text's length in code points as its `count`.
   */
  function expectRefused(reads: Reads, text: string, constraint: string, bound: number): void {
    const answered = refusalOf(reads, text);
    const count = codePointLength(text);
    expect(answered).toStrictEqual({ constraint, bound, count });
    expect(Object.isFrozen(answered)).toBe(true);
    expect(reads.tryRead(text)).toBeUndefined();
    expect(reads.isValid(text)).toBe(false);
    const error = thrownBy(() => reads.read(text));
    expect(error).toBeInstanceOf(format.constraint);
    expect(error).toBeInstanceOf(RangeError);
    expect(error).toMatchObject({ name: format.constraint.name, constraint, bound, count });
    expect(Object.keys(error as object).sort()).toEqual(['bound', 'constraint', 'count', 'name']);
  }

  it('is at most the usual where no other is given', () => {
    for (const reads of [
      ...(format.plain === undefined ? [] : [format.plain]),
      format.parser(),
      format.parser({}),
    ]) {
      expect(reads.isValid(ofLength(usual))).toBe(true);
      expect(reads.tryRead(ofLength(usual))).toBeDefined();
      for (const text of [ofLength(usual + 1), malformed.repeat(usual + 1), ofLength(1 << 20)]) {
        expectRefused(reads, text, 'MAX_LENGTH', usual);
      }
      expect(thrownBy(() => reads.read(malformed.repeat(usual)))).toBeInstanceOf(format.syntax);
    }
    expect(format.parser().options.maxLength).toBe(usual);
    expect(format.parser().options.minLength).toBe(0);
  });

  it('is raised to the greatest, and no further', () => {
    const parser = format.parser({ maxLength: most });
    expect(parser.isValid(ofLength(most))).toBe(true);
    expectRefused(parser, ofLength(most + 1), 'MAX_LENGTH', most);
  });

  it('is at least the least given, judged first', () => {
    const parser = format.parser({ minLength: 4, maxLength: 5 });
    expect(parser.options).toMatchObject({ minLength: 4, maxLength: 5 });
    for (const text of ['', ofLength(3), malformed]) {
      expectRefused(parser, text, 'MIN_LENGTH', 4);
    }
    expect(parser.isValid(ofLength(4))).toBe(true);
    expect(parser.isValid(ofLength(5))).toBe(true);
    expectRefused(parser, ofLength(6), 'MAX_LENGTH', 5);
    expect(refusalOf(parser, malformed.repeat(4))).toHaveProperty('reason');
  });

  it('is stated by the message, with nothing of the text', () => {
    expect(thrownBy(() => format.parser().read(ofLength(usual + 1)))).toMatchObject({
      message: `the text is longer than maxLength, ${String(usual)} code points: it is ${String(usual + 1)}`,
    });
    expect(thrownBy(() => format.parser({ minLength: 5 }).read(ofLength(3)))).toMatchObject({
      message: 'the text is shorter than minLength, 5 code points: it is 3',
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
      const at = refusalOf(format.parser({ minLength: length, maxLength: length }), text);
      expect(at ?? { reason: 'none' }, said).toHaveProperty('reason');
      if (length > least) {
        expectRefused(format.parser({ maxLength: length - 1 }), text, 'MAX_LENGTH', length - 1);
      }
      expectRefused(format.parser({ minLength: length + 1 }), text, 'MIN_LENGTH', length + 1);
    }
  });

  it('admits a text longer in UTF-8 bytes or in UTF-16 units than in code points', () => {
    // 5 code points: 17 UTF-8 bytes, a lone surrogate taking 3, and 8 UTF-16 units.
    const wide = `${'\u{1F600}'.repeat(3)}\ud800\u00e9`;
    for (const options of [{ maxLength: 5 }, { minLength: 5, maxLength: 5 }]) {
      expect(refusalOf(format.parser(options), wide), JSON.stringify(options)).toHaveProperty(
        'reason',
      );
    }
    expectRefused(format.parser({ maxLength: 4 }), wide, 'MAX_LENGTH', 4);
    expectRefused(format.parser({ minLength: 6 }), wide, 'MIN_LENGTH', 6);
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
  it('is judged before them, of a text read and of a value written', () => {
    const references = iriFormat({ maxLength: 8, allowRelative: false, allowFragment: false });
    expect(refusalOf(references, 'a/b#cdefg')).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 8,
      count: 9,
    });
    expect(refusalOf(references, 'a/b#cdef')).toStrictEqual({ constraint: 'ALLOW_RELATIVE' });
    expect(references.isWritable(STANDARD_IRI_FORMAT.read('https://example.com/a'))).toBe(false);
    expect(references.isWritable(STANDARD_IRI_FORMAT.read('https:a'))).toBe(true);
    expect(thrownBy(() => references.write(STANDARD_IRI_FORMAT.read('a/b#cdefg')))).toMatchObject({
      constraint: 'MAX_LENGTH',
      bound: 8,
      count: 9,
    });

    const templates = uriTemplateFormat({ maxLength: 4, maxLevel: 1 });
    expect(refusalOf(templates, '{+ab}')).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 4,
      count: 5,
    });
    expect(refusalOf(templates, '{+a}')).toStrictEqual({ constraint: 'MAX_LEVEL' });
    expect(templates.isWritable(STANDARD_URI_TEMPLATE_FORMAT.read('/{abcdef}'))).toBe(false);
    expect(templates.isWritable(STANDARD_URI_TEMPLATE_FORMAT.read('/{a}'))).toBe(true);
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
    expect(uriFormat({ maxLength: 0 }).read('')).toBe('');
    expect(uriTemplateFormat({ maxLength: 0 }).isValid('')).toBe(true);
    expect(refusalOf(uriFormat({ maxLength: 0 }), 'a')).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 0,
      count: 1,
    });
  });
});

describe('a text of more UTF-8 bytes than code points', () => {
  it('is read to the bound in code points, and refused past it', () => {
    const astral = '\u{1F600}';
    for (const [format, text] of [
      [STANDARD_IRI_FORMAT, 'é'.repeat(8192)],
      [STANDARD_IRI_FORMAT, astral.repeat(8192)],
      [STANDARD_URI_TEMPLATE_FORMAT, astral.repeat(8192)],
    ] as const) {
      expect(format.readString(text)).toBe(text);
      expect(refusalOf(format, `${text}a`)).toStrictEqual({
        constraint: 'MAX_LENGTH',
        bound: 8192,
        count: 8193,
      });
    }
    expect(iriFormat({ maxLength: 65_536 }).read(astral.repeat(65_536))).toHaveLength(131_072);
    const mailboxes = mailboxFormat({ allowDotAtomDomain: true, allowInternationalized: true });
    expect(mailboxes.read(`${'é'.repeat(1020)}@b.c`)).toHaveLength(1024);
    expect(refusalOf(mailboxes, `${'é'.repeat(1021)}@b.c`)).toStrictEqual({
      constraint: 'MAX_LENGTH',
      bound: 1024,
      count: 1025,
    });
  });
});

describe('the length of a mailbox RFC 5321 bounds', () => {
  it('is no option, and its format states the bounds the parts keep it within', () => {
    for (const option of ['minLength', 'maxLength'] as const) {
      for (const options of [{}, { allowInternationalized: true }, { allowDotAtomDomain: false }]) {
        expect(thrownBy(() => mailboxFormat({ ...options, [option]: 9 }))).toEqual(
          new RangeError(
            `${option} is set without allowDotAtomDomain, and a mailbox is then bounded by RFC 5321`,
          ),
        );
      }
    }
    expect(mailboxFormat().options).toStrictEqual({
      minLength: 0,
      maxLength: 1024,
      allowDotAtomDomain: false,
      allowInternationalized: false,
    });
  });

  it('is judged by its parts, a long text as any other', () => {
    expect(refusalOf(STANDARD_MAILBOX_FORMAT, `${'a'.repeat(5000)}@b`)).toStrictEqual({
      reason: 'LOCAL_PART_TOO_LONG',
    });
    expect(refusalOf(STANDARD_MAILBOX_FORMAT, `a@${'b'.repeat(5000)}`)).toMatchObject({
      reason: 'DOMAIN',
      index: 2,
    });
    expect(STANDARD_MAILBOX_FORMAT.isValid(`${'a'.repeat(64)}@b`)).toBe(true);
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
      expect(
        refusalOf(STANDARD_HOST_NAME_FORMAT, `a.${label}.b`),
        JSON.stringify(label),
      ).toMatchObject(tooLong(2));
      expect(refusalOf(STANDARD_HOST_FORMAT, `a.${label}`)).toMatchObject(tooLong(2));
      expect(refusalOf(STANDARD_HOST_PORT_FORMAT, `a.${label}:80`)).toMatchObject({
        reason: 'HOST',
        index: 2,
      });
    }
  });

  it('is judged by characters, and one no longer by its other rules', () => {
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, '_'.repeat(63))).toMatchObject({
      reason: 'LABEL_CHARACTER',
      index: 0,
    });
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, `${'\u{20BB7}'.repeat(58)}_`)).toMatchObject({
      reason: 'CHARACTER_NOT_PERMITTED',
    });
    expect(
      refusalOf(STANDARD_HOST_NAME_FORMAT, `${'\u{20BB7}'.repeat(58)}\u{1F600}`),
    ).toMatchObject({
      reason: 'CHARACTER_NOT_PERMITTED',
    });
    // 59 characters, and more than 63 octets as an A-label.
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, '\u{20BB7}é'.repeat(29))).toMatchObject(tooLong(0));
    expect(STANDARD_HOST_NAME_FORMAT.isValid('a'.repeat(63))).toBe(true);
    expect(STANDARD_HOST_NAME_FORMAT.isValid(`é${'a'.repeat(50)}`)).toBe(true);
  });

  it('is told of in words that state no length it was not encoded to find', () => {
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, 'a'.repeat(64))).toMatchObject({
      detail:
        'has a label at index 0 that is 64 octets as an A-label, and a label is at most 63 octets',
    });
    expect(refusalOf(STANDARD_HOST_NAME_FORMAT, 'é'.repeat(60))).toMatchObject({
      detail:
        'has a label at index 0 that is too long as an A-label, and a label is at most 63 octets',
    });
  });

  it('is never normalized at a length past what any name could be', () => {
    const spied = vi.spyOn(String.prototype, 'normalize');
    const marks = '̣́'.repeat(5000);
    for (const text of [`e${marks}`, `a.e${marks}.b`, `É${marks}`, `É.e${marks}`]) {
      expect(STANDARD_HOST_NAME_FORMAT.isValid(text)).toBe(false);
      expect(() => STANDARD_HOST_NAME_FORMAT.read(text)).toThrow(SyntaxError);
      expect(refusalOf(STANDARD_HOST_NAME_FORMAT, text)).toBeDefined();
    }
    const lengths = spied.mock.contexts.map((text) => String(text).length);
    expect(Math.max(0, ...lengths)).toBeLessThanOrEqual(2024);
    spied.mockRestore();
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
    expect(iriFormat().options.maxLength).toBe(REFERENCE.usual);
    expect(readme).toContain('the text is longer than maxLength, 8192 code points: it is 10023');
  });
});
