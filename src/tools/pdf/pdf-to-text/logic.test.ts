import { describe, expect, it } from 'vitest';
import type { PdfTextPage, TextRun } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { documentText, pageText, textFileName } from './logic';

function run(text: string, x: number, y: number, eol = false, size = 10): TextRun {
  return { text, x, y, width: text.length * size * 0.5, size, eol, rtl: false, horizontal: true };
}

/** Two columns drawn column by column, as most writers store them. */
const columns: PdfTextPage = {
  number: 1,
  runs: [
    run('Left one', 72, 700, true),
    run('Left two', 72, 688, true),
    run('Right one', 300, 700, true),
    run('Right two', 300, 688, true),
  ],
};

/** Lines stored bottom first, which only a rebuild from positions puts right. */
const upsideDown: PdfTextPage = {
  number: 2,
  runs: [run('second', 72, 688, true), run('first', 72, 700, true)],
};

const empty: PdfTextPage = { number: 3, runs: [run('', 0, 0, true)] };

describe('pageText', () => {
  it('keeps the file order by default, which follows columns', () => {
    expect(pageText(columns, 'stream')).toBe('Left one\nLeft two\nRight one\nRight two');
  });

  it('rebuilds lines from positions when asked', () => {
    expect(pageText(upsideDown, 'stream')).toBe('second\nfirst');
    expect(pageText(upsideDown, 'layout')).toBe('first\nsecond');
    expect(pageText(columns, 'layout')).toBe('Left one Right one\nLeft two Right two');
  });

  it('keeps Unicode as it is', () => {
    const page: PdfTextPage = {
      number: 1,
      runs: [run('Ελληνικά – 日本語 – 😀 – 𝔸', 72, 700, true)],
    };
    expect(pageText(page, 'stream')).toBe('Ελληνικά – 日本語 – 😀 – 𝔸');
    expect(pageText(page, 'layout')).toBe('Ελληνικά – 日本語 – 😀 – 𝔸');
  });
});

describe('documentText', () => {
  const pages = [columns, upsideDown, empty];

  it('marks each page with a line by default', () => {
    expect(documentText(pages, { order: 'stream', between: 'marker' })).toBe(
      '--- Page 1 ---\nLeft one\nLeft two\nRight one\nRight two\n\n' +
        '--- Page 2 ---\nsecond\nfirst\n\n' +
        '--- Page 3 ---\n',
    );
  });

  it('separates pages with a form feed, keeping empty pages', () => {
    expect(documentText(pages, { order: 'layout', between: 'formfeed' })).toBe(
      'Left one Right one\nLeft two Right two\n\ffirst\nsecond\n\f\n',
    );
  });

  it('separates pages with a blank line, skipping empty pages', () => {
    expect(documentText(pages, { order: 'layout', between: 'blank' })).toBe(
      'Left one Right one\nLeft two Right two\n\nfirst\nsecond\n',
    );
  });

  it('refuses a document with no text at all, pointing to OCR', () => {
    for (const input of [[empty], []]) {
      try {
        documentText(input, { order: 'stream', between: 'marker' });
        throw new Error('expected a refusal');
      } catch (error) {
        expect(error).toBeInstanceOf(ToolError);
        expect((error as ToolError).message).toBe('This PDF has no text to extract.');
        expect((error as ToolError).detail).toContain('Image to Text');
      }
    }
  });

  it('handles a thousand pages quickly', () => {
    const many: PdfTextPage[] = Array.from({ length: 1000 }, (_, index) => ({
      number: index + 1,
      runs: Array.from({ length: 50 }, (_, line) => run(`line ${line}`, 72, 800 - line * 12, true)),
    }));
    const started = performance.now();
    const text = documentText(many, { order: 'layout', between: 'marker' });
    expect(text.split('\n').filter((line) => line.startsWith('--- Page'))).toHaveLength(1000);
    expect(text).toContain('--- Page 1000 ---\nline 0\nline 1');
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('textFileName', () => {
  it('swaps the extension', () => {
    expect(textFileName('Report.pdf')).toBe('Report.txt');
    expect(textFileName('Report.PDF')).toBe('Report.txt');
    expect(textFileName('Отчёт 2026.pdf')).toBe('Отчёт 2026.txt');
    expect(textFileName('.pdf')).toBe('document.txt');
  });
});
