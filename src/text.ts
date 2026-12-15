/** Refuses an argument that is not a string, as every function that reads text does at entry. */
export function requireString(text: unknown, name = 'text'): asserts text is string {
  if (typeof text !== 'string') {
    throw new TypeError(`${name} must be a string`);
  }
}
