import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/**
 * Syntax rules after RFC 5321 (lengths, dot-atom local part) and RFC 6531
 * (letters from any script). Quoted local parts and IP-address domains are
 * valid on paper but almost never belong in a mailing list, and many sending
 * services refuse them, so they are rejected. Every pattern here is a single
 * character class, so no input can make them slow.
 */
const MAX_LOCAL_BYTES = 64;
const MAX_ADDRESS_BYTES = 254;
const MAX_DOMAIN_BYTES = 253;
const MAX_LABEL_BYTES = 63;
const ATOM = /^[\p{L}\p{N}\p{M}!#$%&'*+/=?^_`{|}~-]+$/u;
const LABEL_CHARS = /^[\p{L}\p{N}\p{M}-]+$/u;
const TOP_LEVEL = /^(?:\p{L}[\p{L}\p{M}]+|xn--[a-z0-9-]+)$/u;
/** Pasted by accident: zero-width space and joiners, word joiner, byte order mark. */
const INVISIBLE = /[​-‍⁠﻿]/gu;
const ENTRY_BREAK = /[\n\r,;]+/u;
const NAMED = /<([^<>]*)>$/u;
const OPENERS = new Set(['"', "'", '(', '[', '{', '<']);
/** Closing quotes and brackets, and full stops: an entry ending a sentence. */
const CLOSERS = new Set(['"', "'", ')', ']', '}', '>', '.']);

// Loops rather than /x+$/, which takes quadratic time on a long run of x not at the end.
function stripStart(text: string, chars: ReadonlySet<string>): string {
  let start = 0;
  while (start < text.length && chars.has(text[start]!)) start += 1;
  return text.slice(start);
}

function stripEnd(text: string, chars: ReadonlySet<string>): string {
  let end = text.length;
  while (end > 0 && chars.has(text[end - 1]!)) end -= 1;
  return text.slice(0, end);
}

const encoder = new TextEncoder();
const bytes = (text: string) => encoder.encode(text).length;

export type Address = { local: string; domain: string };

/** The parts of a candidate if, and only if, it is a usable address. */
export function parseAddress(candidate: string): Address | null {
  if (bytes(candidate) > MAX_ADDRESS_BYTES) return null;
  const at = candidate.lastIndexOf('@');
  if (at <= 0 || at === candidate.length - 1) return null;
  const local = candidate.slice(0, at);
  const domain = candidate.slice(at + 1);
  if (bytes(local) > MAX_LOCAL_BYTES || bytes(domain) > MAX_DOMAIN_BYTES) return null;
  // An empty atom is a leading, trailing or doubled dot; a second @ fails ATOM.
  if (!local.split('.').every((atom) => ATOM.test(atom))) return null;
  const labels = domain.toLowerCase().split('.');
  if (labels.length < 2) return null;
  for (const label of labels) {
    if (!LABEL_CHARS.test(label) || bytes(label) > MAX_LABEL_BYTES) return null;
    if (label.startsWith('-') || label.endsWith('-')) return null;
  }
  if (!TOP_LEVEL.test(labels[labels.length - 1]!)) return null;
  return { local, domain };
}

/**
 * Breaks the pasted list into candidates. Entries end at line breaks, commas
 * and semicolons. "Name <address>" keeps only the address; a mailto: prefix,
 * surrounding quotes and brackets and a final full stop are dropped; what
 * still has spaces in it is split on them.
 */
export function splitEntries(input: string): string[] {
  const entries: string[] = [];
  for (const piece of input.replace(INVISIBLE, '').split(ENTRY_BREAK)) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    const named = NAMED.exec(trimmed);
    const words = named ? [named[1]!.trim()] : trimmed.split(/\s+/u);
    for (const word of words) {
      const entry = stripEnd(stripStart(word.replace(/^mailto:/iu, ''), OPENERS), CLOSERS);
      if (entry) entries.push(entry.normalize('NFC'));
    }
  }
  return entries;
}

export type Cleaned = {
  /** Valid addresses, cased as chosen, each once, in the chosen order. */
  kept: string[];
  /** Valid entries dropped because an earlier entry was the same address. */
  duplicates: number;
  /** Entries that are not an address, as found, each listed once. */
  rejected: string[];
  /** Every rejected entry, repeats included. */
  rejectedCount: number;
};

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const compare = (a: string, b: string) => collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);

export function cleanList(
  input: string,
  letterCase: Options['letterCase'],
  order: Options['order'],
): Cleaned {
  const seen = new Map<string, Address>();
  const rejected = new Set<string>();
  let valid = 0;
  let rejectedCount = 0;
  for (const entry of splitEntries(input)) {
    const parsed = parseAddress(entry);
    if (!parsed) {
      rejectedCount += 1;
      rejected.add(entry);
      continue;
    }
    valid += 1;
    // Mail providers treat the part before the @ without regard to case, so duplicates do too.
    const key = `${parsed.local.toLowerCase()}@${parsed.domain.toLowerCase()}`;
    if (seen.has(key)) continue;
    const local = letterCase === 'all' ? parsed.local.toLowerCase() : parsed.local;
    const domain = letterCase === 'keep' ? parsed.domain : parsed.domain.toLowerCase();
    seen.set(key, { local, domain });
  }
  const addresses = [...seen.values()];
  if (order === 'domain') {
    addresses.sort(
      (a, b) =>
        compare(a.domain.toLowerCase(), b.domain.toLowerCase()) || compare(a.local, b.local),
    );
  } else if (order === 'address') {
    addresses.sort((a, b) => compare(`${a.local}@${a.domain}`, `${b.local}@${b.domain}`));
  }
  return {
    kept: addresses.map((a) => `${a.local}@${a.domain}`),
    duplicates: valid - addresses.length,
    rejected: [...rejected],
    rejectedCount,
  };
}

const SEPARATORS: Record<Options['separator'], string> = {
  line: '\n',
  comma: ', ',
  semicolon: '; ',
};

export type Result = { output: string; notice: { tone: Tone; text: string } };

export function transform(input: string, options: Options): Result {
  const result = cleanList(input, options.letterCase, options.order);
  if (options.show === 'rejected') {
    if (result.rejected.length === 0) {
      return { output: '', notice: { tone: 'ok', text: s.noneRejected } };
    }
    return {
      output: result.rejected.join('\n'),
      notice: { tone: 'warn', text: s.rejectedSummary(result.rejectedCount) },
    };
  }
  if (result.kept.length === 0) {
    return { output: '', notice: { tone: 'warn', text: s.nothingValid(result.rejectedCount) } };
  }
  return {
    output: result.kept.join(SEPARATORS[options.separator]),
    notice: {
      tone: 'info',
      text: s.summary(result.kept.length, result.duplicates, result.rejectedCount),
    },
  };
}
