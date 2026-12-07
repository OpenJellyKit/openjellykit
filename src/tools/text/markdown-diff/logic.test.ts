import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import { compareMarkdown, compareRendered, compareSource, markdownBlocks } from './logic';
import type { Options } from './options';
import { s } from './strings';

const base: Options = { view: 'source', ignoreWhitespace: false, gfm: true };

function segmentsOf(sections: readonly ReadoutSection[] | undefined) {
  const section = sections?.find((item) => item.kind === 'segments');
  return section && section.kind === 'segments' ? section.segments : [];
}

describe('compareSource', () => {
  it('marks added and removed lines with a sign and a tone', async () => {
    const readout = await compareSource('# A\n\nold line\nsame\n', '# A\n\nnew line\nsame\n', base);
    expect(readout.summary).toEqual({ tone: 'info', text: s.lineChanges(1, 1) });
    expect(segmentsOf(readout.sections)).toEqual([
      { text: '  # A\n  \n' },
      { text: '- old line\n', tone: 'remove' },
      { text: '+ new line\n', tone: 'add' },
      { text: '  same\n' },
    ]);
  });

  it('counts lines in the stats', async () => {
    const readout = await compareSource('a\nb\nc', 'a\nc\nd\ne', base);
    const stats = readout.sections?.find((item) => item.kind === 'stats');
    expect(stats && stats.kind === 'stats' ? stats.stats.map((stat) => stat.value) : []).toEqual([
      '2',
      '1',
      '2',
    ]);
  });

  it('treats a missing final newline and Windows line endings as the same text', async () => {
    expect((await compareSource('a\r\nb', 'a\nb\n', base)).summary).toEqual({
      tone: 'ok',
      text: s.identical,
    });
  });

  it('can ignore whitespace changes and says so', async () => {
    const readout = await compareSource('a  b\n', 'a b\n', { ...base, ignoreWhitespace: true });
    expect(readout.summary).toEqual({ tone: 'ok', text: s.identicalIgnoringSpace });
    expect((await compareSource('a  b\n', 'a b\n', base)).summary?.text).toBe(s.lineChanges(1, 1));
  });

  it('handles one empty side, Unicode and the sample', async () => {
    const readout = await compareSource('', '# Café 😀\n', base);
    expect(segmentsOf(readout.sections)).toEqual([{ text: '+ # Café 😀\n', tone: 'add' }]);
    const sample = await compareSource(s.sampleOriginal, s.sampleChanged, base);
    expect(sample.summary?.text).toBe(s.lineChanges(4, 3));
  });

  it('copes with long documents', async () => {
    const left = Array.from({ length: 20_000 }, (_, i) => `line ${i}`).join('\n');
    const right = left.replace('line 10000', 'line ten thousand');
    const readout = await compareSource(left, right, base);
    expect(readout.summary?.text).toBe(s.lineChanges(1, 1));
  });

  it('keeps ignoreWhitespace parity while handling large divergent inputs quickly', async () => {
    const readout = await compareSource(
      '  #  Title \nold  line\n  keep   me  \n',
      '# Title\nnew line\nkeep me\n',
      { ...base, ignoreWhitespace: true },
    );
    expect(readout.summary).toEqual({ tone: 'info', text: s.lineChanges(1, 1) });
    expect(segmentsOf(readout.sections)).toEqual([
      { text: '  # Title\n' },
      { text: '- old  line\n', tone: 'remove' },
      { text: '+ new line\n', tone: 'add' },
      { text: '  keep me\n' },
    ]);

    const left = Array.from({ length: 5_000 }, (_, i) => `  left   row   ${i}  `).join('\n');
    const right = Array.from({ length: 5_000 }, (_, i) => `  right   row   ${i}  `).join('\n');
    const started = performance.now();
    const divergent = await compareSource(left, right, { ...base, ignoreWhitespace: true });
    expect(performance.now() - started).toBeLessThan(1500);
    expect(divergent.summary?.text).toBe(s.lineChanges(5_000, 5_000));
  });

  it('throws a localized ToolError when diff limits are exceeded', async () => {
    const left = ['a', 'b', 'c', 'd', 'e', 'f'].join('\n');
    const right = ['f', 'e', 'd', 'c', 'b', 'a'].join('\n');
    await expect(
      compareSource(left, right, base, { timeoutMs: 5000, maxEdits: 1 }),
    ).rejects.toThrow(s.tooDifferent);
  });
});

describe('markdownBlocks', () => {
  it('splits a document into top-level blocks', async () => {
    expect(
      await markdownBlocks('# T\n\npara one\nstill one\n\n- a\n- b\n\n```\ncode\n```', true),
    ).toEqual(['# T', 'para one\nstill one', '- a\n- b', '```\ncode\n```']);
  });
  it('is empty for empty text', async () => {
    expect(await markdownBlocks('', true)).toEqual([]);
  });
});

describe('compareRendered', () => {
  it('marks changed blocks and renders the unchanged ones', async () => {
    const result = await compareRendered('# T\n\nold\n\nend', '# T\n\nnew\n\nend', base);
    expect(result.added).toBe(1);
    expect(result.removed).toBe(1);
    expect(result.summary).toEqual({ tone: 'info', text: s.blockChanges(1, 1) });
    expect(result.html).toBe(
      '<h1>T</h1>\n\n<del class="md-change md-removed"><span class="md-label">Removed</span><p>old</p>\n</del>\n' +
        '<ins class="md-change md-added"><span class="md-label">Added</span><p>new</p>\n</ins>\n<p>end</p>\n',
    );
  });

  it('compares the sample block by block', async () => {
    const result = await compareRendered(s.sampleOriginal, s.sampleChanged, base);
    // The intro paragraph, the checklist and the table changed.
    expect(result.added).toBe(3);
    expect(result.removed).toBe(3);
    expect(result.html).toContain('<h2>Accounts</h2>');
  });

  it('can ignore whitespace inside blocks', async () => {
    const result = await compareRendered('a  b', 'a\nb', { ...base, ignoreWhitespace: true });
    expect(result.summary).toEqual({ tone: 'ok', text: s.identicalIgnoringSpace });
  });

  it('reports identical documents', async () => {
    expect((await compareRendered('x', 'x\n', base)).summary).toEqual({
      tone: 'ok',
      text: s.identical,
    });
  });
});

describe('compareMarkdown', () => {
  it('chooses the comparison from the view option', async () => {
    expect((await compareMarkdown('a', 'b', base)).kind).toBe('source');
    expect((await compareMarkdown('a', 'b', { ...base, view: 'rendered' })).kind).toBe('rendered');
  });
});
