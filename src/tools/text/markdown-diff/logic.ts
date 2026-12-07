import { renderMarkdown } from '@/engines/markdown';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSegment } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type RenderedDiff = {
  summary: { tone: 'ok' | 'info'; text: string };
  /** marked's HTML with the changes marked. Not sanitised: display it with <SafeHtml>. */
  html: string;
  added: number;
  removed: number;
};

export type MarkdownDiff =
  { kind: 'source'; readout: Readout } | { kind: 'rendered'; result: RenderedDiff };

export type DiffLimits = {
  timeoutMs: number;
  maxEdits: number;
};

export const DIFF_LIMITS: DiffLimits = { timeoutMs: 5000, maxEdits: Infinity };

/** Line endings made uniform and a final newline added, so the last line compares like the others. */
function normalise(text: string): string {
  const unix = text.replace(/\r\n?/g, '\n');
  return unix === '' || unix.endsWith('\n') ? unix : `${unix}\n`;
}

function itemKey(item: string, ignoreWhitespace: boolean): string {
  return ignoreWhitespace ? item.replace(/\s+/g, ' ').trim() : item;
}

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

type DiffChange = { count: number; added: boolean; removed: boolean };

function matchedTokens(
  length: number,
  sharedAt: number[],
  changes: DiffChange[],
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

type KeyedRun = {
  kind: 'same' | 'removed' | 'added';
  items: string[];
};

/**
 * Compares two lists of lines or blocks by pre-normalised key, interning keys
 * once into small integers and pruning items unique to one side so large
 * divergent inputs stay fast and bounded.
 */
async function diffByKey(
  before: string[],
  after: string[],
  ignoreWhitespace: boolean,
  limits: DiffLimits,
): Promise<KeyedRun[]> {
  const { diffArrays } = await import('diff');
  const numbers = new Map<string, number>();
  const toIds = (items: string[]) =>
    items.map((item) => {
      const key = itemKey(item, ignoreWhitespace);
      let id = numbers.get(key);
      if (id === undefined) {
        id = numbers.size;
        numbers.set(key, id);
      }
      return id;
    });
  const beforeIds = toIds(before);
  const afterIds = toIds(after);

  const left = sharedTokens(beforeIds, new Set(afterIds));
  const right = sharedTokens(afterIds, new Set(beforeIds));
  const changes = diffArrays(left.ids, right.ids, {
    timeout: limits.timeoutMs,
    maxEditLength: limits.maxEdits,
  });
  if (!changes) throw new ToolError(s.tooDifferent);

  const keptBefore = matchedTokens(before.length, left.at, changes, 'added');
  const keptAfter = matchedTokens(after.length, right.at, changes, 'removed');

  const runs: KeyedRun[] = [];
  let oldAt = 0;
  let newAt = 0;
  while (oldAt < before.length || newAt < after.length) {
    const removedFrom = oldAt;
    while (oldAt < before.length && !keptBefore[oldAt]) oldAt += 1;
    if (oldAt > removedFrom)
      runs.push({ kind: 'removed', items: before.slice(removedFrom, oldAt) });

    const addedFrom = newAt;
    while (newAt < after.length && !keptAfter[newAt]) newAt += 1;
    if (newAt > addedFrom) runs.push({ kind: 'added', items: after.slice(addedFrom, newAt) });

    const sameFrom = newAt;
    while (oldAt < before.length && newAt < after.length && keptBefore[oldAt] && keptAfter[newAt]) {
      oldAt += 1;
      newAt += 1;
    }
    // Unchanged items are shown as they are in the changed text.
    if (newAt > sameFrom) runs.push({ kind: 'same', items: after.slice(sameFrom, newAt) });
  }
  return runs;
}

/** A line-by-line comparison of the Markdown source. */
export async function compareSource(
  original: string,
  changed: string,
  options: Options,
  limits: DiffLimits = DIFF_LIMITS,
): Promise<Readout> {
  const toLines = (text: string) => {
    const lines = normalise(text).split('\n');
    lines.pop();
    return lines;
  };
  const left = toLines(original);
  const right = toLines(changed);
  const runs = await diffByKey(left, right, options.ignoreWhitespace, limits);
  let added = 0;
  let removed = 0;
  let same = 0;
  const segments: ReadoutSegment[] = [];
  for (const run of runs) {
    const count = run.items.length;
    // A sign in front of each line says what changed without relying on color.
    const sign = run.kind === 'added' ? '+ ' : run.kind === 'removed' ? '- ' : '  ';
    const text = run.items.map((line) => `${sign}${line}\n`).join('');
    if (run.kind === 'added') {
      added += count;
      segments.push({ text, tone: 'add' });
    } else if (run.kind === 'removed') {
      removed += count;
      segments.push({ text, tone: 'remove' });
    } else {
      same += count;
      segments.push({ text });
    }
  }
  if (added === 0 && removed === 0) {
    const identical = normalise(original) === normalise(changed);
    return {
      summary: { tone: 'ok', text: identical ? s.identical : s.identicalIgnoringSpace },
      sections: [],
    };
  }
  return {
    summary: { tone: 'info', text: s.lineChanges(added, removed) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.added, value: formatNumber(added) },
          { label: s.removed, value: formatNumber(removed) },
          { label: s.unchanged, value: formatNumber(same) },
        ],
      },
      { kind: 'segments', title: s.changes, segments, mono: true },
    ],
  };
}

/** The document split into top-level blocks: paragraphs, headings, lists, tables, code blocks. */
export async function markdownBlocks(source: string, gfm: boolean): Promise<string[]> {
  const { Lexer } = await import('marked');
  return Lexer.lex(normalise(source), { gfm })
    .filter((token) => token.type !== 'space')
    .map((token) => token.raw.replace(/\n+$/, ''));
}

/** A block-by-block comparison of the rendered documents. */
export async function compareRendered(
  original: string,
  changed: string,
  options: Options,
  limits: DiffLimits = DIFF_LIMITS,
): Promise<RenderedDiff> {
  const [left, right] = await Promise.all([
    markdownBlocks(original, options.gfm),
    markdownBlocks(changed, options.gfm),
  ]);
  const runs = await diffByKey(left, right, options.ignoreWhitespace, limits);
  const render = (block: string) => renderMarkdown(block, { gfm: options.gfm, breaks: false });

  let added = 0;
  let removed = 0;
  const html: string[] = [];
  for (const run of runs) {
    if (run.kind === 'removed') {
      for (const block of run.items) {
        html.push(
          code`<del class="md-change md-removed"><span class="md-label">${s.removed}</span>${await render(block)}</del>`,
        );
      }
      removed += run.items.length;
    } else if (run.kind === 'added') {
      for (const block of run.items) {
        html.push(
          code`<ins class="md-change md-added"><span class="md-label">${s.added}</span>${await render(block)}</ins>`,
        );
      }
      added += run.items.length;
    } else {
      // Unchanged blocks are shown as they are in the changed document.
      for (const block of run.items) html.push(await render(block));
    }
  }
  const summary =
    added === 0 && removed === 0
      ? {
          tone: 'ok' as const,
          text: normalise(original) === normalise(changed) ? s.identical : s.identicalIgnoringSpace,
        }
      : { tone: 'info' as const, text: s.blockChanges(added, removed) };
  return { summary, html: html.join('\n'), added, removed };
}

export async function compareMarkdown(
  original: string,
  changed: string,
  options: Options,
  limits: DiffLimits = DIFF_LIMITS,
): Promise<MarkdownDiff> {
  return options.view === 'rendered'
    ? { kind: 'rendered', result: await compareRendered(original, changed, options, limits) }
    : { kind: 'source', readout: await compareSource(original, changed, options, limits) };
}
