import { ToolError } from '@/lib/errors';
import { MAX_TERMS, MAX_TERM_LENGTH } from './limits';
import type { Options } from './options';
import { s } from './strings';

export type Kind = 'email' | 'card' | 'ip' | 'phone' | 'term';
export type Match = { start: number; end: number; kind: Kind };
export type Redaction = { output: string; counts: Record<Kind, number> };

// Letters and digits in any script: internationalised addresses (josé@exämple.com) are as
// personal as ASCII ones.
const LOCAL_CHAR = /[\p{L}\p{M}\p{N}._%+-]/u;
const DOMAIN_CHAR = /[\p{L}\p{M}\p{N}.-]/u;
const DIGIT = /[0-9]/;
const WORD = /[A-Za-z0-9_]/;

/** Luhn checksum over the digits of a string (other characters are ignored). */
export function luhnValid(text: string): boolean {
  const digits = text.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return digits.length > 0 && sum % 10 === 0;
}

/**
 * Emails are found by expanding outwards from each "@" rather than with one regular expression:
 * a pattern that starts with a character class re-scans long runs of letters from every position,
 * which is quadratic on a large paste.
 */
export function findEmails(text: string): Match[] {
  const found: Match[] = [];
  let from = 0;
  for (;;) {
    const at = text.indexOf('@', from);
    if (at < 0) break;
    from = at + 1;
    let start = at;
    while (start > 0 && at - start < 64 && LOCAL_CHAR.test(text[start - 1] ?? '')) start--;
    let end = at + 1;
    while (end < text.length && end - at < 254 && DOMAIN_CHAR.test(text[end] ?? '')) end++;
    while (start < at && text[start] === '.') start++;
    while (end > at + 1 && /[.-]/.test(text[end - 1] ?? '')) end--;
    if (start === at) continue;
    const domain = text.slice(at + 1, end);
    const labels = domain.split('.');
    const tld = labels[labels.length - 1] ?? '';
    if (labels.length < 2 || !/^[\p{L}\p{M}]{2,63}$/u.test(tld)) continue;
    if (labels.some((label) => label === '' || label.startsWith('-') || label.endsWith('-'))) {
      continue;
    }
    found.push({ start, end, kind: 'email' });
    from = end;
  }
  return found;
}

/**
 * Like matchAll, but a match the caller rejects is retried from the next character, so a rejected
 * candidate cannot swallow a real one that starts inside it. `accept` returns how many characters
 * of the candidate to keep, or 0 to reject it.
 */
function scan(text: string, pattern: RegExp, accept: (value: string, start: number) => number) {
  const found: { start: number; end: number }[] = [];
  pattern.lastIndex = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    const length = accept(m[0], m.index);
    if (length > 0) {
      found.push({ start: m.index, end: m.index + length });
      pattern.lastIndex = m.index + length;
    } else {
      pattern.lastIndex = m.index + 1;
    }
  }
  return found;
}

const whole = (ok: boolean, value: string) => (ok ? value.length : 0);

function isWordCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95
  );
}

const CARD_AT = /\d(?:[ -]?\d){12,18}(?!\w)/y;

function acceptCard(value: string): number {
  const separators = value.match(/[ -]/g) ?? [];
  // A card number is written with one kind of separator, if any.
  if (separators.length > 0 && new Set(separators).size > 1) return 0;
  // The run may continue past the card ("4111 1111 1111 1111 2024"): try the longest prefix
  // that ends at a group boundary and passes the checksum.
  const ends = [value.length];
  for (let i = value.length - 1; i > 0; i--) if (value[i] === ' ' || value[i] === '-') ends.push(i);
  for (const end of ends) {
    const digits = value.slice(0, end).replace(/\D/g, '').length;
    if (digits >= 13 && luhnValid(value.slice(0, end))) return end;
  }
  return 0;
}

export function findCards(text: string): Match[] {
  const found: Match[] = [];
  let prevWord = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 48 && code <= 57 && !prevWord) {
      let runEnd = i + 1;
      while (
        runEnd < text.length &&
        text.charCodeAt(runEnd) >= 48 &&
        text.charCodeAt(runEnd) <= 57
      ) {
        runEnd++;
      }
      if (runEnd - i > 19) {
        i = runEnd - 1;
        prevWord = true;
        continue;
      }
      CARD_AT.lastIndex = i;
      const m = CARD_AT.exec(text);
      if (m) {
        const length = acceptCard(m[0]);
        if (length > 0) {
          found.push({ start: i, end: i + length, kind: 'card' });
          i += length - 1;
          prevWord = true;
          continue;
        }
      }
    }
    prevWord = isWordCode(code);
  }
  return found;
}

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4 = new RegExp(`${OCTET}(?:\\.${OCTET}){3}`, 'g');

export function isIpv6(candidate: string): boolean {
  let text = candidate;
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  // An embedded IPv4 address (::ffff:192.0.2.1) stands for the last two groups.
  if (tail.includes('.')) {
    if (!new RegExp(`^${OCTET}(?:\\.${OCTET}){3}$`).test(tail)) return false;
    text = `${text.slice(0, lastColon + 1)}0:0`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return false;
  const groups = halves.flatMap((half) => (half === '' ? [] : half.split(':')));
  if (!groups.every((g) => /^[0-9A-Fa-f]{1,4}$/.test(g))) return false;
  return halves.length === 2 ? groups.length < 8 : groups.length === 8;
}

export function findIps(text: string): Match[] {
  const found: Match[] = [];
  for (const m of text.matchAll(/[0-9A-Fa-f:.]+/g)) {
    let candidate = m[0];
    let start = m.index;
    // Trailing full stops belong to the sentence, not the address.
    while (candidate.endsWith('.')) candidate = candidate.slice(0, -1);
    while (candidate.startsWith('.')) {
      candidate = candidate.slice(1);
      start++;
    }
    const end = start + candidate.length;
    if ((candidate.match(/:/g) ?? []).length < 2 || !/[0-9A-Fa-f]/.test(candidate)) continue;
    if (WORD.test(text[start - 1] ?? '') || WORD.test(text[end] ?? '')) continue;
    if (!isIpv6(candidate)) continue;
    found.push({ start, end, kind: 'ip' });
  }
  const v4 = scan(text, IPV4, (value, start) => {
    const end = start + value.length;
    const before = text[start - 1] ?? '';
    const after = text[end] ?? '';
    if (WORD.test(before) || WORD.test(after)) return 0;
    if (before === '.' && DIGIT.test(text[start - 2] ?? '')) return 0;
    return whole(!(after === '.' && DIGIT.test(text[end + 1] ?? '')), value);
  });
  for (const m of v4) found.push({ ...m, kind: 'ip' });
  return found;
}

// Sticky match checked only at non-[\w+] boundaries (no RegExp lookbehind, for Safari < 16.4),
// with >15-digit runs skipped in linear time before running the group matcher.
const PHONE_AT = /(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]?\d{2,5}){1,4}(?!\w)/y;

function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '').length;
  if (digits < 7 || digits > 15) return false;
  if (!/[+() .-]/.test(value) && digits < 10) return false;
  // Dates and decimal numbers look like separated digit groups.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value) || /^\d{2}[./-]\d{2}[./-]\d{4}$/.test(value)) return false;
  return !/^\d+\.\d+$/.test(value);
}

export function findPhones(text: string): Match[] {
  const found: Match[] = [];
  let prevBlocked = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isStartChar = (code >= 48 && code <= 57) || code === 43 || code === 40;
    if (isStartChar && !prevBlocked) {
      if (code >= 48 && code <= 57) {
        let runEnd = i + 1;
        while (
          runEnd < text.length &&
          text.charCodeAt(runEnd) >= 48 &&
          text.charCodeAt(runEnd) <= 57
        ) {
          runEnd++;
        }
        if (runEnd - i > 15) {
          i = runEnd - 1;
          prevBlocked = true;
          continue;
        }
      }
      PHONE_AT.lastIndex = i;
      const m = PHONE_AT.exec(text);
      if (m && isValidPhone(m[0])) {
        found.push({ start: i, end: i + m[0].length, kind: 'phone' });
        i += m[0].length - 1;
        prevBlocked = true;
        continue;
      }
    }
    prevBlocked = isWordCode(code) || code === 43;
  }
  return found;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseTerms(raw: string): string[] {
  const terms = [
    ...new Set(
      raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ];
  if (terms.length > MAX_TERMS) throw new ToolError(s.tooManyTerms(MAX_TERMS));
  if (terms.some((t) => t.length > MAX_TERM_LENGTH)) {
    throw new ToolError(s.termTooLong(MAX_TERM_LENGTH));
  }
  return terms.sort((a, b) => b.length - a.length);
}

export function findTerms(text: string, terms: string[]): Match[] {
  if (terms.length === 0) return [];
  const pattern = new RegExp(terms.map(escapeRegExp).join('|'), 'giu');
  const found: Match[] = [];
  for (const m of text.matchAll(pattern)) {
    if (m[0].length === 0) continue;
    found.push({ start: m.index, end: m.index + m[0].length, kind: 'term' });
  }
  return found;
}

const PRIORITY: Kind[] = ['term', 'email', 'card', 'ip', 'phone'];

/**
 * All matches for the chosen kinds, without overlaps. Overlapping matches are joined into one, so
 * nothing that either of them covered is left showing ("Priya" inside priya.n@example.com hides the
 * whole address). The joined match takes the kind that comes first in PRIORITY: listed terms, then
 * emails, cards, IP addresses and phone numbers, whose looser shape overlaps the others most.
 */
export function findAll(text: string, options: Options): Match[] {
  const all = [
    ...findTerms(text, parseTerms(options.terms)),
    ...(options.emails ? findEmails(text) : []),
    ...(options.cards ? findCards(text) : []),
    ...(options.ips ? findIps(text) : []),
    ...(options.phones ? findPhones(text) : []),
  ].sort((a, b) => a.start - b.start);
  const merged: Match[] = [];
  for (const match of all) {
    const last = merged[merged.length - 1];
    if (last && match.start < last.end) {
      last.end = Math.max(last.end, match.end);
      if (PRIORITY.indexOf(match.kind) < PRIORITY.indexOf(last.kind)) last.kind = match.kind;
    } else {
      merged.push({ ...match });
    }
  }
  return merged;
}

const LABELS: Record<Kind, string> = {
  email: s.labelEmail,
  phone: s.labelPhone,
  card: s.labelCard,
  ip: s.labelIp,
  term: s.labelTerm,
};

function repeatPerCharacter(value: string, mask: string): string {
  return Array.from(value, (ch) => (/\s/.test(ch) ? ch : mask)).join('');
}

/** Hides every letter and digit except the last four, keeping the separators. */
function keepLastFour(value: string): string {
  let keep = 4;
  const chars = Array.from(value);
  for (let i = chars.length - 1; i >= 0; i--) {
    const ch = chars[i] ?? '';
    if (/[0-9A-Za-z]/.test(ch)) {
      if (keep > 0) keep--;
      else chars[i] = '•';
    }
  }
  return chars.join('');
}

export function maskValue(value: string, kind: Kind, mask: Options['mask']): string {
  switch (mask) {
    case 'label':
      return LABELS[kind];
    case 'block':
      return repeatPerCharacter(value, '█');
    case 'asterisk':
      return repeatPerCharacter(value, '*');
    case 'partial': {
      if (kind === 'email') {
        const at = value.indexOf('@');
        return `${value.slice(0, 1)}${'•'.repeat(Math.max(at - 1, 1))}${value.slice(at)}`;
      }
      if (kind === 'card' || kind === 'phone') return keepLastFour(value);
      return repeatPerCharacter(value, '•');
    }
  }
}

export function redact(text: string, options: Options): Redaction {
  const counts: Record<Kind, number> = { email: 0, phone: 0, card: 0, ip: 0, term: 0 };
  const parts: string[] = [];
  let last = 0;
  for (const match of findAll(text, options)) {
    parts.push(text.slice(last, match.start));
    parts.push(maskValue(text.slice(match.start, match.end), match.kind, options.mask));
    counts[match.kind]++;
    last = match.end;
  }
  parts.push(text.slice(last));
  return { output: parts.join(''), counts };
}

export function describeCounts(counts: Record<Kind, number>): string {
  const pieces = [
    counts.email && s.countEmails(counts.email),
    counts.phone && s.countPhones(counts.phone),
    counts.card && s.countCards(counts.card),
    counts.ip && s.countIps(counts.ip),
    counts.term && s.countTerms(counts.term),
  ].filter((p): p is string => typeof p === 'string');
  return pieces.length === 0 ? s.nothingFound : s.redacted(pieces.join(s.listJoin));
}

export function redactForDisplay(text: string, options: Options) {
  const { output, counts } = redact(text, options);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return {
    output,
    notice: {
      tone: total === 0 ? ('warn' as const) : ('ok' as const),
      text: describeCounts(counts),
    },
  };
}
