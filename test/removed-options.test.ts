import { describe, expect, it } from 'vitest';
import {
  hostFormat,
  hostNameFormat,
  hostPortFormat,
  hostPortOptionViolations,
  iriFormat,
  iriOptionViolations,
  mailboxFormat,
  uriTemplateFormat,
} from '../src/index.js';

/** A factory, or an option check, as these tests call it, given options its types do not name. */
type Taking = (options: object) => unknown;

/** Each of the four options of 1.0 that are gone, by what took it, with its replacement. */
const REMOVED: readonly (readonly [string, Taking, string, string])[] = [
  ['hostNameFormat', hostNameFormat, 'allowIdn', 'refuseIdn'],
  ['hostPortFormat', hostPortFormat, 'allowIdn', 'refuseIdn'],
  ['hostPortFormat', hostPortFormat, 'allowNoPort', 'refuseNoPort'],
  ['hostPortOptionViolations', hostPortOptionViolations, 'allowIdn', 'refuseIdn'],
  ['hostPortOptionViolations', hostPortOptionViolations, 'allowNoPort', 'refuseNoPort'],
  ['iriFormat', iriFormat, 'allowRelative', 'refuseRelative'],
  ['iriFormat', iriFormat, 'allowFragment', 'refuseFragment'],
  ['iriOptionViolations', iriOptionViolations, 'allowRelative', 'refuseRelative'],
  ['iriOptionViolations', iriOptionViolations, 'allowFragment', 'refuseFragment'],
];

describe('an option of 1.0 that is gone is refused, and never honoured', () => {
  for (const [name, take, old, replacement] of REMOVED) {
    for (const value of [true, false, 0, 'no', null]) {
      it(`${name} given ${old}: ${JSON.stringify(value)} throws a TypeError naming ${replacement}`, () => {
        let thrown: unknown;
        try {
          take({ [old]: value });
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(TypeError);
        expect((thrown as TypeError).message).toBe(
          `${old} is removed: ${replacement} takes its place`,
        );
      });
    }
    it(`${name} given ${old}: undefined takes it as absent`, () => {
      expect(() => take({ [old]: undefined })).not.toThrow();
    });
    it(`${name} refuses ${old} beside the new option, and the grammar too`, () => {
      expect(() => take({ [replacement]: true, [old]: false })).toThrow(TypeError);
      expect(() => take({ [replacement]: 'x', [old]: false })).toThrow(`${old} is removed`);
    });
    it(`${name} refuses ${old} inherited, as it reads every option`, () => {
      expect(() => take(Object.create({ [old]: false }) as object)).toThrow(TypeError);
    });
  }

  it('reads the old option once, and nothing of its value', () => {
    let reads = 0;
    const options = {
      get allowIdn(): unknown {
        reads++;
        return { toString: () => 'x'.repeat(10) };
      },
    };
    expect(() => hostNameFormat(options as object)).toThrow(
      'allowIdn is removed: refuseIdn takes its place',
    );
    expect(reads).toBe(1);
  });

  it('judges the old option before any other option is read', () => {
    for (const [take, old, other] of [
      [hostNameFormat, 'allowIdn', 'refuseIdn'],
      [hostPortFormat, 'allowNoPort', 'minPort'],
      [hostPortOptionViolations, 'allowIdn', 'maxPort'],
      [iriFormat, 'allowFragment', 'grammar'],
      [iriOptionViolations, 'allowRelative', 'schemes'],
    ] as const) {
      let reads = 0;
      const options = {
        [old]: false,
        get [other](): unknown {
          reads++;
          return undefined;
        },
      };
      expect(() => (take as Taking)(options)).toThrow(TypeError);
      expect(reads).toBe(0);
    }
  });

  it('leaves an old option to a format that never took it, as any key it does not take', () => {
    expect(() => (iriFormat as Taking)({ allowIdn: false, allowNoPort: false })).not.toThrow();
    expect(() =>
      (hostNameFormat as Taking)({ allowNoPort: false, allowRelative: false }),
    ).not.toThrow();
    expect(() =>
      (hostPortFormat as Taking)({ allowRelative: false, allowFragment: false }),
    ).not.toThrow();
    expect(() => (hostFormat as Taking)({ allowIdn: false })).not.toThrow();
    expect(() => (mailboxFormat as Taking)({ allowIdn: false })).not.toThrow();
    expect(() => (uriTemplateFormat as Taking)({ allowRelative: false })).not.toThrow();
  });

  it('leaves every other key a format does not take, as before', () => {
    expect(() => (hostNameFormat as Taking)({ allowidn: false, refuseIDN: true })).not.toThrow();
    expect(() => (iriFormat as Taking)({ allowRelatives: false })).not.toThrow();
  });
});
