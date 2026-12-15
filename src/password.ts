/** A span of a text, `[from, to)` in UTF-16 units. */
export type Span = readonly [from: number, to: number];

/** What a message writes in place of each span {@link passwordSpans} finds. */
const MASK = '***';

/**
 * The spans of `text` that a message about a URI or IRI reference masks as a password, in order and
 * disjoint, each `[from, to)` in UTF-16 units of the text as given. RFC 3986 section 3.2.1
 * deprecates `user:password` in a userinfo, and a text that holds one is refused by a message that
 * may be logged, so the password is never shown.
 *
 * **The rule is lexical**, so that it holds of a text refused before the authority is read, and of
 * a text that is no reference at all. Wherever `//` stands, an overlapping one included, the
 * segment runs from after it up to the next `/`, `?` or `#`, or the end. Where that segment holds
 * an `@`, what precedes its last `@` is a userinfo, and what follows the userinfo's first `:` up to
 * that `@` is a password, which may be empty: `https://user:secret@host/` has the span of `secret`.
 * A userinfo with no `:` has none. The rule applies at every `//`, so that a reference in a query
 * is masked as well. Taking the last `@` of the segment where the parser takes its first hides at
 * least as much as the parser's userinfo holds.
 */
export function passwordSpans(text: string): readonly Span[] {
  const spans: Span[] = [];
  for (let slashes = text.indexOf('//'); slashes >= 0; slashes = text.indexOf('//', slashes + 1)) {
    const from = slashes + 2;
    let colon = -1;
    let at = -1;
    for (let i = from; i < text.length; i++) {
      const unit = text.charCodeAt(i);
      if (unit === 0x2f || unit === 0x3f || unit === 0x23) break;
      if (unit === 0x40) at = i;
      else if (unit === 0x3a && colon < 0) colon = i;
    }
    if (colon >= 0 && colon < at) spans.push([colon + 1, at]);
  }
  return spans;
}

/** `text` with each span {@link passwordSpans} finds written `***`: what a message quotes. */
export function maskPasswords(text: string): string {
  let masked = '';
  let kept = 0;
  for (const [from, to] of passwordSpans(text)) {
    masked += text.slice(kept, from) + MASK;
    kept = to;
  }
  return masked + text.slice(kept);
}

/** Whether `[from, to)` meets any of `spans`. */
export function meetsSpan(spans: readonly Span[], from: number, to: number): boolean {
  return spans.some(([start, end]) => from < end && start < to);
}
