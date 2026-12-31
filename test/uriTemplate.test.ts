import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  IriSyntaxError,
  STANDARD_URI_TEMPLATE_FORMAT,
  type UriTemplate,
  UriTemplateConstraintError,
  UriTemplateExpansionError,
  UriTemplateSyntaxError,
  type UriTemplateSyntaxReason,
  type UriTemplateValue,
  expandUriTemplate,
  uriTemplateFormat,
  uriTemplateOptionViolations,
} from '../src/index.js';
import { refusalOf, thrownOf, uriFormat } from './support.js';

/** RFC 6570 section 3.2's variables. */
const VARIABLES = new Map<string, UriTemplateValue>([
  ['count', ['one', 'two', 'three']],
  ['dom', ['example', 'com']],
  ['dub', 'me/too'],
  ['hello', 'Hello World!'],
  ['half', '50%'],
  ['var', 'value'],
  ['who', 'fred'],
  ['base', 'http://example.com/home/'],
  ['path', '/foo/bar'],
  ['list', ['red', 'green', 'blue']],
  [
    'keys',
    new Map([
      ['semi', ';'],
      ['dot', '.'],
      ['comma', ','],
    ]),
  ],
  ['v', '6'],
  ['x', '1024'],
  ['y', '768'],
  ['empty', ''],
  ['empty_keys', new Map()],
  [
    'e',
    new Map([
      ['a', '1'],
      ['b', ''],
    ]),
  ],
]);

function expand(text: string, variables = VARIABLES): string {
  return expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read(text), variables);
}

function refused(text: string): { reason: UriTemplateSyntaxReason; index: number } {
  try {
    STANDARD_URI_TEMPLATE_FORMAT.read(text);
  } catch (error) {
    if (!(error instanceof UriTemplateSyntaxError)) throw error;
    expect(refusalOf(STANDARD_URI_TEMPLATE_FORMAT, text)).toEqual({
      reason: error.reason,
      index: error.index,
    });
    return { reason: error.reason, index: error.index };
  }
  throw new Error(`accepted: ${text}`);
}

describe('a URI Template (RFC 6570) read', () => {
  it('is its text, its level and its variables in order of first use', () => {
    const template = STANDARD_URI_TEMPLATE_FORMAT.read('/a/{b}{?c,b}{&d*}');
    expect(template).toEqual({ text: '/a/{b}{?c,b}{&d*}', level: 4, variables: ['b', 'c', 'd'] });
    expect(Object.isFrozen(template)).toBe(true);
    expect(Object.isFrozen(template.variables)).toBe(true);
  });

  it('is of the lowest level of section 1.2 that holds it', () => {
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('').level).toBe(1);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('/static').level).toBe(1);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{var}').level).toBe(1);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{+var}').level).toBe(2);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{#var}').level).toBe(2);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{x,y}').level).toBe(3);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{.var}').level).toBe(3);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{?var}').level).toBe(3);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{var:3}').level).toBe(4);
    expect(STANDARD_URI_TEMPLATE_FORMAT.read('{list*}').level).toBe(4);
  });

  it('reads a literal beyond ASCII that is ucschar or iprivate, and a varname with dots and percent-encoding', () => {
    expect(STANDARD_URI_TEMPLATE_FORMAT.isValid('/café/{a.b}/{%41}//\u{1F600}')).toBe(true);
  });

  it.each<[string, UriTemplateSyntaxReason, number]>([
    ['a b', 'LITERAL', 1],
    ['a}', 'LITERAL', 1],
    ["'", 'LITERAL', 0],
    ['a|b', 'LITERAL', 1],
    ['￾', 'NOT_UCSCHAR', 0],
    ['x\uD800', 'NOT_UCSCHAR', 1],
    ['%2', 'PERCENT_ENCODING', 0],
    ['{%2x}', 'PERCENT_ENCODING', 1],
    ['/{var', 'UNCLOSED_EXPRESSION', 1],
    ['{!hello}', 'RESERVED_OPERATOR', 1],
    ['{,a}', 'RESERVED_OPERATOR', 1],
    ['{}', 'VARIABLE_NAME', 1],
    ['{a,}', 'VARIABLE_NAME', 3],
    ['{with space}', 'VARIABLE_NAME', 5],
    ['{..a}', 'VARIABLE_NAME', 2],
    ['{x.}', 'VARIABLE_NAME', 2],
    ['{a.b.}', 'VARIABLE_NAME', 4],
    ['{a.:3}', 'VARIABLE_NAME', 2],
    ['{x..y}', 'VARIABLE_NAME', 3],
    ['{a{b}', 'VARIABLE_NAME', 2],
    ['{var:0}', 'MODIFIER', 5],
    ['{var:01}', 'MODIFIER', 5],
    ['{var:}', 'MODIFIER', 5],
    ['{var:10000}', 'MODIFIER', 9],
    ['{hello:2*}', 'MODIFIER', 8],
    ['{a**}', 'MODIFIER', 3],
  ])('refuses %j as %s at index %i', (text, reason, index) => {
    expect(refused(text)).toEqual({ reason, index });
  });

  it('reads a max-length of 9999', () => {
    expect(STANDARD_URI_TEMPLATE_FORMAT.isValid('{var:9999}')).toBe(true);
  });

  it('answers undefined and false, and throws nothing, for a text refused or a non-string', () => {
    expect(STANDARD_URI_TEMPLATE_FORMAT.tryRead('{')).toBeUndefined();
    expect(STANDARD_URI_TEMPLATE_FORMAT.isValid('{')).toBe(false);
    expect(STANDARD_URI_TEMPLATE_FORMAT.tryRead(1 as unknown as string)).toBeUndefined();
    expect(STANDARD_URI_TEMPLATE_FORMAT.isValid(1 as unknown as string)).toBe(false);
    expect(refusalOf(STANDARD_URI_TEMPLATE_FORMAT, '{a}')).toBeUndefined();
  });
});

describe('a URI Template expanded (RFC 6570 section 3.2)', () => {
  it.each([
    // Level 1 to 3 (section 1.2).
    ['{var}', 'value'],
    ['{hello}', 'Hello%20World%21'],
    ['{half}', '50%25'],
    ['O{empty}X', 'OX'],
    ['O{undef}X', 'OX'],
    ['{+path}/here', '/foo/bar/here'],
    ['{+half}', '50%25'],
    ['{base}index', 'http%3A%2F%2Fexample.com%2Fhome%2Findex'],
    ['{+base}index', 'http://example.com/home/index'],
    ['X{#var}', 'X#value'],
    ['map?{x,y}', 'map?1024,768'],
    ['{x,hello,y}', '1024,Hello%20World%21,768'],
    ['{+x,hello,y}', '1024,Hello%20World!,768'],
    ['{#path,x}/here', '#/foo/bar,1024/here'],
    ['X{.var}', 'X.value'],
    ['X{.x,y}', 'X.1024.768'],
    ['{/var,x}/here', '/value/1024/here'],
    ['{;x,y}', ';x=1024;y=768'],
    ['{;x,y,empty}', ';x=1024;y=768;empty'],
    ['{?x,y}', '?x=1024&y=768'],
    ['{?x,y,empty}', '?x=1024&y=768&empty='],
    ['?fixed=yes{&x}', '?fixed=yes&x=1024'],
    ['{&x,y,empty}', '&x=1024&y=768&empty='],
    // Level 4 (section 1.2).
    ['{var:3}', 'val'],
    ['{var:30}', 'value'],
    ['{list}', 'red,green,blue'],
    ['{list*}', 'red,green,blue'],
    ['{keys}', 'semi,%3B,dot,.,comma,%2C'],
    ['{keys*}', 'semi=%3B,dot=.,comma=%2C'],
    ['{+path:6}/here', '/foo/b/here'],
    ['{+keys*}', 'semi=;,dot=.,comma=,'],
    ['{#keys*}', '#semi=;,dot=.,comma=,'],
    ['X{.list*}', 'X.red.green.blue'],
    ['{/list*,path:4}', '/red/green/blue/%2Ffoo'],
    ['{;list}', ';list=red,green,blue'],
    ['{;list*}', ';list=red;list=green;list=blue'],
    ['{;keys*}', ';semi=%3B;dot=.;comma=%2C'],
    ['{?keys}', '?keys=semi,%3B,dot,.,comma,%2C'],
    ['{?keys*}', '?semi=%3B&dot=.&comma=%2C'],
    ['{&list*}', '&list=red&list=green&list=blue'],
    ['{?empty_keys}', ''],
    // Section 3.2.1: an exploded pair whose value is empty is its name alone but under ? and &.
    ['{e*}', 'a=1,b'],
    ['{+e*}', 'a=1,b'],
    ['{#e*}', '#a=1,b'],
    ['{.e*}', '.a=1.b'],
    ['{/e*}', '/a=1/b'],
    ['{;e*}', ';a=1;b'],
    ['{?e*}', '?a=1&b='],
    ['{&e*}', '&a=1&b='],
  ])('expands %j to %j', (text, expected) => {
    expect(expand(text)).toBe(expected);
  });

  it('percent-encodes a literal beyond ASCII and a value as UTF-8, and counts a prefix in code points', () => {
    const variables = { s: '\u{1F600}xé' };
    expect(expand('/café/{s}', new Map(Object.entries(variables)))).toBe(
      '/caf%C3%A9/%F0%9F%98%80x%C3%A9',
    );
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{s:1}'), variables)).toBe(
      '%F0%9F%98%80',
    );
  });

  it('passes a pct-encoded triplet only under + and #', () => {
    const variables = { p: '%20a%2' };
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{p}'), variables)).toBe(
      '%2520a%252',
    );
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{+p}'), variables)).toBe(
      '%20a%252',
    );
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{#p}'), variables)).toBe(
      '#%20a%252',
    );
  });

  it('reads variables from a Map, an object or a function, and an associative array in its Map order', () => {
    const template = STANDARD_URI_TEMPLATE_FORMAT.read('{?k*}');
    const k = new Map([
      ['z', '1'],
      ['a', undefined],
      ['m', '2'],
    ]);
    expect(expandUriTemplate(template, { k })).toBe('?z=1&m=2');
    expect(expandUriTemplate(template, (name) => (name === 'k' ? k : undefined))).toBe('?z=1&m=2');
    expect(expandUriTemplate(template, { k: new Map([['a', undefined]]) })).toBe('');
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{toString}'), {})).toBe('');
  });

  it('reads a Map of another realm, as of this one, and never as holding nothing', () => {
    const template = STANDARD_URI_TEMPLATE_FORMAT.read('/{a}{?k*}');
    const foreign: unknown = runInNewContext("new Map([['a', 'x'], ['k', new Map([['z', '1']])]])");
    expect(foreign instanceof Map).toBe(false);
    expect(expandUriTemplate(template, foreign as Map<string, UriTemplateValue>)).toBe('/x?z=1');
    for (const value of [{ size: 1 }, new Set(['z']), Object.create(Map.prototype) as object]) {
      expect(() =>
        expandUriTemplate(template, { a: 'x', k: value as unknown as UriTemplateValue }),
      ).toThrow(TypeError);
    }
  });

  it('reads many variables in a time that does not grow with their square', () => {
    const names = Array.from({ length: 7000 }, (_, i) => `{v${i.toString(36)}}`);
    const parser = uriTemplateFormat({ maxLength: 65_536 });
    const at = performance.now();
    for (let i = 0; i < 20; i++) {
      expect(parser.read(names.join('')).variables).toHaveLength(7000);
    }
    expect(performance.now() - at).toBeLessThan(2000);
    expect(parser.read('{b}{a}{b}').variables).toEqual(['b', 'a']);
  });

  it('refuses a prefix of a list or an associative array, naming the variable where it stands', () => {
    for (const text of ['{list:1}', '{+keys:1}']) {
      try {
        expand(text);
        throw new Error('expanded');
      } catch (error) {
        expect(error).toBeInstanceOf(UriTemplateExpansionError);
        expect(error).toMatchObject({
          reason: 'PREFIX_OF_COMPOSITE',
          index: text.indexOf('{') + (text.startsWith('{+') ? 2 : 1),
        });
      }
    }
  });

  it('refuses a surrogate standing alone only where the expansion holds it', () => {
    const lone = { v: 'a\uD800' };
    expect(expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{v:1}'), lone)).toBe('a');
    expect(() => expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{v:2}'), lone)).toThrow(
      UriTemplateExpansionError,
    );
  });

  it('refuses a value holding a surrogate standing alone', () => {
    expect(() =>
      expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('{a}{b}'), { b: ['x', 'y\uDC00'] }),
    ).toThrow(
      expect.objectContaining({
        name: 'UriTemplateExpansionError',
        reason: 'NOT_UNICODE',
        index: 4,
      }),
    );
  });

  it('refuses a value that is not a string, a list of strings or a Map of strings', () => {
    const template = STANDARD_URI_TEMPLATE_FORMAT.read('{a}');
    expect(() => expandUriTemplate(template, { a: 1 as unknown as string })).toThrow(TypeError);
    expect(() =>
      expandUriTemplate(template, { a: [undefined] as unknown as readonly string[] }),
    ).toThrow(TypeError);
  });

  it('judges the expansion by a reference parser given one', () => {
    const template = STANDARD_URI_TEMPLATE_FORMAT.read('http://example.com/{+p}');
    expect(expandUriTemplate(template, { p: 'a/b' }, uriFormat())).toBe('http://example.com/a/b');
    expect(() =>
      expandUriTemplate(STANDARD_URI_TEMPLATE_FORMAT.read('http://[{+p}'), { p: 'x' }, uriFormat()),
    ).toThrow(IriSyntaxError);
  });

  it('expands a template it did not read, reading its text', () => {
    const made: UriTemplate = { text: '{var}', level: 1, variables: ['var'] };
    expect(expandUriTemplate(made, VARIABLES)).toBe('value');
    const broken: UriTemplate = { text: '{', level: 1, variables: [] };
    expect(() => expandUriTemplate(broken, VARIABLES)).toThrow(UriTemplateSyntaxError);
    // A parser may have read it under any limit, so the greatest is what it is held to.
    const longest: UriTemplate = { text: 'a'.repeat(65_536), level: 1, variables: [] };
    expect(expandUriTemplate(longest, VARIABLES)).toHaveLength(65_536);
    expect(() => expandUriTemplate({ ...longest, text: `${longest.text}a` }, VARIABLES)).toThrow(
      UriTemplateConstraintError,
    );
    // The greatest counts code points, of which a surrogate pair is one.
    const widest: UriTemplate = { text: '\u{1F600}'.repeat(65_536), level: 1, variables: [] };
    expect(expandUriTemplate(widest, VARIABLES)).toHaveLength(65_536 * 12);
    expect(() => expandUriTemplate({ ...widest, text: `${widest.text}\ud800` }, VARIABLES)).toThrow(
      UriTemplateConstraintError,
    );
  });
});

describe('a URI Template parser', () => {
  it('refuses a template above its maxLevel', () => {
    const parser = uriTemplateFormat({ maxLevel: 2 });
    expect(parser.read('{+a}').level).toBe(2);
    expect(refusalOf(parser, '{a,b}')).toStrictEqual({ constraint: 'MAX_LEVEL', bound: 2 });
    expect(() => parser.read('{a*}')).toThrow(UriTemplateConstraintError);
    expect(parser.isValid('{a:1}')).toBe(false);
    expect(parser.tryRead('{a:1}')).toBeUndefined();
    expect(parser.isWritable(STANDARD_URI_TEMPLATE_FORMAT.read('{a*}'))).toBe(false);
    expect(thrownOf(() => parser.write(STANDARD_URI_TEMPLATE_FORMAT.read('{a*}')))).toMatchObject({
      constraint: 'MAX_LEVEL',
      bound: 2,
    });
    expect(refusalOf(parser, '{')).toEqual({ reason: 'UNCLOSED_EXPRESSION', index: 0 });
    expect(parser.options).toEqual({ minLength: 0, maxLength: 8192, maxLevel: 2 });
    expect(uriTemplateFormat().options).toEqual({ minLength: 0, maxLength: 8192, maxLevel: 4 });
  });

  it('makes no parser of a maxLevel outside 1 to 4', () => {
    expect(uriTemplateOptionViolations({ maxLevel: 0 })).toEqual([
      expect.objectContaining({ rule: 'OUT_OF_RANGE', option: 'maxLevel' }),
    ]);
    expect(uriTemplateOptionViolations({ maxLevel: 2.5 })).toHaveLength(1);
    expect(uriTemplateOptionViolations({ maxLevel: 4 })).toEqual([]);
    expect(() => uriTemplateFormat({ maxLevel: 5 })).toThrow(RangeError);
    expect(() => uriTemplateFormat({ maxLevel: '2' as unknown as number })).toThrow(TypeError);
  });
});
