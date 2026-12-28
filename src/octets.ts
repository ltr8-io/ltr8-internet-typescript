/**
 * Octets a caller gives, read through the host's own accessors: the getters of
 * `%TypedArray%.prototype`, which call nothing of the caller's, neither a getter, an iterator,
 * `subarray` nor `Symbol.species`.
 */

const TYPED_ARRAY_PROTOTYPE = Object.getPrototypeOf(Uint8Array.prototype) as object;

function intrinsic(key: PropertyKey): (this: unknown) => unknown {
  const descriptor = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTOTYPE, key);
  const get: unknown = descriptor === undefined ? undefined : Reflect.get(descriptor, 'get');
  if (typeof get !== 'function') {
    throw new Error(`the runtime's typed arrays have no ${String(key)} getter`);
  }
  return get as (this: unknown) => unknown;
}

/** The typed array's type, or `undefined` where it is no typed array, a proxy of one among them. */
const TAG = intrinsic(Symbol.toStringTag);
/** The view's length, 0 where its buffer is detached or the view is out of its bounds. */
const LENGTH = intrinsic('length');
const BUFFER = intrinsic('buffer');
const OFFSET = intrinsic('byteOffset');

/**
 * A copy of the octets `given` holds, or `undefined` where it is no `Uint8Array`: a typed array of
 * another type, a proxy of one, revoked or not, an array, or an object that inherits from one. A
 * view over a detached buffer, or out of its buffer's bounds, holds no octets. Each octet is read
 * once, by index, from a plain view the library makes over the same storage.
 */
export function octetsSnapshot(given: unknown): Uint8Array<ArrayBuffer> | undefined {
  if (Reflect.apply(TAG, given, []) !== 'Uint8Array') return undefined;
  const length = Reflect.apply(LENGTH, given, []) as number;
  const copy = new Uint8Array(length);
  if (length === 0) return copy;
  const view = new Uint8Array(
    Reflect.apply(BUFFER, given, []) as ArrayBufferLike,
    Reflect.apply(OFFSET, given, []) as number,
    length,
  );
  for (let i = 0; i < length; i++) copy[i] = view[i] ?? 0;
  return copy;
}
