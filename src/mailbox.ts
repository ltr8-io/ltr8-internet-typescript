/**
 * A mailbox, `local-part "@" domain`: by default RFC 5321 section 4.1.2's `Mailbox` with a
 * `Dot-string` local part, which a format's options widen:
 *
 * ```
 * mailbox       = dot-atom-text "@" host-name
 * dot-atom-text = 1*atext *("." 1*atext)
 * atext         = ALPHA / DIGIT / "!" / "#" / "$" / "%" / "&" / "'" / "*" / "+" / "-" / "/" /
 *                 "=" / "?" / "^" / "_" / "`" / "{" / "|" / "}" / "~"
 * ```
 *
 * `ALPHA` and `DIGIT` are US-ASCII's. The local part is RFC 5322 section 3.2.3's `dot-atom-text`,
 * at most 64 octets of UTF-8 (RFC 5321 section 4.5.3.1.1), and the domain is a host name as a
 * host name format reads one, its labels written in ASCII. A host name is at most 253 octets,
 * which keeps a domain within RFC 5321 section 4.5.3.1.2's 255.
 *
 * Nothing else is read under any option: no quoted-string local part, address literal, comment or
 * folding white space, and none of RFC 5322 section 4.4's obsolete forms.
 */

import { isLongerThanUtf8Bytes } from '@ltr8/unicode-units';
import { MailboxSyntaxError, type MailboxSyntaxReason } from './errors.js';
import {
  hostSyntaxError,
  hostSyntaxRefusal,
  isRefusal,
  judgeHostName,
  type HostFault,
} from './hostName.js';
import { requireString } from './text.js';

declare const mailboxBrand: unique symbol;

/**
 * A mailbox, held as its text as written, as in `ada.lovelace@example.com`.
 *
 * It is a string, so it is immutable, and two are the same mailbox exactly when they are `===`:
 * the local part is case-sensitive (RFC 5321 section 2.4), and the domain is not folded here, so
 * `ada@Example.COM` and `ada@example.com` are two. Only a mailbox format makes one.
 */
export type Mailbox = string & { readonly [mailboxBrand]: true };

const ATEXT = "!#$%&'*+-/=?^_`{|}~";

/** The most octets of UTF-8 a local part holds (RFC 5321 section 4.5.3.1.1). */
const LOCAL_PART_OCTETS = 64;

/** RFC 5322 section 3.2.3's `atext`, of US-ASCII alone. */
function isAtext(unit: number): boolean {
  return (
    (unit >= 0x61 && unit <= 0x7a) ||
    (unit >= 0x41 && unit <= 0x5a) ||
    (unit >= 0x30 && unit <= 0x39) ||
    (unit < 0x80 && ATEXT.includes(String.fromCharCode(unit)))
  );
}

/**
 * A mailbox refused, as the scan answers it: plain data, so that a read that only asks whether
 * a text is a mailbox builds nothing more. {@link syntaxRefusal} makes of it what a caller is
 * answered and an error states.
 */
export interface MailboxFault {
  readonly reason: MailboxSyntaxReason;
  /** In UTF-16 units; absent where the reason names no place. */
  readonly index?: number;
  /** The domain's own refusal, for `DOMAIN` and `DOMAIN_TOO_LONG`. */
  readonly domain?: HostFault;
}

/**
 * The UTF-16 units of RFC 6532's `UTF8-non-ascii` character at `i`, which is `atext` in an
 * internationalized mailbox, or 0 where there is none: a surrogate standing alone.
 */
function nonAscii(text: string, i: number): number {
  const unit = text.charCodeAt(i);
  if (unit < 0xd800 || unit > 0xdfff) return 1;
  if (unit > 0xdbff || i + 1 >= text.length) return 0;
  const next = text.charCodeAt(i + 1);
  return next >= 0xdc00 && next <= 0xdfff ? 2 : 0;
}

/**
 * The index of the `@`, or the refusal. The local part is read from the left up to the `@`; a
 * host-name domain is then the host name's to judge, and a `dot-atom-text` one is read on as the
 * local part is.
 */
export function scan(
  text: string,
  dotAtom: boolean,
  internationalized: boolean,
): number | MailboxFault {
  let at = -1;
  let inAtom = false;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (isAtext(unit)) {
      inAtom = true;
    } else if (unit >= 0x80) {
      const width = internationalized ? nonAscii(text, i) : 0;
      if (width === 0) return { reason: 'CHARACTER', index: i };
      inAtom = true;
      i += width - 1;
    } else if (unit === 0x2e) {
      if (!inAtom) return { reason: 'EMPTY_ATOM', index: i };
      inAtom = false;
    } else if (unit === 0x40) {
      if (at >= 0) return { reason: 'SECOND_AT', index: i };
      if (i === 0) return { reason: 'EMPTY_LOCAL_PART', index: i };
      if (!inAtom) return { reason: 'EMPTY_ATOM', index: i };
      at = i;
      inAtom = false;
      if (!dotAtom) break;
    } else {
      return { reason: 'CHARACTER', index: i };
    }
  }
  if (at < 0) return { reason: 'MISSING_AT', index: text.length };
  if (!dotAtom) return hostNameDomain(text, at, internationalized);
  if (at === text.length - 1) return { reason: 'EMPTY_DOMAIN', index: text.length };
  return inAtom ? at : { reason: 'EMPTY_ATOM', index: text.length };
}

/** The judgement of a local part read to the `@` at `at`, and of the host-name domain after it. */
function hostNameDomain(
  text: string,
  at: number,
  internationalized: boolean,
): number | MailboxFault {
  if (isLongerThanUtf8Bytes(text, 0, at, LOCAL_PART_OCTETS)) {
    return { reason: 'LOCAL_PART_TOO_LONG' };
  }
  if (at === text.length - 1) return { reason: 'EMPTY_DOMAIN', index: text.length };
  const second = text.indexOf('@', at + 1);
  if (second >= 0) return { reason: 'SECOND_AT', index: second };
  if (!internationalized) {
    for (let i = at + 1; i < text.length; i++) {
      if (text.charCodeAt(i) >= 0x80) return { reason: 'CHARACTER', index: i };
    }
  }
  const judged = judgeHostName(text.slice(at + 1));
  if (isRefusal(judged)) {
    return judged.index === undefined
      ? { reason: 'DOMAIN_TOO_LONG', domain: judged }
      : { reason: 'DOMAIN', index: at + 1 + judged.index, domain: judged };
  }
  return at;
}

/**
 * The error of a mailbox's syntax refusal of `range`: the reason and index handed, and, where the
 * domain is no host name, the domain's own refusal found again from the range as its cause, whose
 * index is into the domain.
 */
export function mailboxSyntaxError(
  range: string,
  reason: MailboxSyntaxReason,
  index: number | undefined,
  dotAtom: boolean,
  internationalized: boolean,
): MailboxSyntaxError {
  const scanned = scan(range, dotAtom, internationalized);
  const cause =
    typeof scanned !== 'number' && scanned.reason === reason && scanned.domain !== undefined
      ? hostSyntaxError('a host name', hostSyntaxRefusal(scanned.domain))
      : undefined;
  return new MailboxSyntaxError(reason, index, cause);
}

/** The text before the `@`, as written. */
export function mailboxLocalPart(mailbox: Mailbox): string {
  requireString(mailbox, 'mailbox');
  return mailbox.slice(0, mailbox.indexOf('@'));
}

/** The text after the `@`, as written. */
export function mailboxDomain(mailbox: Mailbox): string {
  requireString(mailbox, 'mailbox');
  return mailbox.slice(mailbox.indexOf('@') + 1);
}
