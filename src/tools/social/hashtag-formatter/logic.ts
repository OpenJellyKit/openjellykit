import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type HashtagResult = {
  tags: string[];
  duplicates: number;
  overLimit: number;
  numbersOnly: number;
};

// Entries are separated by line breaks, commas, semicolons and hash signs.
const ENTRY_SEPARATOR = /[\n\r,;#＃\u2028\u2029]+/u;
// Apostrophes join a word ("don't" becomes "dont"); anything else that is not
// a letter, digit, combining mark or underscore splits words.
const APOSTROPHES = /['’ʼ`]/gu;
// Emoji presentation selectors, joiners and the keycap enclosure are marks
// too, but belong to emoji.
const EMOJI_PARTS = /[\uFE00-\uFE0F\u200D\u20E3\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/gu;
const WORD = /[\p{L}\p{M}\p{N}_]+/gu;
const HAS_LETTER = /\p{L}/u;

function capitalize(word: string): string {
  const first = String.fromCodePoint(word.codePointAt(0) ?? 0);
  return first.toUpperCase() + word.slice(first.length);
}

/** One entry ("summer holiday") to the body of its hashtag ("SummerHoliday"). */
export function hashtagBody(entry: string, letterCase: Options['letterCase']): string {
  const words = entry.replace(APOSTROPHES, '').replace(EMOJI_PARTS, ' ').match(WORD) ?? [];
  if (letterCase === 'camel') return words.map(capitalize).join('');
  const joined = words.join('');
  return letterCase === 'lower' ? joined.toLowerCase() : joined;
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/**
 * Builds unique hashtags. Duplicates are found ignoring letter case, as the
 * platforms do. The limit keeps the first entries in the order they were
 * listed; sorting happens after it.
 */
export function makeHashtags(input: string, options: Options): HashtagResult {
  const seen = new Set<string>();
  const tags: string[] = [];
  let duplicates = 0;
  let numbersOnly = 0;
  for (const entry of input.split(ENTRY_SEPARATOR)) {
    const body = hashtagBody(entry, options.letterCase);
    if (!body) continue;
    if (!HAS_LETTER.test(body)) {
      numbersOnly++;
      continue;
    }
    const key = body.toLowerCase();
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    tags.push(`#${body}`);
  }
  if (tags.length === 0) throw new ToolError(s.noTags);

  const limit = Math.max(0, Math.floor(options.maxCount));
  const kept = limit > 0 ? tags.slice(0, limit) : tags;
  if (options.order === 'alpha') kept.sort(collator.compare);
  if (options.order === 'length') {
    kept.sort((a, b) => Array.from(a).length - Array.from(b).length || collator.compare(a, b));
  }
  return { tags: kept, duplicates, overLimit: tags.length - kept.length, numbersOnly };
}

export function formatHashtags(input: string, options: Options) {
  const result = makeHashtags(input, options);
  const details: string[] = [];
  if (result.duplicates) details.push(s.duplicates(result.duplicates));
  if (result.overLimit) details.push(s.overLimit(result.overLimit));
  if (result.numbersOnly) details.push(s.numbersOnly(result.numbersOnly));
  return {
    output: result.tags.join(options.separator === 'line' ? '\n' : ' '),
    notice: {
      tone: details.length ? ('warn' as const) : ('ok' as const),
      text: s.summary(s.hashtags(result.tags.length), s.joinDetails(details)),
    },
  };
}
