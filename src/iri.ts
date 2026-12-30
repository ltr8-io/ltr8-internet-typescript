/**
 * URI references (RFC 3986 section 4.1) and IRI references (RFC 3987 section 2.2), recognised in
 * one left-to-right pass and split into their components.
 *
 * **What is recognised is exactly RFC 3986 Appendix A's `URI-reference`**, and under the IRI
 * grammar RFC 3987 section 2.2's `IRI-reference`: the same productions with `ucschar` admitted
 * wherever `unreserved` is, and `iprivate` in the query. An IP literal stays US-ASCII in both, as
 * RFC 3987 leaves it. ABNF literals are case-insensitive, so the `v` of an IPvFuture literal may
 * be written `V`.
 *
 * **Nothing is rewritten.** No component is resolved against a base, normalised, case-folded or
 * percent-decoded; a component is the substring the text holds, and two references are the same
 * exactly when their texts are -- RFC 3986 section 6.2.1's simple string comparison. A caller
 * that wants a higher rung of the comparison ladder builds it on the components. RFC 3987 section
 * 4's bidirectional-text rules are a SHOULD and are not checked.
 *
 * The grammar needs no backtracking once the delimiters are found, because RFC 3986 chose them
 * so: a scheme is the leading run of scheme characters exactly when a `:` ends it, an authority
 * is what follows a leading `//` up to the first `/`, `?` or `#`, userinfo is what precedes its
 * first `@`, a registered name's port follows its first `:`, and the query and fragment begin at
 * the first `?` and `#`. What is left is each component's own character set, checked over its
 * span, and the two host forms with structure, IPv6 and IPv4, which are the address grammars.
 */

import { scanIpv4, scanIpv6 } from './addressGrammar.js';
import type { IriSyntaxReason } from './errors.js';
import { charCount } from './idna.js';
import { requireString } from './text.js';

declare const iriBrand: unique symbol;
declare const uriBrand: unique symbol;

/**
 * An IRI reference (RFC 3987 section 2.2), held as the text it was written as. It may be
 * relative: {@link isRelativeIri}.
 *
 * It is a string, so it is immutable, two are the same reference exactly when they are `===`,
 * which is RFC 3986 section 6.2.1's simple string comparison, and it is written wherever text
 * is. {@link iriComponents} splits it. Only a format of either grammar makes one.
 */
export type Iri = string & { readonly [iriBrand]: true };

/**
 * A URI reference (RFC 3986 section 4.1), held as the text it was written as: US-ASCII
 * throughout. Every URI reference is an IRI reference, so a `Uri` is an {@link Iri} wherever one
 * is asked for. Only a format of the URI grammar makes one.
 */
export type Uri = Iri & { readonly [uriBrand]: true };

/**
 * The forms of RFC 3986 section 3.2.2's host, tried in its order: an IP literal, then IPv4, then
 * a registered name.
 *
 * - `REG_NAME`: a registered name -- RFC 3987's `ireg-name` under the IRI grammar.
 * - `IPV4`: a dotted-decimal IPv4 address.
 * - `IPV6`: an IPv6 address in brackets.
 * - `IP_FUTURE`: an IPvFuture literal in brackets.
 */
export type IriHostKind = 'REG_NAME' | 'IPV4' | 'IPV6' | 'IP_FUTURE';

/** RFC 3986 section 3.2.2's host. */
export interface IriHost {
  /** Which of the four forms it is. */
  readonly kind: IriHostKind;
  /** The host as written, an IP literal without its brackets. */
  readonly text: string;
}

/** RFC 3986 section 3.2's authority, each part as written. */
export interface IriAuthority {
  /** The userinfo, without its `@`; absent where the authority has no `@`. */
  readonly userinfo?: string;
  /** The host, which may be an empty registered name. */
  readonly host: IriHost;
  /** The port, without its `:`; present and empty for `http://a:/`, which RFC 3986 admits. */
  readonly port?: string;
}

/**
 * A reference split into its components, each the substring the text holds. A component is
 * absent when the text has no delimiter for it, and present but empty when it has the delimiter
 * and nothing after it: `a:?` has an empty query and `a:` none, which RFC 3986 section 5.3 says
 * are different.
 */
export interface IriComponents {
  /** The scheme, without its `:`. */
  readonly scheme?: string;
  /** The authority, present exactly when the text has `//` where the hierarchical part begins. */
  readonly authority?: IriAuthority;
  /** The path, which every reference has and which may be empty. */
  readonly path: string;
  /** The query, without its `?`. */
  readonly query?: string;
  /** The fragment, without its `#`. */
  readonly fragment?: string;
}

const SUB_DELIMS = "!$&'()*+,;=";
const COLON = 0x3a;

function isAlpha(unit: number): boolean {
  return (unit >= 0x61 && unit <= 0x7a) || (unit >= 0x41 && unit <= 0x5a);
}

function isDigit(unit: number): boolean {
  return unit >= 0x30 && unit <= 0x39;
}

function isHex(unit: number): boolean {
  return isDigit(unit) || (unit >= 0x61 && unit <= 0x66) || (unit >= 0x41 && unit <= 0x46);
}

function isUnreserved(unit: number): boolean {
  return (
    isAlpha(unit) ||
    isDigit(unit) ||
    unit === 0x2d ||
    unit === 0x2e ||
    unit === 0x5f ||
    unit === 0x7e
  );
}

function isSchemeChar(unit: number): boolean {
  return isAlpha(unit) || isDigit(unit) || unit === 0x2b || unit === 0x2d || unit === 0x2e;
}

/**
 * Whether `codePoint` is RFC 3987 section 2.2's `ucschar`: a character beyond US-ASCII an IRI may
 * hold as itself outside its query. It is the Basic Multilingual Plane's letters and marks from
 * U+00A0, then each plane from 1 to 14 but for its last two code points and plane 14's first
 * 0x1000.
 */
export function isUcschar(codePoint: number): boolean {
  if (
    (codePoint >= 0xa0 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xf900 && codePoint <= 0xfdcf) ||
    (codePoint >= 0xfdf0 && codePoint <= 0xffef)
  ) {
    return true;
  }
  const plane = codePoint >>> 16;
  return (
    plane >= 1 &&
    plane <= 14 &&
    (codePoint & 0xffff) <= 0xfffd &&
    (plane !== 14 || codePoint >= 0xe1000)
  );
}

/** RFC 3987 section 2.2's `iprivate`: the private-use area and planes 15 and 16. */
export function isIprivate(codePoint: number): boolean {
  return (
    (codePoint >= 0xe000 && codePoint <= 0xf8ff) ||
    (codePoint >= 0xf0000 && codePoint <= 0x10ffff && (codePoint & 0xffff) <= 0xfffd)
  );
}

/**
 * A reference refused, as the grammar answers it: plain data, so that a read that only asks
 * whether a text is a reference builds no sentence. {@link syntaxRefusal} makes of it what a
 * caller is answered and an error states.
 */
export interface IriFault {
  readonly reason: IriSyntaxReason;
  readonly index: number;
  /** The component a `CHARACTER` refusal stands in. */
  readonly component?: string;
}

export function isIriFault(read: unknown): read is IriFault {
  return typeof read === 'object' && read !== null && 'reason' in read;
}

/**
 * Every character of `[from, to)` is unreserved, a sub-delimiter, one of `extra`, or a whole
 * `pct-encoded` triplet -- with `ucschar` beside unreserved under the IRI grammar, and `iprivate`
 * where `privateUse` says the component is the query. The refusal where one is not.
 */
function characters(
  text: string,
  from: number,
  to: number,
  extra: string,
  privateUse: boolean,
  component: string,
): IriFault | undefined {
  for (let i = from; i < to;) {
    const c = text.codePointAt(i) ?? 0;
    if (c === 0x25) {
      if (i + 2 >= to || !isHex(text.charCodeAt(i + 1)) || !isHex(text.charCodeAt(i + 2))) {
        return { reason: 'PERCENT_ENCODING', index: i };
      }
      i += 3;
      continue;
    }
    if (c < 0x80) {
      const character = text.charAt(i);
      if (!isUnreserved(c) && !SUB_DELIMS.includes(character) && !extra.includes(character)) {
        return { reason: 'CHARACTER', index: i, component };
      }
    } else if (!isUcschar(c) && !(privateUse && isIprivate(c))) {
      return { reason: isIprivate(c) ? 'PRIVATE_USE' : 'NOT_UCSCHAR', index: i };
    }
    i += charCount(c);
  }
  return undefined;
}

/**
 * The index of the `:` ending a scheme, or -1 where the text has none: `ALPHA *( ALPHA / DIGIT /
 * "+" / "-" / "." )` and then `:`, before anything that ends the hierarchical part.
 */
export function schemeEnd(text: string, limit: number): number {
  if (limit === 0 || !isAlpha(text.charCodeAt(0))) return -1;
  let i = 1;
  while (i < limit && isSchemeChar(text.charCodeAt(i))) i++;
  return i < limit && text.charCodeAt(i) === COLON ? i : -1;
}

/** `IPv6address / IPvFuture` between the brackets, which stay US-ASCII under either grammar. */
function ipLiteral(text: string, from: number, to: number): IriHost | IriFault {
  const literal = text.slice(from, to);
  const first = literal.charCodeAt(0);
  if (first === 0x76 || first === 0x56) {
    const dot = literal.indexOf('.');
    let version = dot > 1;
    for (let i = 1; version && i < dot; i++) {
      version = isHex(literal.charCodeAt(i));
    }
    let tail = version && dot + 1 < literal.length;
    for (let i = dot + 1; tail && i < literal.length; i++) {
      const unit = literal.charCodeAt(i);
      tail = isUnreserved(unit) || SUB_DELIMS.includes(literal.charAt(i)) || unit === COLON;
    }
    return tail ? { kind: 'IP_FUTURE', text: literal } : { reason: 'IP_FUTURE', index: from };
  }
  if (scanIpv6(text, from, to, undefined) !== undefined) {
    return { reason: 'IPV6_ADDRESS', index: from };
  }
  return { kind: 'IPV6', text: literal };
}

/** `[ userinfo "@" ] host [ ":" port ]` over `[from, to)`. */
function authority(text: string, from: number, to: number): IriAuthority | IriFault {
  let userinfo: string | undefined;
  let hostFrom = from;
  const at = text.indexOf('@', from);
  if (at >= 0 && at < to) {
    const refused = characters(text, from, at, ':', false, 'the userinfo');
    if (refused !== undefined) return refused;
    userinfo = text.slice(from, at);
    hostFrom = at + 1;
  }
  let host: IriHost;
  let hostTo: number;
  if (hostFrom < to && text.charCodeAt(hostFrom) === 0x5b) {
    const close = text.indexOf(']', hostFrom);
    if (close < 0 || close >= to) {
      return { reason: 'UNCLOSED_IP_LITERAL', index: hostFrom };
    }
    const literal = ipLiteral(text, hostFrom + 1, close);
    if (isIriFault(literal)) return literal;
    host = literal;
    hostTo = close + 1;
    if (hostTo < to && text.charCodeAt(hostTo) !== COLON) {
      return { reason: 'AFTER_IP_LITERAL', index: hostTo };
    }
  } else {
    const colon = text.indexOf(':', hostFrom);
    hostTo = colon >= 0 && colon < to ? colon : to;
    if (scanIpv4(text, hostFrom, hostTo, undefined, 0) === undefined) {
      host = { kind: 'IPV4', text: text.slice(hostFrom, hostTo) };
    } else {
      const refused = characters(text, hostFrom, hostTo, '', false, 'the host');
      if (refused !== undefined) return refused;
      host = { kind: 'REG_NAME', text: text.slice(hostFrom, hostTo) };
    }
  }
  let port: string | undefined;
  if (hostTo < to) {
    for (let i = hostTo + 1; i < to; i++) {
      if (!isDigit(text.charCodeAt(i))) return { reason: 'PORT', index: i };
    }
    port = text.slice(hostTo + 1, to);
  }
  return Object.freeze({
    ...(userinfo === undefined ? {} : { userinfo }),
    host: Object.freeze(host),
    ...(port === undefined ? {} : { port }),
  });
}

/**
 * The components the text holds under a grammar, or the refusal, where `refuseRelative` refuses a
 * reference with no scheme and `refuseFragment` one with a fragment.
 */
export function readReference(
  text: string,
  iri: boolean,
  refuseRelative = false,
  refuseFragment = false,
): IriComponents | IriFault {
  if (!iri) {
    // RFC 3986 section 2: a URI is US-ASCII throughout, so one character beyond it is said
    // first, wherever it is.
    for (let i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) > 0x7f) return { reason: 'NON_ASCII', index: i };
    }
  }
  const end = text.length;
  const fragmentAt = text.indexOf('#');
  const afterQuery = fragmentAt < 0 ? end : fragmentAt;
  let queryAt = text.indexOf('?');
  if (queryAt > afterQuery) queryAt = -1;
  const hierEnd = queryAt >= 0 ? queryAt : afterQuery;
  const schemeAt = schemeEnd(text, hierEnd);
  // An absence has no place of its own, so it is refused at the start, before any component.
  if (refuseRelative && schemeAt < 0) return { reason: 'MISSING_SCHEME', index: 0 };
  const scheme = schemeAt < 0 ? undefined : text.slice(0, schemeAt);
  let at = schemeAt < 0 ? 0 : schemeAt + 1;
  let auth: IriAuthority | undefined;
  if (text.startsWith('//', at)) {
    let authorityEnd = text.indexOf('/', at + 2);
    authorityEnd = authorityEnd < 0 || authorityEnd > hierEnd ? hierEnd : authorityEnd;
    const readAuthority = authority(text, at + 2, authorityEnd);
    if (isIriFault(readAuthority)) return readAuthority;
    auth = readAuthority;
    at = authorityEnd;
  }
  if (scheme === undefined && auth === undefined) {
    // `path-noscheme`: a relative reference's first segment holds no `:`, which is what keeps it
    // from reading as a scheme.
    let firstSegmentEnd = text.indexOf('/', at);
    firstSegmentEnd = firstSegmentEnd < 0 || firstSegmentEnd > hierEnd ? hierEnd : firstSegmentEnd;
    const colon = text.indexOf(':', at);
    if (colon >= 0 && colon < firstSegmentEnd) {
      return { reason: 'COLON_IN_FIRST_SEGMENT', index: colon };
    }
  }
  const pathRefused = characters(text, at, hierEnd, ':@/', false, 'the path');
  if (pathRefused !== undefined) return pathRefused;
  const path = text.slice(at, hierEnd);
  let query: string | undefined;
  if (queryAt >= 0) {
    const refused = characters(text, queryAt + 1, afterQuery, ':@/?', true, 'the query');
    if (refused !== undefined) return refused;
    query = text.slice(queryAt + 1, afterQuery);
  }
  let fragment: string | undefined;
  if (fragmentAt >= 0) {
    if (refuseFragment) return { reason: 'FRAGMENT', index: fragmentAt };
    const refused = characters(text, fragmentAt + 1, end, ':@/?', false, 'the fragment');
    if (refused !== undefined) return refused;
    fragment = text.slice(fragmentAt + 1);
  }
  return Object.freeze({
    ...(scheme === undefined ? {} : { scheme }),
    ...(auth === undefined ? {} : { authority: auth }),
    path,
    ...(query === undefined ? {} : { query }),
    ...(fragment === undefined ? {} : { fragment }),
  });
}

/** The refusal's sentence, which names a place by its index and holds nothing of the text. */
export function iriDetail(iri: boolean, refused: IriFault): string {
  const at = `at index ${String(refused.index)}`;
  switch (refused.reason) {
    case 'NON_ASCII':
      return `has a character ${at} beyond the US-ASCII of a URI (RFC 3986 §2)`;
    case 'CHARACTER':
      return (
        `has a character ${at} that ${iri ? 'an IRI' : 'a URI'} may not hold in ` +
        (refused.component ?? 'it')
      );
    case 'PERCENT_ENCODING':
      return `has a percent sign ${at} not followed by two hex digits`;
    case 'PRIVATE_USE':
      return `has a private-use character ${at}, which RFC 3987 admits only in the query`;
    case 'NOT_UCSCHAR':
      return `has a character ${at} that RFC 3987 admits nowhere in an IRI`;
    case 'UNCLOSED_IP_LITERAL':
      return `has an IP literal opened ${at} and never closed`;
    case 'AFTER_IP_LITERAL':
      return `has a character ${at} where only a port may follow an IP literal`;
    case 'IPV6_ADDRESS':
      return `has an IP literal ${at} that is not an IPv6 address (RFC 3986 §3.2.2)`;
    case 'IP_FUTURE':
      return `has an IP literal ${at} that is not an IPvFuture literal (RFC 3986 §3.2.2)`;
    case 'PORT':
      return `has a character ${at} in the port, which is digits only`;
    case 'COLON_IN_FIRST_SEGMENT':
      return (
        `has a colon ${at} in its first segment, which a relative reference may not hold ` +
        '(RFC 3986 §4.2) and a scheme may not precede'
      );
    case 'MISSING_SCHEME':
      return 'has no scheme, and the format reads only a reference with one';
    case 'FRAGMENT':
      return `has a number sign ${at}, and the format reads no reference with a fragment`;
  }
}

/**
 * The components of a reference, each as written, in a frozen object. They are a function of the
 * text, found again on each call.
 */
export function iriComponents(iri: Iri): IriComponents {
  requireString(iri, 'iri');
  const components = readReference(iri, true);
  if (isIriFault(components)) {
    throw new TypeError('not an Iri');
  }
  return components;
}

/** Whether the reference is relative (RFC 3986 section 4.2): one with no scheme. */
export function isRelativeIri(iri: Iri): boolean {
  requireString(iri, 'iri');
  return schemeEnd(iri, hierarchicalEnd(iri)) < 0;
}

/** Where the hierarchical part ends: the first `?` or `#`, or the text's length. */
export function hierarchicalEnd(text: string): number {
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 0x3f || unit === 0x23) return i;
  }
  return text.length;
}

/** The scheme of a reference without its `:`, or `undefined` where it is relative. */
export function schemeOf(iri: string): string | undefined {
  const end = schemeEnd(iri, hierarchicalEnd(iri));
  return end < 0 ? undefined : iri.slice(0, end);
}

/** ASCII letters alone: a fold beyond ASCII would admit the scheme `s` where U+017F is given. */
export function asciiLowercase(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    out += unit >= 0x41 && unit <= 0x5a ? String.fromCharCode(unit + 0x20) : text.charAt(i);
  }
  return out;
}

/**
 * The boundaries of a reference's components, as a value function is handed them: each an index
 * into the text judged, -1 where the component is absent, and the host's form, `undefined` where
 * there is no authority.
 */
export interface IriBoundaries {
  readonly schemeEnd: number;
  readonly userinfoEnd: number;
  readonly hostFrom: number;
  readonly hostTo: number;
  readonly hostKind: IriHostKind | undefined;
  readonly portAt: number;
  readonly pathFrom: number;
  readonly queryAt: number;
  readonly fragmentAt: number;
}

/**
 * The boundaries of `text`, a reference the grammar admits: the delimiters RFC 3986 chose, found
 * again as {@link readReference} finds them.
 */
export function iriBoundaries(text: string): IriBoundaries {
  const end = text.length;
  const fragmentAt = text.indexOf('#');
  const afterQuery = fragmentAt < 0 ? end : fragmentAt;
  let queryAt = text.indexOf('?');
  if (queryAt > afterQuery) queryAt = -1;
  const hierEnd = queryAt >= 0 ? queryAt : afterQuery;
  const schemeAt = schemeEnd(text, hierEnd);
  let at = schemeAt < 0 ? 0 : schemeAt + 1;
  let userinfoEnd = -1;
  let hostFrom = -1;
  let hostTo = -1;
  let hostKind: IriHostKind | undefined;
  let portAt = -1;
  if (text.startsWith('//', at)) {
    let authorityEnd = text.indexOf('/', at + 2);
    authorityEnd = authorityEnd < 0 || authorityEnd > hierEnd ? hierEnd : authorityEnd;
    hostFrom = at + 2;
    const atSign = text.indexOf('@', hostFrom);
    if (atSign >= 0 && atSign < authorityEnd) {
      userinfoEnd = atSign;
      hostFrom = atSign + 1;
    }
    if (hostFrom < authorityEnd && text.charCodeAt(hostFrom) === 0x5b) {
      const close = text.indexOf(']', hostFrom);
      const version = text.charCodeAt(hostFrom + 1);
      hostKind = version === 0x76 || version === 0x56 ? 'IP_FUTURE' : 'IPV6';
      hostFrom += 1;
      hostTo = close;
      portAt = close + 1 < authorityEnd ? close + 1 : -1;
    } else {
      const colon = text.indexOf(':', hostFrom);
      hostTo = colon >= 0 && colon < authorityEnd ? colon : authorityEnd;
      hostKind = scanIpv4(text, hostFrom, hostTo, undefined, 0) === undefined ? 'IPV4' : 'REG_NAME';
      portAt = hostTo < authorityEnd ? hostTo : -1;
    }
    at = authorityEnd;
  }
  return {
    schemeEnd: schemeAt,
    userinfoEnd,
    hostFrom,
    hostTo,
    hostKind,
    portAt,
    pathFrom: at,
    queryAt,
    fragmentAt,
  };
}
