import { graphemes, measure, X_LINK_LENGTH, type Counting } from '@/engines/post-length';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Tone } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type SplitOptions = Pick<
  Options,
  'platform' | 'customLimit' | 'breakAt' | 'numbering' | 'numberStyle'
>;

export const MIN_LIMIT = 40;
export const MAX_LIMIT = 5000;

export function platformRule(options: Pick<Options, 'platform' | 'customLimit'>): {
  limit: number;
  counting: Counting;
} {
  switch (options.platform) {
    case 'x':
      return { limit: 280, counting: 'x' };
    case 'threads':
      return { limit: 500, counting: 'graphemes' };
    case 'bluesky':
      return { limit: 300, counting: 'graphemes' };
    case 'custom':
      return { limit: Math.round(options.customLimit), counting: 'graphemes' };
  }
}

type Level = 'sentence' | 'space' | 'word' | 'grapheme';

const SENTENCE_LEVELS: readonly Level[] = ['sentence', 'space', 'word', 'grapheme'];
const WORD_LEVELS: readonly Level[] = ['space', 'word', 'grapheme'];

const ENDS_WITH_SPACE = /\s$/u;
const CJK_TERMINATOR = /[。！？]$/u;

function segment(text: string, granularity: 'sentence' | 'word'): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return Array.from(
      new Intl.Segmenter(undefined, { granularity }).segment(text),
      (part) => part.segment,
    );
  }
  return granularity === 'sentence'
    ? (text.match(/[^.!?。！？]+[.!?。！？]*\s*|[.!?。！？]+\s*/gu) ?? [text])
    : (text.match(/\s+|\S+/gu) ?? [text]);
}

/**
 * Sentences as a person would break them. The segmenter also breaks inside a
 * run with no space (after the "?" of a link's query string), which would cut
 * a link in two, so such pieces are joined back unless the break follows a CJK
 * full stop, where no space is expected.
 */
function sentences(text: string): string[] {
  const out: string[] = [];
  for (const piece of segment(text, 'sentence')) {
    const previous = out.at(-1);
    if (
      previous !== undefined &&
      !ENDS_WITH_SPACE.test(previous) &&
      !CJK_TERMINATOR.test(previous)
    ) {
      out[out.length - 1] = previous + piece;
    } else {
      out.push(piece);
    }
  }
  return out;
}

function unitsAt(text: string, level: Level): string[] {
  switch (level) {
    case 'sentence':
      return sentences(text);
    case 'space':
      return text.match(/\s+|\S+\s*/gu) ?? [];
    case 'word':
      return segment(text, 'word');
    case 'grapheme':
      return graphemes(text);
  }
}

/**
 * Packs text into pieces no longer than `budget`, keeping the largest units
 * whole that fit. Running lengths are added up per unit (units meet at
 * grapheme boundaries and never inside a link), and checked exactly before a
 * piece is closed.
 */
function pack(
  text: string,
  budget: number,
  counting: Counting,
  levels: readonly Level[],
): string[] {
  const [level, ...finer] = levels;
  if (!level) return [text];
  const pieces: string[] = [];
  let current = '';
  let currentLength = 0;

  const close = () => {
    const trimmed = current.trim();
    if (trimmed) pieces.push(trimmed);
    current = '';
    currentLength = 0;
  };

  for (const unit of unitsAt(text, level)) {
    const unitLength = measure(unit, counting);
    if (currentLength + unitLength <= budget) {
      current += unit;
      currentLength += unitLength;
      continue;
    }
    // Over only because of trailing whitespace, which closing the piece trims.
    if (measure((current + unit).trim(), counting) <= budget) {
      current += unit;
      currentLength = measure(current, counting);
      continue;
    }
    close();
    const start = unit.trimStart();
    if (measure(start.trimEnd(), counting) <= budget) {
      current = start;
      currentLength = measure(start, counting);
      continue;
    }
    const parts = pack(start, budget, counting, finer);
    const last = parts.pop() ?? '';
    pieces.push(...parts);
    // Keep the space that separated this unit from the next one.
    current = last + start.slice(start.trimEnd().length);
    currentLength = measure(current, counting);
  }
  close();
  return pieces;
}

function label(index: number, total: number, style: Options['numberStyle']): string {
  return style === 'paren' ? s.numberParen(index, total) : s.numberSlash(index, total);
}

function withNumber(post: string, index: number, total: number, options: SplitOptions): string {
  if (options.numbering === 'none') return post;
  const tag = label(index, total, options.numberStyle);
  return options.numbering === 'start' ? code`${tag} ${post}` : code`${post} ${tag}`;
}

export type SplitResult = { posts: string[]; limit: number; split: boolean; length: number };

export function splitThread(input: string, options: SplitOptions): SplitResult {
  const { limit, counting } = platformRule(options);
  if (!Number.isFinite(limit) || limit < MIN_LIMIT) throw new ToolError(s.limitTooSmall(limit));
  const cappedLimit = Math.min(limit, MAX_LIMIT);
  const text = input.replace(/\r\n?/gu, '\n').trim();
  if (!text) return { posts: [], limit: cappedLimit, split: false, length: 0 };

  const length = measure(text, counting);
  if (length <= cappedLimit) return { posts: [text], limit: cappedLimit, split: false, length };

  const levels = options.breakAt === 'word' ? WORD_LEVELS : SENTENCE_LEVELS;
  // Room for the widest number, so that every post fits once numbered. Grow the
  // assumed number of digits until the thread is short enough for it.
  for (let digits = 1; digits <= 6; digits += 1) {
    const widest = 10 ** digits - 1;
    const reserve =
      options.numbering === 'none'
        ? 0
        : measure(code` ${label(widest, widest, options.numberStyle)}`, counting);
    const budget = cappedLimit - reserve;
    // A link counts 23 on X and must never be cut, so keep room for one.
    if (budget < X_LINK_LENGTH + 1) throw new ToolError(s.limitTooSmall(cappedLimit));
    const posts = pack(text, budget, counting, levels);
    if (posts.length <= widest) {
      return {
        posts: posts.map((post, index) => withNumber(post, index + 1, posts.length, options)),
        limit: cappedLimit,
        split: true,
        length,
      };
    }
  }
  /* c8 ignore next */
  throw new ToolError(s.limitTooSmall(cappedLimit));
}

const DIVIDERS = { rule: code`\n\n---\n\n`, blank: code`\n\n\n` } as const;

export function transform(
  input: string,
  options: Options,
): { output: string; notice?: { tone: Tone; text: string } } {
  const result = splitThread(input, options);
  if (result.posts.length === 0) return { output: '' };
  return {
    output: result.posts.join(DIVIDERS[options.divider]),
    notice: result.split
      ? { tone: 'info', text: s.splitInto(result.posts.length, result.limit) }
      : { tone: 'ok', text: s.fitsInOne(result.length, result.limit) },
  };
}
