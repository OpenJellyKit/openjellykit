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
  /** Give up after this long. Default 5000 ms. */
  timeoutMs?: number;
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

/** Longest line, in characters, that is compared character by character. */
export const MAX_CHAR_DIFF = 2000;

const loadDiff = lazyLib(() => import('diff'));

/** Splits on any line ending. A final line ending does not start an empty line. */
export function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

let segmenter: Intl.Segmenter | null | undefined;

/** Grapheme clusters where the browser can find them, code points otherwise. */
export function graphemes(text: string): string[] {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (!segmenter) return Array.from(text);
  return Array.from(segmenter.segment(text), (part) => part.segment);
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

type DiffArrays = Awaited<ReturnType<typeof loadDiff>>['diffArrays'];

/** Marks the characters that differ between two lines. */
function pairSegments(
  diffArrays: DiffArrays,
  before: string,
  after: string,
  options: LineDiffOptions,
): { before: Segment[]; after: Segment[] } {
  const whole = {
    before: before === '' ? [] : [{ text: before, changed: true }],
    after: after === '' ? [] : [{ text: after, changed: true }],
  };
  const a = graphemes(before);
  const b = graphemes(after);
  if (a.length > MAX_CHAR_DIFF || b.length > MAX_CHAR_DIFF || a.length === 0 || b.length === 0) {
    return whole;
  }
  const changes = diffArrays(a, b, {
    timeout: 200,
    comparator: options.ignoreCase
      ? (x: string, y: string) => x.toLowerCase() === y.toLowerCase()
      : undefined,
  });
  if (!changes) return whole;
  const left: Segment[] = [];
  const right: Segment[] = [];
  let i = 0;
  let j = 0;
  let common = 0;
  for (const change of changes) {
    const count = change.count ?? change.value.length;
    if (change.added) {
      pushSegment(right, b.slice(j, j + count).join(''), true);
      j += count;
    } else if (change.removed) {
      pushSegment(left, a.slice(i, i + count).join(''), true);
      i += count;
    } else {
      pushSegment(left, a.slice(i, i + count).join(''), false);
      pushSegment(right, b.slice(j, j + count).join(''), false);
      i += count;
      j += count;
      common += count;
    }
  }
  // Highlights scattered over a line that was rewritten are harder to read
  // than the line marked as a whole.
  if (common < 0.3 * Math.max(a.length, b.length) && Math.max(a.length, b.length) > 8) return whole;
  return { before: left, after: right };
}

export async function diffLines(
  original: string,
  changed: string,
  options: LineDiffOptions,
): Promise<LineDiff> {
  const { diffArrays } = await loadDiff();
  const left = splitLines(original);
  const right = splitLines(changed);
  const changes = diffArrays(
    left.map((line) => lineKey(line, options)),
    right.map((line) => lineKey(line, options)),
    { timeout: options.timeoutMs ?? 5000 },
  );
  if (!changes) throw new ToolError(s.tooSlow, { detail: s.tooSlowDetail });

  const rows: DiffRow[] = [];
  let i = 0;
  let j = 0;
  let removedRun: number[] = [];
  let addedRun: number[] = [];
  const totals = { added: 0, removed: 0, changed: 0 };

  const flush = () => {
    const pairs = Math.min(removedRun.length, addedRun.length);
    for (let p = 0; p < pairs; p++) {
      const l = removedRun[p] ?? 0;
      const r = addedRun[p] ?? 0;
      const segments = pairSegments(diffArrays, left[l] ?? '', right[r] ?? '', options);
      rows.push({ kind: 'change', left: l + 1, right: r + 1, ...segments });
    }
    for (const l of removedRun.slice(pairs))
      rows.push({ kind: 'remove', left: l + 1, text: left[l] ?? '' });
    for (const r of addedRun.slice(pairs))
      rows.push({ kind: 'add', right: r + 1, text: right[r] ?? '' });
    totals.changed += pairs;
    totals.removed += removedRun.length - pairs;
    totals.added += addedRun.length - pairs;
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
