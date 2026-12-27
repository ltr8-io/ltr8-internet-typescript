/**
 * The tests' view of a refusal, which the library keeps as an error alone: what a format made with
 * the library's refusals throws, as frozen plain data, so that the tests of 1.0, which asked a
 * refusal of a text as data, keep their assertions. And the formats the tests read by most often.
 */
import {
  iriFormat,
  macAddressFormat,
  type IriFormat,
  type IriFormatOptions,
  type MacAddressFormat,
  type Uri,
} from '../src/index.js';

/** The format of EUI-64 addresses. */
export const EUI_64_FORMAT: MacAddressFormat = macAddressFormat({ width: 'EUI_64' });

/** A URI reference format of `options`, as 1.0's `uriParser` was. */
export function uriFormat(options: Omit<IriFormatOptions, 'grammar'> = {}): IriFormat<Uri> {
  return iriFormat({ ...options, grammar: 'URI' });
}

/** A syntax refusal as data: the reason, the index where there is one, and what the error adds. */
export interface SyntaxRefused {
  readonly reason: string;
  readonly index?: number;
  readonly detail?: string;
  readonly idnaViolation?: {
    readonly rule: string;
    readonly index: number;
    readonly message: string;
  };
  readonly cause?: Refused;
}

/** A constraint refusal as data: the constraint, and the bound where the error has one. */
export interface ConstraintRefused {
  readonly constraint: string;
  readonly bound?: number;
  readonly count?: number;
}

/**
 * A refusal as data. Its members are optional across the two kinds, so that a test reads either
 * without narrowing, as it read 1.0's refusal.
 */
export type Refused = Partial<SyntaxRefused & ConstraintRefused>;

/**
 * Whether `error` is a syntax error of the library: judged by its shape, so that an error of a
 * second copy of the library, loaded afresh by a test, is one too.
 */
function isSyntaxError(
  error: unknown,
): error is SyntaxError & { readonly reason: string; readonly index?: number } {
  return error instanceof SyntaxError && typeof Reflect.get(error, 'reason') === 'string';
}

/** Whether `error` is a constraint error of the library, by its shape. */
function isConstraintError(
  error: unknown,
): error is RangeError & { readonly constraint: string; readonly bound?: number } {
  return error instanceof RangeError && typeof Reflect.get(error, 'constraint') === 'string';
}

/** An error of the library as the data 1.0's refusal functions answered: frozen, the cause too. */
export function refusedOf(error: unknown): Refused {
  if (isSyntaxError(error)) {
    const cause = error.cause === undefined ? undefined : refusedOf(error.cause);
    const detail: unknown = Reflect.get(error, 'detail');
    const violation: unknown = Reflect.get(error, 'idnaViolation');
    return Object.freeze({
      reason: error.reason,
      ...(error.index === undefined ? {} : { index: error.index }),
      ...(typeof detail === 'string' ? { detail } : {}),
      ...(violation === undefined
        ? {}
        : {
            idnaViolation: Object.freeze(violation as NonNullable<SyntaxRefused['idnaViolation']>),
          }),
      ...(cause === undefined ? {} : { cause }),
    });
  }
  if (isConstraintError(error)) {
    const bound = 'bound' in error ? error.bound : undefined;
    const count: unknown = Reflect.get(error, 'count');
    return Object.freeze({
      constraint: error.constraint,
      ...(bound === undefined ? {} : { bound }),
      ...(typeof count === 'number' ? { count } : {}),
    });
  }
  throw error;
}

/**
 * Why `format`, made with the library's refusals, refuses `[from, to)` of `text`, as frozen plain
 * data, or `undefined` where it reads it.
 */
export function refusalOf(
  format: { readonly read: (text: string, from?: number, to?: number) => unknown },
  text: string,
  from?: number,
  to?: number,
): Refused | undefined {
  try {
    format.read(text, from, to);
    return undefined;
  } catch (error) {
    return refusedOf(error);
  }
}

/** What `act` throws, which must be an error of the library, as data. */
export function thrownOf(act: () => unknown): Refused {
  try {
    act();
  } catch (error) {
    return refusedOf(error);
  }
  throw new Error('nothing was thrown');
}
