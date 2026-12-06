import { graphemeLength } from '@/engines/post-length';
import { formatNumber } from '@/lib/format';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export const FILLERS = {
  braille: '⠀',
  hangul: 'ㅤ',
  zwsp: '​',
  dot: '.',
} as const satisfies Record<Options['filler'], string>;

export const INSTAGRAM_HASHTAG_LIMIT = 30;
export const INSTAGRAM_CAPTION_LIMIT = 2200;

/**
 * A line that shows nothing: whitespace, or only invisible fillers (including
 * ones this tool added before), or a lone dot. Running the tool twice
 * therefore gives the same result.
 */
const BLANK_LINE = /^[\s⠀ㅤ​‌‍⁠﻿]*\.?[\s⠀ㅤ​‌‍⁠﻿]*$/u;
const HASHTAG_TOKEN = /^#[\p{L}\p{N}\p{M}_]+$/u;
const INLINE_HASHTAG =
  /(^|[^\p{L}\p{N}\p{M}_&#])#[\p{L}\p{N}\p{M}_]*[\p{L}\p{M}_][\p{L}\p{N}\p{M}_]*/gu;
const TOKEN_SEPARATOR = /[\s,]+/u;

export function isBlankLine(line: string): boolean {
  return BLANK_LINE.test(line);
}

/** The hashtags on a line made only of hashtags, or null if anything else is on it. */
function hashtagsOnly(line: string): string[] | null {
  const tokens = line.split(TOKEN_SEPARATOR).filter(Boolean);
  if (tokens.length === 0) return null;
  return tokens.every((token) => HASHTAG_TOKEN.test(token)) ? tokens : null;
}

export function countInlineHashtags(text: string): number {
  return Array.from(text.matchAll(INLINE_HASHTAG)).length;
}

export type CaptionResult = {
  output: string;
  filledLines: number;
  /** Hashtags in the closing block after tidying, or null when it was not tidied. */
  closingTags: number | null;
  duplicatesRemoved: number;
  totalHashtags: number;
  characters: number;
};

export function formatCaption(input: string, options: Options): CaptionResult {
  let lines = input
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/u, ''));

  const firstContent = lines.findIndex((line) => !isBlankLine(line));
  if (firstContent === -1) {
    return {
      output: '',
      filledLines: 0,
      closingTags: null,
      duplicatesRemoved: 0,
      totalHashtags: 0,
      characters: 0,
    };
  }
  let lastContent = lines.length - 1;
  while (isBlankLine(lines[lastContent] ?? '')) lastContent -= 1;
  lines = lines.slice(firstContent, lastContent + 1);

  let closingTags: number | null = null;
  let duplicatesRemoved = 0;
  let closing: string[] = [];
  if (options.tidyHashtags) {
    let blockStart = lines.length;
    const blockLines: string[][] = [];
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const line = lines[index] ?? '';
      if (isBlankLine(line)) continue;
      const tags = hashtagsOnly(line.trim());
      if (!tags) break;
      // Collected bottom-up and reversed once: unshift per line is quadratic on long blocks.
      blockLines.push(tags);
      blockStart = index;
    }
    blockLines.reverse();
    if (blockLines.length > 0) {
      const seen = new Set<string>();
      const kept: string[] = [];
      for (const tag of blockLines.flat()) {
        const key = tag.toLocaleLowerCase();
        if (seen.has(key)) {
          duplicatesRemoved += 1;
          continue;
        }
        seen.add(key);
        kept.push(tag);
      }
      lines = lines.slice(0, blockStart);
      while (lines.length > 0 && isBlankLine(lines.at(-1) ?? '')) lines.pop();
      const gap = lines.length > 0 ? Math.max(0, Math.min(5, Math.round(options.hashtagGap))) : 0;
      closing = [...Array.from({ length: gap }, () => ''), kept.join(' ')];
      closingTags = kept.length;
    }
  }

  const filler = FILLERS[options.filler];
  const out: string[] = [];
  let filledLines = 0;
  let previousBlank = false;
  for (const line of lines) {
    const blank = isBlankLine(line);
    if (blank && options.collapse && previousBlank) continue;
    previousBlank = blank;
    out.push(blank ? filler : line);
    if (blank) filledLines += 1;
  }
  // The gap before the hashtags is asked for explicitly, so it is never collapsed.
  for (const line of closing) {
    out.push(line === '' ? filler : line);
    if (line === '') filledLines += 1;
  }

  const output = out.join('\n');
  return {
    output,
    filledLines,
    closingTags,
    duplicatesRemoved,
    totalHashtags: countInlineHashtags(output),
    characters: graphemeLength(output),
  };
}

export function transform(
  input: string,
  options: Options,
): { output: string; notice?: { tone: Tone; text: string } } {
  const result = formatCaption(input, options);
  if (!result.output) return { output: '' };

  if (result.totalHashtags > INSTAGRAM_HASHTAG_LIMIT) {
    return {
      output: result.output,
      notice: { tone: 'warn', text: s.tooManyHashtags(result.totalHashtags) },
    };
  }
  if (result.characters > INSTAGRAM_CAPTION_LIMIT) {
    return {
      output: result.output,
      notice: { tone: 'warn', text: s.tooLong(formatNumber(result.characters, 0)) },
    };
  }
  return {
    output: result.output,
    notice: {
      tone: 'ok',
      text: s.done(result.filledLines, result.closingTags, result.duplicatesRemoved),
    },
  };
}
