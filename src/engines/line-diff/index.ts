/**
 * Line-diff engine: compares two texts line by line and pairs the changed
 * lines up, with the characters that differ marked inside each pair.
 *
 * The result is a list of rows that a side-by-side or an inline view can draw
 * directly. Used by the diff checker, and meant for any comparison tool whose
 * inputs can be reduced to text (formatted JSON, Markdown, code).
 *
 * Characters are user-perceived characters (grapheme clusters), so an emoji
 * or an accented letter is never cut in half by a highlight.
 */
import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { s } from './strings';

export type LineDiffOptions = {
  /** Treat upper and lower case as the same. */
  ignoreCase: boolean;
  /** Treat runs of whitespace as one space, and ignore it at the start and end of lines. */
  ignoreWhitespace: boolean;
  /** Give up on line-level diffing after this long. Default 5000 ms. */
  timeoutMs?: number;
  /**
   * Total time budget, in milliseconds, for intra-line character diffing across all hunks.
   * Once exhausted, remaining changed pairs fall back to whole-line highlight spans.
   * Default 250 ms.
   */
  charDiffBudgetMs?: number;
  /**
   * Maximum number of removed or added lines per side in a hunk to run similarity-based pairing
   * on. Larger hunks fall back to positional pairing. Default 64.
   */
  maxPairLines?: number;
};

export type Segment = { text: string; changed: boolean };

/** Line numbers are 1-based. */
export type DiffRow =
  | { kind: 'same'; left: number; right: number; leftText: string; rightText: string }
  | { kind: 'change'; left: number; right: number; before: Segment[]; after: Segment[] }
  | { kind: 'remove'; left: number; text: string }
  | { kind: 'add'; right: number; text: string };

export type LineDiff = {
  rows: DiffRow[];
  /** Lines only in the changed text. */
  added: number;
  /** Lines only in the original text. */
  removed: number;
  /** Lines present in both, edited. */
  changed: number;
};

/** Longest trimmed change region, in graphemes, that is compared character by character. */
export const MAX_CHAR_DIFF = 2000;
/** Default global time budget for intra-line character diffing across one diff run. */
export const DEFAULT_CHAR_DIFF_BUDGET_MS = 250;
/** Default maximum lines per side in a hunk for similarity-based DP pairing. */
export const DEFAULT_MAX_PAIR_LINES = 64;

const MAX_BOUNDARY_SCAN = 2048;
const MAX_SIMILARITY_CHARS = 512;
const MIN_PAIR_SIMILARITY = 0.35;

const loadDiff = lazyLib(() => import('diff'));

/** Splits on any line ending. A final line ending does not start an empty line. */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

let segmenter: Intl.Segmenter | null | undefined;

function getSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  return segmenter;
}

/** Grapheme clusters where the browser can find them, code points otherwise. */
export function graphemes(text: string): string[] {
  const seg = getSegmenter();
  if (!seg) return Array.from(text);
  return Array.from(seg.segment(text), (part) => part.segment);
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function lineKey(line: string, options: LineDiffOptions): string {
  let key = options.ignoreWhitespace ? line.replace(/\s+/g, ' ').trim() : line;
  if (options.ignoreCase) key = key.toLowerCase();
  return key;
}

function pushSegment(segments: Segment[], text: string, changed: boolean): void {
  if (text === '') return;
  const last = segments[segments.length - 1];
  if (last && last.changed === changed) last.text += text;
  else segments.push({ text, changed });
}

function wholeSegments(before: string, after: string): { before: Segment[]; after: Segment[] } {
  return {
    before: before === '' ? [] : [{ text: before, changed: true }],
    after: after === '' ? [] : [{ text: after, changed: true }],
  };
}

/**
 * Matches two UTF-16 code units. When `ignoreCase` is true, folds ASCII letters only so
 * UTF-16 lengths and non-ASCII case mappings are left to grapheme-level comparison.
 */
function codesMatch(a: number, b: number, ignoreCase: boolean): boolean {
  if (a === b) return true;
  if (!ignoreCase) return false;
  const lower = a | 32;
  return lower === (b | 32) && lower >= 97 && lower <= 122;
}

/**
 * Characters that never participate in multi-code-unit grapheme clusters on either side
 * (aside from CRLF, which `isSafeBoundary` excludes explicitly).
 */
function isSafeStandalone(code: number): boolean {
  return code < 0x80 || (code >= 0x4e00 && code <= 0x9fff);
}

/** True when `index` is guaranteed by UAX #29 to sit on a grapheme cluster boundary. */
function isSafeBoundary(text: string, index: number): boolean {
  if (index <= 0 || index >= text.length) return true;
  const prev = text.charCodeAt(index - 1);
  const next = text.charCodeAt(index);
  return isSafeStandalone(prev) && isSafeStandalone(next) && !(prev === 0x0d && next === 0x0a);
}

/** Collects every grapheme boundary index inside `[start, end]`, assuming both endpoints are boundaries. */
function collectBoundaries(text: string, start: number, end: number): Set<number> {
  const out = new Set<number>();
  out.add(start);
  out.add(end);
  const seg = getSegmenter();
  if (seg) {
    for (const part of seg.segment(text.slice(start, end))) {
      out.add(start + part.index);
    }
    return out;
  }
  for (let i = start; i < end; i++) {
    out.add(i);
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < end) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
    }
  }
  return out;
}

/** Backs `rawPrefix` off to the largest index that is a grapheme boundary in both strings. */
function alignPrefixBoundary(before: string, after: string, rawPrefix: number): number {
  if (rawPrefix <= 0) return 0;
  if (isSafeBoundary(before, rawPrefix) && isSafeBoundary(after, rawPrefix)) return rawPrefix;

  let start = rawPrefix;
  while (start > 0 && rawPrefix - start < MAX_BOUNDARY_SCAN) {
    start--;
    if (isSafeBoundary(before, start) && isSafeBoundary(after, start)) break;
  }
  if (start > 0 && !(isSafeBoundary(before, start) && isSafeBoundary(after, start))) {
    return 0;
  }

  let endBefore = rawPrefix;
  while (endBefore < before.length && endBefore - rawPrefix < MAX_BOUNDARY_SCAN) {
    if (isSafeBoundary(before, endBefore)) break;
    endBefore++;
  }
  if (endBefore < before.length && !isSafeBoundary(before, endBefore)) {
    return start;
  }

  let endAfter = rawPrefix;
  while (endAfter < after.length && endAfter - rawPrefix < MAX_BOUNDARY_SCAN) {
    if (isSafeBoundary(after, endAfter)) break;
    endAfter++;
  }
  if (endAfter < after.length && !isSafeBoundary(after, endAfter)) {
    return start;
  }

  const boundsBefore = collectBoundaries(before, start, endBefore);
  const boundsAfter = collectBoundaries(after, start, endAfter);
  let best = start;
  for (const pos of boundsBefore) {
    if (pos <= rawPrefix && pos > best && boundsAfter.has(pos)) {
      best = pos;
    }
  }
  return best;
}

/** Backs `rawSuffix` off to the largest length whose start is a grapheme boundary in both strings. */
function alignSuffixBoundary(
  before: string,
  after: string,
  prefix: number,
  rawSuffix: number,
): number {
  if (rawSuffix <= 0) return 0;
  const beforePos = before.length - rawSuffix;
  const afterPos = after.length - rawSuffix;
  if (
    (beforePos === prefix || isSafeBoundary(before, beforePos)) &&
    (afterPos === prefix || isSafeBoundary(after, afterPos))
  ) {
    return rawSuffix;
  }

  let startBefore = beforePos;
  while (startBefore > prefix && beforePos - startBefore < MAX_BOUNDARY_SCAN) {
    startBefore--;
    if (startBefore === prefix || isSafeBoundary(before, startBefore)) break;
  }
  if (startBefore > prefix && !isSafeBoundary(before, startBefore)) return 0;

  let endBefore = beforePos;
  while (endBefore < before.length && endBefore - beforePos < MAX_BOUNDARY_SCAN) {
    if (isSafeBoundary(before, endBefore)) break;
    endBefore++;
  }
  if (endBefore < before.length && !isSafeBoundary(before, endBefore)) return 0;

  let startAfter = afterPos;
  while (startAfter > prefix && afterPos - startAfter < MAX_BOUNDARY_SCAN) {
    startAfter--;
    if (startAfter === prefix || isSafeBoundary(after, startAfter)) break;
  }
  if (startAfter > prefix && !isSafeBoundary(after, startAfter)) return 0;

  let endAfter = afterPos;
  while (endAfter < after.length && endAfter - afterPos < MAX_BOUNDARY_SCAN) {
    if (isSafeBoundary(after, endAfter)) break;
    endAfter++;
  }
  if (endAfter < after.length && !isSafeBoundary(after, endAfter)) return 0;

  const boundsBefore = collectBoundaries(before, startBefore, endBefore);
  const boundsAfter = collectBoundaries(after, startAfter, endAfter);
  const suffixAfter = new Set<number>();
  for (const pos of boundsAfter) {
    const len = after.length - pos;
    if (len <= rawSuffix) suffixAfter.add(len);
  }
  let best = 0;
  for (const pos of boundsBefore) {
    const len = before.length - pos;
    if (len <= rawSuffix && len > best && suffixAfter.has(len)) {
      best = len;
    }
  }
  return best;
}

/**
 * Finds the longest common UTF-16 prefix and non-overlapping suffix of `before` and `after`
 * without ever splitting a surrogate pair, combining mark, or ZWJ emoji sequence.
 */
function trimCommonAffixes(
  before: string,
  after: string,
  ignoreCase: boolean,
): { prefix: number; suffix: number } {
  const minLen = Math.min(before.length, after.length);
  let rawPrefix = 0;
  while (
    rawPrefix < minLen &&
    codesMatch(before.charCodeAt(rawPrefix), after.charCodeAt(rawPrefix), ignoreCase)
  ) {
    rawPrefix++;
  }
  const prefix = alignPrefixBoundary(before, after, rawPrefix);

  const remaining = minLen - prefix;
  let rawSuffix = 0;
  while (
    rawSuffix < remaining &&
    codesMatch(
      before.charCodeAt(before.length - 1 - rawSuffix),
      after.charCodeAt(after.length - 1 - rawSuffix),
      ignoreCase,
    )
  ) {
    rawSuffix++;
  }
  const suffix = alignSuffixBoundary(before, after, prefix, rawSuffix);
  return { prefix, suffix };
}

function isScatteredRewrite(
  before: string,
  after: string,
  prefix: number,
  suffix: number,
  midCommonGraphemes: number,
  midCommonUnits: number,
  midLenA: number | null,
  midLenB: number | null,
): boolean {
  if (prefix === 0 && suffix === 0) {
    const maxMid = Math.max(midLenA ?? 0, midLenB ?? 0);
    return midCommonGraphemes < 0.3 * maxMid && maxMid > 8;
  }
  const maxUnits = Math.max(before.length, after.length);
  if (maxUnits <= 8) return false;
  const commonUnits = prefix + suffix + midCommonUnits;
  if (commonUnits >= 0.3 * maxUnits) return false;
  // On short lines containing multi-unit emojis, confirm with exact grapheme counts so a
  // single ZWJ emoji does not falsely inflate length past the 8-grapheme threshold.
  if (maxUnits <= 128) {
    const affixGraphemes =
      (prefix > 0 ? graphemes(before.slice(0, prefix)).length : 0) +
      (suffix > 0 ? graphemes(before.slice(before.length - suffix)).length : 0);
    const lenA = midLenA ?? graphemes(before.slice(prefix, before.length - suffix)).length;
    const lenB = midLenB ?? graphemes(after.slice(prefix, after.length - suffix)).length;
    const totalCommon = affixGraphemes + midCommonGraphemes;
    const totalMax = affixGraphemes + Math.max(lenA, lenB);
    return totalCommon < 0.3 * totalMax && totalMax > 8;
  }
  return true;
}

function affixHighlightedSegments(
  before: string,
  after: string,
  prefix: number,
  suffix: number,
): { before: Segment[]; after: Segment[] } {
  const left: Segment[] = [];
  const right: Segment[] = [];
  const prefixBefore = before.slice(0, prefix);
  const prefixAfter = after.slice(0, prefix);
  const midBefore = before.slice(prefix, before.length - suffix);
  const midAfter = after.slice(prefix, after.length - suffix);
  const suffixBefore = suffix > 0 ? before.slice(before.length - suffix) : '';
  const suffixAfter = suffix > 0 ? after.slice(after.length - suffix) : '';
  pushSegment(left, prefixBefore, false);
  pushSegment(right, prefixAfter, false);
  pushSegment(left, midBefore, true);
  pushSegment(right, midAfter, true);
  pushSegment(left, suffixBefore, false);
  pushSegment(right, suffixAfter, false);
  return { before: left, after: right };
}

type DiffArrays = Awaited<ReturnType<typeof loadDiff>>['diffArrays'];

type CharDiffBudget = {
  limitMs: number;
  usedMs: number;
};

/** Marks the characters that differ between two lines. */
function pairSegments(
  diffArrays: DiffArrays,
  before: string,
  after: string,
  options: LineDiffOptions,
  budget: CharDiffBudget,
): { before: Segment[]; after: Segment[] } {
  if (before === '' || after === '') return wholeSegments(before, after);
  const remainingMs = budget.limitMs - budget.usedMs;
  if (!(remainingMs > 0)) return wholeSegments(before, after);

  const started = nowMs();
  try {
    const { prefix, suffix } = trimCommonAffixes(before, after, options.ignoreCase);
    const midBefore = before.slice(prefix, before.length - suffix);
    const midAfter = after.slice(prefix, after.length - suffix);

    // Pure insertion, pure deletion, or identical lines after trimming common affixes.
    if (midBefore === '' || midAfter === '') {
      if (isScatteredRewrite(before, after, prefix, suffix, 0, 0, null, null)) {
        return wholeSegments(before, after);
      }
      return affixHighlightedSegments(before, after, prefix, suffix);
    }

    const fallbackSpan = () => {
      if (prefix + suffix === 0) return wholeSegments(before, after);
      const maxUnits = Math.max(before.length, after.length);
      if (prefix + suffix < 0.3 * maxUnits && maxUnits > 8) {
        return wholeSegments(before, after);
      }
      return affixHighlightedSegments(before, after, prefix, suffix);
    };

    // Guard against allocating huge grapheme arrays for massive unshared middles.
    if (midBefore.length > MAX_CHAR_DIFF * 8 || midAfter.length > MAX_CHAR_DIFF * 8) {
      return fallbackSpan();
    }

    const a = graphemes(midBefore);
    const b = graphemes(midAfter);
    if (a.length > MAX_CHAR_DIFF || b.length > MAX_CHAR_DIFF) {
      return fallbackSpan();
    }

    const changes = diffArrays(a, b, {
      timeout: Math.max(1, Math.min(200, Math.ceil(remainingMs))),
      comparator: options.ignoreCase
        ? (x: string, y: string) => x.toLowerCase() === y.toLowerCase()
        : undefined,
    });
    if (!changes) return fallbackSpan();

    const left: Segment[] = [];
    const right: Segment[] = [];
    pushSegment(left, before.slice(0, prefix), false);
    pushSegment(right, after.slice(0, prefix), false);

    let i = 0;
    let j = 0;
    let midCommonGraphemes = 0;
    let midCommonUnits = 0;
    for (const change of changes) {
      const count = change.count ?? change.value.length;
      if (change.added) {
        pushSegment(right, b.slice(j, j + count).join(''), true);
        j += count;
      } else if (change.removed) {
        pushSegment(left, a.slice(i, i + count).join(''), true);
        i += count;
      } else {
        const leftText = a.slice(i, i + count).join('');
        const rightText = b.slice(j, j + count).join('');
        pushSegment(left, leftText, false);
        pushSegment(right, rightText, false);
        i += count;
        j += count;
        midCommonGraphemes += count;
        midCommonUnits += Math.max(leftText.length, rightText.length);
      }
    }

    if (suffix > 0) {
      pushSegment(left, before.slice(before.length - suffix), false);
      pushSegment(right, after.slice(after.length - suffix), false);
    }

    // Highlights scattered over a line that was rewritten are harder to read
    // than the line marked as a whole.
    if (
      isScatteredRewrite(
        before,
        after,
        prefix,
        suffix,
        midCommonGraphemes,
        midCommonUnits,
        a.length,
        b.length,
      )
    ) {
      return wholeSegments(before, after);
    }
    return { before: left, after: right };
  } finally {
    budget.usedMs += Math.max(0, nowMs() - started);
  }
}

type SimilarityKey = {
  text: string;
  bigrams: Uint32Array;
};

function makeSimilarityKey(line: string): SimilarityKey {
  // Fold case and collapse whitespace for pairing resemblance so re-cased or re-spaced edits
  // still match their counterpart even when exact line diffing flags them as changed.
  let text = line.trim().replace(/\s+/g, ' ').toLowerCase();
  if (text.length > MAX_SIMILARITY_CHARS) {
    const half = MAX_SIMILARITY_CHARS >> 1;
    text = text.slice(0, half) + text.slice(text.length - half);
  }
  const count = text.length > 1 ? text.length - 1 : 0;
  const bigrams = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    bigrams[i] = ((text.charCodeAt(i) << 16) | text.charCodeAt(i + 1)) >>> 0;
  }
  if (count > 1) bigrams.sort();
  return { text, bigrams };
}

function keySimilarity(a: SimilarityKey, b: SimilarityKey): number {
  const lenA = a.text.length;
  const lenB = b.text.length;
  if (lenA === 0 && lenB === 0) return 1;
  if (lenA === 0 || lenB === 0) return 0;
  const minLen = Math.min(lenA, lenB);
  const maxLen = Math.max(lenA, lenB);
  if (minLen / maxLen < MIN_PAIR_SIMILARITY) return 0;

  let prefix = 0;
  while (prefix < minLen && a.text.charCodeAt(prefix) === b.text.charCodeAt(prefix)) prefix++;
  const remaining = minLen - prefix;
  let suffix = 0;
  while (
    suffix < remaining &&
    a.text.charCodeAt(lenA - 1 - suffix) === b.text.charCodeAt(lenB - 1 - suffix)
  ) {
    suffix++;
  }
  const affix = (prefix + suffix) / maxLen;
  if (a.bigrams.length === 0 || b.bigrams.length === 0) return affix;

  let i = 0;
  let j = 0;
  let shared = 0;
  const ba = a.bigrams;
  const bb = b.bigrams;
  while (i < ba.length && j < bb.length) {
    const va = ba[i] ?? 0;
    const vb = bb[j] ?? 0;
    if (va === vb) {
      shared++;
      i++;
      j++;
    } else if (va < vb) {
      i++;
    } else {
      j++;
    }
  }
  const union = ba.length + bb.length - shared;
  const jaccard = union > 0 ? shared / union : 0;
  return 0.6 * jaccard + 0.4 * affix;
}

/**
 * Matches removed and added lines inside a change hunk in monotone order using bounded
 * similarity-weighted DP. Falls back to positional pairing for oversized hunks or when no
 * pair clears the similarity threshold.
 */
function matchHunkPairs(
  left: readonly string[],
  right: readonly string[],
  removedRun: readonly number[],
  addedRun: readonly number[],
  maxPairLines: number,
): [number, number][] {
  const m = removedRun.length;
  const n = addedRun.length;
  if (m === 0 || n === 0) return [];
  if (m === 1 && n === 1) return [[0, 0]];
  if (m > maxPairLines || n > maxPairLines) {
    const count = Math.min(m, n);
    const pairs: [number, number][] = [];
    for (let p = 0; p < count; p++) pairs.push([p, p]);
    return pairs;
  }

  const leftKeys = removedRun.map((idx) => makeSimilarityKey(left[idx] ?? ''));
  const rightKeys = addedRun.map((idx) => makeSimilarityKey(right[idx] ?? ''));

  const cols = n + 1;
  const dp = new Float64Array((m + 1) * cols);
  // 1 = skip left, 2 = skip right, 3 = match (i, j)
  const choice = new Uint8Array((m + 1) * cols);

  for (let i = m - 1; i >= 0; i--) {
    const lk = leftKeys[i];
    if (!lk) continue;
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let j = n - 1; j >= 0; j--) {
      const skipLeft = dp[nextRow + j] ?? 0;
      const skipRight = dp[row + j + 1] ?? 0;
      let best = skipLeft;
      let act = 1;
      if (skipRight > best) {
        best = skipRight;
        act = 2;
      }
      const rk = rightKeys[j];
      const sim = rk ? keySimilarity(lk, rk) : 0;
      if (sim >= MIN_PAIR_SIMILARITY) {
        const matched = sim + (dp[nextRow + j + 1] ?? 0);
        if (matched >= best) {
          best = matched;
          act = 3;
        }
      }
      dp[row + j] = best;
      choice[row + j] = act;
    }
  }

  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    const act = choice[i * cols + j];
    if (act === 3) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (act === 1) {
      i++;
    } else {
      j++;
    }
  }

  if (pairs.length === 0) {
    const count = Math.min(m, n);
    for (let p = 0; p < count; p++) pairs.push([p, p]);
  }
  return pairs;
}

export async function diffLines(
  original: string,
  changed: string,
  options: LineDiffOptions,
): Promise<LineDiff> {
  const { diffArrays } = await loadDiff();
  const left = splitLines(original);
  const right = splitLines(changed);
  const normalize = options.ignoreCase || options.ignoreWhitespace;
  const changes = diffArrays(
    normalize ? left.map((line) => lineKey(line, options)) : left,
    normalize ? right.map((line) => lineKey(line, options)) : right,
    { timeout: options.timeoutMs ?? 5000 },
  );
  if (!changes) throw new ToolError(s.tooSlow, { detail: s.tooSlowDetail });

  const budget: CharDiffBudget = {
    limitMs: options.charDiffBudgetMs ?? DEFAULT_CHAR_DIFF_BUDGET_MS,
    usedMs: 0,
  };
  const maxPairLines = options.maxPairLines ?? DEFAULT_MAX_PAIR_LINES;

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  let removedRun: number[] = [];
  let addedRun: number[] = [];
  const totals = { added: 0, removed: 0, changed: 0 };

  const flush = () => {
    const m = removedRun.length;
    const n = addedRun.length;
    if (m === 0 && n === 0) return;

    const pairs = matchHunkPairs(left, right, removedRun, addedRun, maxPairLines);
    let li = 0;
    let rj = 0;
    for (const [pi, pj] of pairs) {
      while (li < pi) {
        const l = removedRun[li++] ?? 0;
        rows.push({ kind: 'remove', left: l + 1, text: left[l] ?? '' });
      }
      while (rj < pj) {
        const r = addedRun[rj++] ?? 0;
        rows.push({ kind: 'add', right: r + 1, text: right[r] ?? '' });
      }
      const l = removedRun[pi] ?? 0;
      const r = addedRun[pj] ?? 0;
      const segments = pairSegments(diffArrays, left[l] ?? '', right[r] ?? '', options, budget);
      rows.push({ kind: 'change', left: l + 1, right: r + 1, ...segments });
      li = pi + 1;
      rj = pj + 1;
    }
    while (li < m) {
      const l = removedRun[li++] ?? 0;
      rows.push({ kind: 'remove', left: l + 1, text: left[l] ?? '' });
    }
    while (rj < n) {
      const r = addedRun[rj++] ?? 0;
      rows.push({ kind: 'add', right: r + 1, text: right[r] ?? '' });
    }

    totals.changed += pairs.length;
    totals.removed += m - pairs.length;
    totals.added += n - pairs.length;
    removedRun = [];
    addedRun = [];
  };

  for (const change of changes) {
    const count = change.count ?? change.value.length;
    if (change.removed) {
      for (let n = 0; n < count; n++) removedRun.push(i++);
    } else if (change.added) {
      for (let n = 0; n < count; n++) addedRun.push(j++);
    } else {
      flush();
      for (let n = 0; n < count; n++) {
        rows.push({
          kind: 'same',
          left: i + 1,
          right: j + 1,
          leftText: left[i] ?? '',
          rightText: right[j] ?? '',
        });
        i++;
        j++;
      }
    }
  }
  flush();
  return { rows, ...totals };
}
