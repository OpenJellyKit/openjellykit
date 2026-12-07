import { scanHashtags } from '@/engines/text-extract';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type Suggestion = {
  /** The words of the tag, as first written in the draft. */
  words: string[];
  count: number;
  score: number;
  /** Position of its first appearance, for stable ordering. */
  first: number;
};

const STOPWORDS = new Set(s.stopwords.split('|'));
const MIN_LETTERS = 3;
const MAX_TAG_CHARS = 30;

// Addresses, e-mails, mentions and existing tags are not keywords. Each is
// replaced by a line break so that words on either side do not pair up.
const NOT_WORDS =
  /(?:https?:\/\/|www\.)\S+|[^\s@]{1,64}@[^\s@]+\.[^\s@]+|[#＃@][\p{L}\p{M}\p{N}_]+/gu;
// Punctuation that ends a phrase. Apostrophes are left alone: they live inside words.
const CLAUSE_BREAK = /[.!?;:,()[\]{}"“”«»…–—|/\\\n\r\t•·]+/u;
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{M}\p{N}]+)*/gu;

function keyOf(word: string): string {
  return word.normalize('NFC').toLowerCase().replace(/'/g, '’');
}

/** Drops an English possessive: "Sam’s" -> "Sam". */
function base(word: string): string {
  return word.replace(/['’][sS]$/u, '');
}

function qualifies(word: string): boolean {
  const key = keyOf(word);
  if (STOPWORDS.has(key)) return false;
  const letters = word.match(/\p{L}/gu)?.length ?? 0;
  return letters >= MIN_LETTERS && Array.from(word).length <= MAX_TAG_CHARS;
}

function isCapitalised(word: string): boolean {
  const first = String.fromCodePoint(word.codePointAt(0) ?? 0);
  return first !== first.toLowerCase();
}

/** Keywords and repeated two-word phrases from a draft, best first. */
export function suggest(
  text: string,
  phrases: boolean,
): { suggestions: Suggestion[]; existing: number } {
  const existingTags = scanHashtags(text, true);
  const existingKeys = new Set(existingTags.map((t) => keyOf(t.key)));
  const cleaned = text.replace(NOT_WORDS, '\n');

  const singles = new Map<string, Suggestion>();
  const pairs = new Map<string, Suggestion>();
  let position = 0;
  for (const clause of cleaned.split(CLAUSE_BREAK)) {
    const words = (clause.match(WORD) ?? []).map(base);
    let previous: string | null = null;
    words.forEach((word, index) => {
      position += 1;
      if (!qualifies(word)) {
        previous = null;
        return;
      }
      const key = keyOf(word);
      const proper = index > 0 && isCapitalised(word) ? 0.5 : 0;
      const entry = singles.get(key);
      if (entry) {
        entry.count += 1;
        entry.score += 1 + proper;
      } else {
        const long = (word.match(/\p{L}/gu)?.length ?? 0) >= 7 ? 0.25 : 0;
        singles.set(key, { words: [word], count: 1, score: 1 + proper + long, first: position });
      }
      if (phrases && previous !== null) {
        const pairKey = `${keyOf(previous)} ${key}`;
        const pair = pairs.get(pairKey);
        if (pair) {
          pair.count += 1;
          pair.score += 1.5;
        } else {
          pairs.set(pairKey, { words: [previous, word], count: 1, score: 1.5, first: position });
        }
      }
      previous = word;
    });
  }

  const candidates: [string, Suggestion][] = [
    ...singles.entries(),
    ...[...pairs.entries()].filter(
      ([, pair]) => pair.count >= 2 && Array.from(pair.words.join('')).length <= MAX_TAG_CHARS,
    ),
  ];
  const suggestions = candidates
    .filter(([key]) => !existingKeys.has(key.replace(' ', '')))
    .map(([, suggestion]) => suggestion)
    .sort((a, b) => b.score - a.score || a.first - b.first);
  return { suggestions, existing: new Set(existingKeys).size };
}

function capitalise(word: string): string {
  const first = String.fromCodePoint(word.codePointAt(0) ?? 0);
  return first.toUpperCase() + word.slice(first.length);
}

/** The tag for a suggestion: "#LeafMould" or "#leafmould". */
export function toTag(suggestion: Suggestion, letterCase: Options['letterCase']): string {
  const body =
    letterCase === 'lower'
      ? suggestion.words.map((w) => w.toLowerCase()).join('')
      : suggestion.words.map(capitalise).join('');
  return `#${body.replace(/['’]/g, '')}`;
}

export function suggestHashtags(
  text: string,
  options: Options,
): { output: string; notice: { tone: 'info'; text: string } } {
  const { suggestions, existing } = suggest(text, options.phrases);
  const limit = Math.min(30, Math.max(1, Math.round(options.maxCount) || 1));
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const suggestion of suggestions) {
    if (tags.length >= limit) break;
    const tag = toTag(suggestion, options.letterCase);
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  if (tags.length === 0) throw new ToolError(s.noKeywords);
  return {
    output: tags.join(options.separator === 'line' ? '\n' : ' '),
    notice: {
      tone: 'info',
      text: existing > 0 ? s.madeWithExisting(tags.length, existing) : s.made(tags.length),
    },
  };
}
