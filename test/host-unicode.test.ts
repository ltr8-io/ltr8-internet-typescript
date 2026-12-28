import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DetectedUnicodeVersion } from '@ltr8/unicode-identifier';
import type * as Library from '../src/index.js';
import { refusalOf } from './support.js';

/**
 * A runtime of another Unicode version than this one. The identifier library is what answers the
 * runtime's version, and answers one older than its data as its least, not carried, so it is stood
 * in for, as `normalize` is, and the library is loaded afresh on each.
 */
beforeEach(() => {
  vi.resetModules();
});

function ofVersion(detected: DetectedUnicodeVersion): Promise<typeof Library> {
  vi.doMock(import('@ltr8/unicode-identifier'), async (original) => ({
    ...(await original()),
    hostUnicodeVersion: () => detected,
  }));
  return import('../src/index.js');
}

/** The character properties a regular expression reads are older than the identifier library's. */
const olderProperties = () => ofVersion({ version: '16.0', carried: false });

/** `normalize` alone is the older one, and leaves Unicode 15.0's new marks as they are. */
async function olderNormalize(): Promise<typeof Library> {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- called on its string below
  const host = String.prototype.normalize;
  vi.spyOn(String.prototype, 'normalize').mockImplementation(function (this: string, form) {
    return this.includes('\u{10EFD}') ? this : host.call(this, form);
  });
  return import('../src/index.js');
}

const OLDER_HOSTS = [
  ['properties', olderProperties],
  ['normalize', olderNormalize],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('@ltr8/unicode-identifier');
  vi.resetModules();
});

const OLDER = /^this host's Unicode data is older than Unicode 15\.0/u;
const NAMES = [
  'b\u00FCcher.example',
  'xn--bcher-kva.example',
  'a.\u4F8B',
  // Not in Normalization Form C, which an older `normalize` does not see.
  'b\u0301\u{10EFD}.example',
];

describe.each(OLDER_HOSTS)('a runtime older than Unicode 15.0 by its %s', (_, load) => {
  it.each(NAMES)('judges no label beyond ASCII, and throws from every read of %s', async (name) => {
    const library = await load();
    const reads: readonly (readonly [string, (text: string) => unknown])[] = [
      [name, library.STANDARD_HOST_NAME_FORMAT.read],
      [name, library.STANDARD_HOST_NAME_FORMAT.tryRead],
      [name, library.STANDARD_HOST_NAME_FORMAT.isValid],
      [name, library.STANDARD_HOST_NAME_FORMAT.readString],
      [name, library.STANDARD_HOST_FORMAT.read],
      [name, library.STANDARD_HOST_FORMAT.tryRead],
      [name, library.STANDARD_HOST_FORMAT.isValid],
      [name, library.STANDARD_HOST_FORMAT.readString],
      [`${name}:80`, library.STANDARD_HOST_PORT_FORMAT.read],
      [`${name}:80`, library.STANDARD_HOST_PORT_FORMAT.tryRead],
      [`${name}:80`, library.STANDARD_HOST_PORT_FORMAT.isValid],
      [`${name}:80`, library.STANDARD_HOST_PORT_FORMAT.readString],
      ...(['read', 'tryRead', 'isValid', 'readString', 'tryReadString'] as const).flatMap(
        (read) => [
          [name, library.hostNameFormat()[read]] as const,
          [`${name}:80`, library.hostPortFormat()[read]] as const,
          [`a@${name}`, library.mailboxFormat({ allowInternationalized: true })[read]] as const,
        ],
      ),
    ];
    for (const [text, read] of reads) {
      expect(() => read(text)).toThrow(OLDER);
    }
    expect(() => library.idnaUnicodeVersion()).toThrow(OLDER);
  });

  it('reads an ASCII name as any runtime does', async () => {
    const library = await load();
    expect(library.STANDARD_HOST_NAME_FORMAT.read('a.Example')).toBe('a.example');
    expect(library.STANDARD_HOST_PORT_FORMAT.read('a.example:80')).toBe('a.example:80');
    expect(refusalOf(library.STANDARD_HOST_NAME_FORMAT, 'a..b')).toMatchObject({
      reason: 'EMPTY_LABEL',
      index: 2,
    });
  });
});

describe('a runtime of Unicode 15.0', () => {
  it('judges a label beyond ASCII', async () => {
    // As an identifier library that carries 15.0 answers it, which 1.0.1 does not.
    const detected = { version: '15.0', carried: true } as unknown as DetectedUnicodeVersion;
    const library = await ofVersion(detected);
    expect(library.idnaUnicodeVersion()).toBe('15.0');
    expect(library.STANDARD_HOST_NAME_FORMAT.read('xn--bcher-kva.example')).toBe(
      'b\u00FCcher.example',
    );
    // NSM until Unicode 18.0, and so admitted in a right-to-left label.
    expect(library.idnaBidiViolation('\u05D0\u1B3A')).toBeUndefined();
  });

  it('is one before the version that gave three marks another Bidi_Class', async () => {
    const library = await ofVersion({ version: '18.0', carried: true });
    expect(library.idnaBidiViolation('\u05D0\u1B3A')?.rule).toBe('BIDI_RULE_2');
  });
});

describe('the version a refusal names', () => {
  it.each([
    ['17.0', 'of Unicode 17.0, so'],
    // The identifier library knows no newer one, and answers a newer runtime as this.
    ['18.0', 'of Unicode 18.0 or later, so'],
  ] as const)('is, where %s is the one found, %j', async (version, named) => {
    const library = await ofVersion({ version, carried: true });
    expect(library.idnaCharacterViolation('a\u0378')?.message).toContain(named);
  });
});
