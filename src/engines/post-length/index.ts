/**
 * How long a social post is, measured the way the networks measure it.
 *
 * X weighs characters: most Latin, Greek, Cyrillic and similar scripts count
 * once, everything else (CJK, most emoji, symbols) counts twice, and every
 * link counts as 23 whatever its real length. Most other networks count the
 * characters a reader sees (grapheme clusters).
 */

export type Counting = 'x' | 'graphemes';

/** Characters a link counts as on X, whatever its real length. */
export const X_LINK_LENGTH = 23;

/** Code point ranges X counts as one character. Everything else counts as two. */
const X_LIGHT_RANGES: readonly (readonly [number, number])[] = [
  [0x0000, 0x10ff],
  [0x2000, 0x200d],
  [0x2010, 0x201f],
  [0x2032, 0x2037],
];

const COMMON_TLDS = [
  'com',
  'org',
  'net',
  'edu',
  'gov',
  'io',
  'co',
  'ai',
  'app',
  'dev',
  'me',
  'info',
  'biz',
  'ly',
  'tv',
  'gg',
  'xyz',
  'uk',
  'us',
  'ca',
  'au',
  'de',
  'fr',
  'es',
  'it',
  'nl',
  'jp',
  'in',
  'br',
  'eu',
] as const;

/**
 * Links as X recognises most of them: anything starting with a scheme or
 * `www.`, and bare domains ending in a common top-level domain. Trailing
 * punctuation that usually ends a sentence is not part of the link.
 */
// The leading group stands in for a lookbehind, which older Safari cannot parse.
const LINK_PATTERN = new RegExp(
  String.raw`(^|[^\w@.\/-])((?:https?:\/\/|www\.)[^\s<>"]+|(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:` +
    COMMON_TLDS.join('|') +
    String.raw`)(?![\w-])(?:\/[^\s<>"]*)?)`,
  'giu',
);

const TRAILING_PUNCTUATION = /[.,!?;:'")\]}]$/u;

const countOf = (text: string, char: string) => text.split(char).length - 1;

/** Drops sentence punctuation from the end, but keeps a ")" that closes a "(" in the link. */
function trimLink(raw: string): string {
  const opens = countOf(raw, '(');
  let closes = countOf(raw, ')');
  let end = raw.length;
  while (end > 0 && TRAILING_PUNCTUATION.test(raw[end - 1] ?? '')) {
    if (raw[end - 1] === ')') {
      if (opens >= closes) break;
      closes -= 1;
    }
    end -= 1;
  }
  return raw.slice(0, end);
}

export type LinkSpan = { start: number; end: number; text: string };

/** Where the links are in a text, as UTF-16 offsets. */
export function findLinks(text: string): LinkSpan[] {
  const spans: LinkSpan[] = [];
  for (const match of text.matchAll(LINK_PATTERN)) {
    const prefix = match[1] ?? '';
    const raw = match[2] ?? '';
    const trimmed = trimLink(raw);
    if (!trimmed.includes('.')) continue;
    const start = match.index + prefix.length;
    spans.push({ start, end: start + trimmed.length, text: trimmed });
  }
  return spans;
}

let graphemeSegmenter: Intl.Segmenter | null | undefined;

function segmenter(): Intl.Segmenter | null {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return graphemeSegmenter;
}

/** Splits text into grapheme clusters (code points where the browser cannot segment). */
export function graphemes(text: string): string[] {
  const seg = segmenter();
  if (!seg) return [...text];
  const out: string[] = [];
  for (const part of seg.segment(text)) out.push(part.segment);
  return out;
}

/** Characters as a reader counts them. */
export function graphemeLength(text: string): number {
  if (!text) return 0;
  const seg = segmenter();
  if (!seg) return [...text].length;
  let count = 0;
  for (const _ of seg.segment(text)) count += 1;
  return count;
}

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const REGIONAL_INDICATOR = /\p{Regional_Indicator}/u;

/** An emoji as X counts it: one emoji sequence weighs two, however many code points it has. */
function isEmojiCluster(cluster: string): boolean {
  if (REGIONAL_INDICATOR.test(cluster)) return true;
  if (cluster.includes('\u{FE0F}') || cluster.includes('\u{200D}') || cluster.includes('\u{20E3}'))
    return true;
  for (const char of cluster) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0x1f000 && PICTOGRAPHIC.test(char)) return true;
  }
  return false;
}

function codePointWeight(code: number): number {
  for (const [low, high] of X_LIGHT_RANGES) {
    if (code >= low && code <= high) return 1;
  }
  return 2;
}

function weighPlainText(text: string): number {
  let total = 0;
  for (const cluster of graphemes(text)) {
    if (isEmojiCluster(cluster)) {
      total += 2;
      continue;
    }
    for (const char of cluster) total += codePointWeight(char.codePointAt(0) ?? 0);
  }
  return total;
}

export type XLength = {
  /** The length X shows against its 280 limit. */
  length: number;
  /** How many links were each counted as 23. */
  links: number;
};

/** The length of a post as X counts it. */
export function xLength(text: string): XLength {
  const normalized = text.normalize('NFC');
  const links = findLinks(normalized);
  let total = 0;
  let cursor = 0;
  for (const link of links) {
    total += weighPlainText(normalized.slice(cursor, link.start)) + X_LINK_LENGTH;
    cursor = link.end;
  }
  total += weighPlainText(normalized.slice(cursor));
  return { length: total, links: links.length };
}

/** The length of a post under the given way of counting. */
export function measure(text: string, counting: Counting): number {
  return counting === 'x' ? xLength(text).length : graphemeLength(text);
}
