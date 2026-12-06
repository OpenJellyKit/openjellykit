import { renderMarkdown } from '@/engines/markdown';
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

/** Line endings made uniform and a final newline added, so the last line compares like the others. */
function normalise(text: string): string {
  const unix = text.replace(/\r\n?/g, '\n');
  return unix === '' || unix.endsWith('\n') ? unix : `${unix}\n`;
}

/** A line-by-line comparison of the Markdown source. */
export async function compareSource(
  original: string,
  changed: string,
  options: Options,
): Promise<Readout> {
  const { diffArrays } = await import('diff');
  const toLines = (text: string) => {
    const lines = normalise(text).split('\n');
    lines.pop();
    return lines;
  };
  const left = toLines(original);
  const right = toLines(changed);
  // Lines compare by their words alone when whitespace is ignored, inside a line as well as at its ends.
  const comparator = options.ignoreWhitespace
    ? (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()
    : undefined;
  const parts = diffArrays(left, right, comparator ? { comparator } : {});
  let added = 0;
  let removed = 0;
  let same = 0;
  let j = 0;
  const segments: ReadoutSegment[] = [];
  for (const part of parts) {
    const count = part.value.length;
    // Unchanged lines are shown as they are in the changed text.
    const lines = part.added || part.removed ? part.value : right.slice(j, j + count);
    if (!part.removed) j += count;
    // A sign in front of each line says what changed without relying on color.
    const sign = part.added ? '+ ' : part.removed ? '- ' : '  ';
    const text = lines.map((line) => `${sign}${line}\n`).join('');
    if (part.added) {
      added += count;
      segments.push({ text, tone: 'add' });
    } else if (part.removed) {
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

function blockKey(block: string, ignoreWhitespace: boolean): string {
  return ignoreWhitespace ? block.replace(/\s+/g, ' ').trim() : block;
}

/** A block-by-block comparison of the rendered documents. */
export async function compareRendered(
  original: string,
  changed: string,
  options: Options,
): Promise<RenderedDiff> {
  const [left, right] = await Promise.all([
    markdownBlocks(original, options.gfm),
    markdownBlocks(changed, options.gfm),
  ]);
  const { diffArrays } = await import('diff');
  const parts = diffArrays(
    left.map((block) => blockKey(block, options.ignoreWhitespace)),
    right.map((block) => blockKey(block, options.ignoreWhitespace)),
  );
  const render = (block: string) => renderMarkdown(block, { gfm: options.gfm, breaks: false });

  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;
  const html: string[] = [];
  for (const part of parts) {
    const count = part.value.length;
    if (part.removed) {
      for (const block of left.slice(i, i + count)) {
        html.push(
          code`<del class="md-change md-removed"><span class="md-label">${s.removed}</span>${await render(block)}</del>`,
        );
      }
      i += count;
      removed += count;
    } else if (part.added) {
      for (const block of right.slice(j, j + count)) {
        html.push(
          code`<ins class="md-change md-added"><span class="md-label">${s.added}</span>${await render(block)}</ins>`,
        );
      }
      j += count;
      added += count;
    } else {
      // Unchanged blocks are shown as they are in the changed document.
      for (const block of right.slice(j, j + count)) html.push(await render(block));
      i += count;
      j += count;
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
): Promise<MarkdownDiff> {
  return options.view === 'rendered'
    ? { kind: 'rendered', result: await compareRendered(original, changed, options) }
    : { kind: 'source', readout: await compareSource(original, changed, options) };
}
