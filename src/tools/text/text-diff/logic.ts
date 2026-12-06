import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSegment } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type DiffLevel = 'lines' | 'words' | 'chars';
export type DiffOptions = { level: DiffLevel; ignoreCase: boolean; ignoreWhitespace: boolean };

export type DiffPart = { value: string; added: boolean; removed: boolean };

export type DiffSummary = {
  parts: DiffPart[];
  /** Units (lines, words or characters) that were inserted. */
  added: number;
  removed: number;
  unchanged: number;
  /**
   * True when no part is added or removed. This is not the same as both counts
   * being zero: at word level, spacing and punctuation can change while every
   * word stays.
   */
  identical: boolean;
};

/**
 * How far one comparison may go. The search for the shortest set of edits
 * takes time that grows with the square of the number of differences, so
 * without a stop two long, very different texts would run for minutes.
 */
export type DiffLimits = {
  /** Give up once the search has run this long. */
  timeoutMs: number;
  /** Give up once this many tokens would have to be added or removed. */
  maxEdits: number;
};

export const DIFF_LIMITS: DiffLimits = { timeoutMs: 5000, maxEdits: Infinity };

const TOO_DIFFERENT: Record<DiffLevel, string> = {
  lines: s.tooDifferentLines,
  words: s.tooDifferentWords,
  chars: s.tooDifferentChars,
};

type Granularity = 'word' | 'grapheme';

const segmenters = new Map<Granularity, Intl.Segmenter>();

/** One shared segmenter per granularity, or null where the browser has none. */
function segmenterFor(granularity: Granularity): Intl.Segmenter | null {
  if (typeof Intl === 'undefined' || !('Segmenter' in Intl)) return null;
  let segmenter = segmenters.get(granularity);
  if (!segmenter) {
    segmenter = new Intl.Segmenter(undefined, { granularity });
    segmenters.set(granularity, segmenter);
  }
  return segmenter;
}

/** Splits text into lines, each keeping its own line ending. */
export function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

// For browsers without Intl.Segmenter: a word (letters, digits and their
// combining marks in any script, with inner apostrophes), a line break, a run
// of other spacing, or any other single character.
const WORD_OR_GAP = /[\p{L}\p{M}\p{N}_]+(?:['’][\p{L}\p{M}\p{N}_]+)*|\r?\n|[^\S\r\n]+|[\s\S]/gu;

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * Splits text into words and the spacing and punctuation between them. Joining
 * the tokens gives the text back. The browser's segmenter knows where words
 * end in every script, including those written without spaces; pass `null` to
 * use the simpler built-in rule instead.
 */
export function splitWords(text: string, segmenter = segmenterFor('word')): string[] {
  if (segmenter) return Array.from(segmenter.segment(text), (part) => part.segment);
  return text.match(WORD_OR_GAP) ?? [];
}

/**
 * Splits text into characters as people see them: a flag, a family emoji or a
 * letter with a combining accent is one character, however many code points
 * store it. Without a segmenter (pass `null`) it falls back to code points.
 */
export function splitCharacters(text: string, segmenter = segmenterFor('grapheme')): string[] {
  if (segmenter) return Array.from(segmenter.segment(text), (part) => part.segment);
  return Array.from(text);
}

function collapseSpaces(text: string): string {
  return text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function tokenize(text: string, options: DiffOptions): string[] {
  if (options.level === 'lines') return splitLines(text);
  const source = options.ignoreWhitespace ? collapseSpaces(text) : text;
  return options.level === 'words' ? splitWords(source) : splitCharacters(source);
}

/** Two tokens are equal under the current options when their keys are. */
function tokenKey(token: string, options: DiffOptions): string {
  // Lines are compared as whole units, so their whitespace is ignored here
  // rather than by rewriting the text first.
  const text =
    options.level === 'lines' && options.ignoreWhitespace
      ? token.trim().replace(/\s+/g, ' ')
      : token;
  return options.ignoreCase ? text.toLowerCase() : text;
}

/** The entries of `ids` that also occur on the other side, with their positions. */
function sharedTokens(ids: number[], other: Set<number>): { at: number[]; ids: number[] } {
  const shared: { at: number[]; ids: number[] } = { at: [], ids: [] };
  ids.forEach((id, index) => {
    if (other.has(id)) {
      shared.at.push(index);
      shared.ids.push(id);
    }
  });
  return shared;
}

type Change = { count: number; added: boolean; removed: boolean };

/** Flags the tokens of one side that the diff of the shared tokens kept as matches. */
function matchedTokens(
  length: number,
  sharedAt: number[],
  changes: Change[],
  otherSide: 'added' | 'removed',
): Uint8Array {
  const matched = new Uint8Array(length);
  let cursor = 0;
  for (const change of changes) {
    if (change[otherSide]) continue;
    const run = sharedAt.slice(cursor, cursor + change.count);
    cursor += change.count;
    if (!change.added && !change.removed) for (const index of run) matched[index] = 1;
  }
  return matched;
}

/**
 * Compares two texts. The diff engine is loaded on first use.
 *
 * Throws a `ToolError` when the texts are too different to line up within
 * `limits`.
 */
export async function diffTexts(
  original: string,
  changed: string,
  options: DiffOptions,
  limits: DiffLimits = DIFF_LIMITS,
): Promise<DiffSummary> {
  const { diffArrays } = await import('diff');
  const { level } = options;
  const before = tokenize(original, options);
  const after = tokenize(changed, options);

  // Each distinct token becomes a small number, so its key (trimmed,
  // lowercased) is worked out once and the search compares numbers.
  const numbers = new Map<string, number>();
  const toIds = (tokens: string[]) =>
    tokens.map((token) => {
      const key = tokenKey(token, options);
      let id = numbers.get(key);
      if (id === undefined) {
        id = numbers.size;
        numbers.set(key, id);
      }
      return id;
    });
  const beforeIds = toIds(before);
  const afterIds = toIds(after);

  // A token that occurs on one side only can never be part of a match, so the
  // search runs on the others alone. That keeps the common hard case cheap:
  // long texts in which most lines were rewritten.
  const left = sharedTokens(beforeIds, new Set(afterIds));
  const right = sharedTokens(afterIds, new Set(beforeIds));
  const changes = diffArrays(left.ids, right.ids, {
    timeout: limits.timeoutMs,
    maxEditLength: limits.maxEdits,
  });
  if (!changes) throw new ToolError(TOO_DIFFERENT[level]);

  const keptBefore = matchedTokens(before.length, left.at, changes, 'added');
  const keptAfter = matchedTokens(after.length, right.at, changes, 'removed');

  const parts: DiffPart[] = [];
  const counts = { same: 0, removed: 0, added: 0 };
  const emit = (kind: keyof typeof counts, tokens: string[], from: number, to: number) => {
    if (to <= from) return;
    const run = tokens.slice(from, to);
    parts.push({ value: run.join(''), added: kind === 'added', removed: kind === 'removed' });
    // Spacing and punctuation tokens are part of the text but are not words.
    counts[kind] +=
      level === 'words' ? run.filter((token) => LETTER_OR_DIGIT.test(token)).length : run.length;
  };

  // Matched tokens pair up in order. Whatever sits between two pairs was
  // removed (on the original side) or added (on the changed side).
  let oldAt = 0;
  let newAt = 0;
  while (oldAt < before.length || newAt < after.length) {
    const removedFrom = oldAt;
    while (oldAt < before.length && !keptBefore[oldAt]) oldAt += 1;
    emit('removed', before, removedFrom, oldAt);

    const addedFrom = newAt;
    while (newAt < after.length && !keptAfter[newAt]) newAt += 1;
    emit('added', after, addedFrom, newAt);

    // Where tokens are equal without being identical (case or spacing was
    // ignored), the changed text is the one shown.
    const sameFrom = newAt;
    while (keptBefore[oldAt] && keptAfter[newAt]) {
      oldAt += 1;
      newAt += 1;
    }
    emit('same', after, sameFrom, newAt);
  }

  return {
    parts,
    added: counts.added,
    removed: counts.removed,
    unchanged: counts.same,
    identical: parts.every((part) => !part.added && !part.removed),
  };
}

const CONTEXT_LINES = 3;

type Hunk = {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: string[];
};

/**
 * Groups a line-level diff into the hunks of a unified diff: each run of
 * changes with three unchanged lines around it. Changes with six unchanged
 * lines or fewer between them share a hunk, because their context would touch.
 */
function hunksOf(parts: DiffPart[]): Hunk[] {
  const rows: { sign: ' ' | '-' | '+'; line: string }[] = [];
  const spans: { first: number; last: number }[] = [];
  for (const part of parts) {
    const sign = part.added ? '+' : part.removed ? '-' : ' ';
    for (const line of splitLines(part.value)) {
      if (sign !== ' ') {
        const open = spans.at(-1);
        if (open && rows.length - open.last - 1 <= CONTEXT_LINES * 2) open.last = rows.length;
        else spans.push({ first: rows.length, last: rows.length });
      }
      rows.push({ sign, line });
    }
  }

  const hunks: Hunk[] = [];
  let at = 0;
  let oldLine = 1;
  let newLine = 1;
  for (const span of spans) {
    const from = Math.max(0, span.first - CONTEXT_LINES);
    const to = Math.min(rows.length, span.last + CONTEXT_LINES + 1);
    // Everything between two hunks is unchanged: one line on each side.
    oldLine += from - at;
    newLine += from - at;
    const hunk: Hunk = {
      oldStart: oldLine,
      oldLines: 0,
      newStart: newLine,
      newLines: 0,
      lines: [],
    };
    for (const { sign, line } of rows.slice(from, to)) {
      if (sign !== '+') hunk.oldLines += 1;
      if (sign !== '-') hunk.newLines += 1;
      if (line.endsWith('\n')) hunk.lines.push(sign + line.slice(0, -1));
      // Only the last line of a text can lack a line break, and `patch` needs to be told.
      else hunk.lines.push(sign + line, code`\\ No newline at end of file`);
    }
    oldLine += hunk.oldLines;
    newLine += hunk.newLines;
    at = to;
    hunks.push(hunk);
  }
  return hunks;
}

/**
 * A standard unified diff, suitable for `patch` or a code review, written from
 * the parts of a line-level comparison that ignored nothing. The texts are not
 * compared a second time.
 */
export async function unifiedDiff(parts: DiffPart[]): Promise<string> {
  const { formatPatch } = await import('diff');
  return formatPatch({
    oldFileName: 'original',
    newFileName: 'changed',
    oldHeader: undefined,
    newHeader: undefined,
    hunks: hunksOf(parts),
  });
}

const UNIT: Record<DiffLevel, [string, string]> = {
  lines: ['line', 'lines'],
  words: ['word', 'words'],
  chars: ['character', 'characters'],
};

function units(count: number, level: DiffLevel): string {
  return `${count} ${UNIT[level][count === 1 ? 0 : 1]}`;
}

export function diffReadout(summary: DiffSummary, level: DiffLevel, patch?: string): Readout {
  if (summary.identical) {
    return {
      summary: { tone: 'ok', text: s.theTwoTextsAre },
      sections: [],
    };
  }
  const segments: ReadoutSegment[] = summary.parts.map((part) => ({
    text: part.value,
    ...(part.added ? { tone: 'add' as const } : part.removed ? { tone: 'remove' as const } : {}),
  }));
  // Every changed line or character is a counted unit, so this can only be a
  // word-level comparison whose changes all fall between the words.
  const betweenUnitsOnly = summary.added === 0 && summary.removed === 0;
  return {
    summary: {
      tone: 'info',
      text: betweenUnitsOnly
        ? s.onlySpacingDiffers(UNIT[level][1])
        : s.addedRemovedUnchanged(
            units(summary.added, level),
            units(summary.removed, level),
            units(summary.unchanged, level),
          ),
    },
    sections: [
      { kind: 'segments', title: s.changes, segments, mono: level !== 'words' },
      ...(patch ? [{ kind: 'code' as const, title: s.unifiedDiff, text: patch }] : []),
    ],
  };
}

/**
 * The whole job of the tool in one call, so it can run in a worker: compare,
 * build the patch from the same comparison, and describe the result.
 */
export async function compareTexts(
  original: string,
  changed: string,
  options: DiffOptions,
  limits: DiffLimits = DIFF_LIMITS,
): Promise<Readout> {
  const summary = await diffTexts(original, changed, options, limits);
  // A patch is a literal artifact, so it is only offered for an exact comparison.
  const exact = options.level === 'lines' && !options.ignoreCase && !options.ignoreWhitespace;
  const patch = exact && !summary.identical ? await unifiedDiff(summary.parts) : undefined;
  return diffReadout(summary, options.level, patch);
}
