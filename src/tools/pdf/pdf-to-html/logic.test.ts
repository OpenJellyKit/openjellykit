// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { PdfTextPage, TextRun } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import { documentHtml, documentSections, documentTitle, escapeHtml, htmlFileName } from './logic';

function run(text: string, y: number, size = 10, x = 72): TextRun {
  return {
    text,
    x,
    y,
    width: text.length * size * 0.5,
    size,
    eol: true,
    rtl: false,
    horizontal: true,
  };
}

const report: PdfTextPage[] = [
  {
    number: 1,
    runs: [
      run('Annual Report', 780, 24),
      run('Introduction', 740, 16),
      run('This year the company grew steadily across all regions and', 720),
      run('markets, with a well-', 708),
      run('known product leading sales.', 696),
    ],
  },
  { number: 2, runs: [] },
  {
    number: 3,
    runs: [
      run('Outlook', 780, 16),
      run('Next year we expect more of the same, and plan accordingly.', 760),
    ],
  },
];

describe('escapeHtml', () => {
  it('escapes the five characters that matter', () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
    );
    expect(escapeHtml('')).toBe('');
    expect(escapeHtml('Ünïcödé 😀')).toBe('Ünïcödé 😀');
  });
});

describe('documentSections', () => {
  it('finds headings and paragraphs, joining hyphenated lines', () => {
    expect(documentSections(report, { headings: true })).toEqual([
      [
        { kind: 'heading', level: 1, text: 'Annual Report' },
        { kind: 'heading', level: 2, text: 'Introduction' },
        {
          kind: 'paragraph',
          text: 'This year the company grew steadily across all regions and markets, with a well-known product leading sales.',
        },
      ],
      [],
      [
        { kind: 'heading', level: 2, text: 'Outlook' },
        { kind: 'paragraph', text: 'Next year we expect more of the same, and plan accordingly.' },
      ],
    ]);
  });

  it('makes everything a paragraph with headings off', () => {
    const sections = documentSections(report, { headings: false }).flat();
    expect(sections.every((section) => section.kind === 'paragraph')).toBe(true);
    expect(sections).toHaveLength(5);
  });

  it('strips control characters and lone surrogates', () => {
    const sections = documentSections([{ number: 1, runs: [run('a\u0000b\u0007c\ud800d', 700)] }], {
      headings: true,
    });
    expect(sections[0]).toEqual([{ kind: 'paragraph', text: 'abcd' }]);
  });
});

describe('documentHtml', () => {
  it('writes a complete document with headings and paragraphs', () => {
    const html = documentHtml(report, 'Annual report 2026', { headings: true, pageBreaks: false });
    expect(html.startsWith('<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">')).toBe(true);
    expect(html).toContain('<title>Annual report 2026</title>');
    expect(html).toContain('<body>\n<h1>Annual Report</h1>\n<h2>Introduction</h2>\n<p>This year');
    expect(html).toContain('<h2>Outlook</h2>\n<p>Next year');
    expect(html).not.toContain('<hr>');
    expect(html.endsWith('</body>\n</html>\n')).toBe(true);
  });

  it('marks page boundaries when asked, keeping empty pages', () => {
    const html = documentHtml(report, 'x', { headings: true, pageBreaks: true });
    expect(html.match(/<hr>/g)).toHaveLength(2);
    expect(html).toContain('leading sales.</p>\n<hr>\n<hr>\n<h2>Outlook</h2>');
  });

  it('cannot be made to carry markup or script', () => {
    const hostile: PdfTextPage[] = [
      {
        number: 1,
        runs: [
          run('<script>alert(1)</script>', 760, 24),
          run('<img src=x onerror=alert(2)> & "quotes"', 720),
        ],
      },
    ];
    const html = documentHtml(hostile, '</title><script>alert(3)</script>', {
      headings: true,
      pageBreaks: false,
    });
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    expect(parsed.querySelectorAll('script, img')).toHaveLength(0);
    expect(parsed.title).toBe('</title><script>alert(3)</script>');
    expect(parsed.querySelector('h1')?.textContent).toBe('<script>alert(1)</script>');
    expect(parsed.querySelector('p')?.textContent).toBe('<img src=x onerror=alert(2)> & "quotes"');
  });

  it('keeps non-Latin scripts and emoji', () => {
    const html = documentHtml(
      [{ number: 1, runs: [run('日本語の文書 😀', 700), run('Ελληνικά 𝔸', 688)] }],
      'Ünïcödé',
      { headings: true, pageBreaks: false },
    );
    expect(html).toContain('<p>日本語の文書 😀 Ελληνικά 𝔸</p>');
    expect(html).toContain('<title>Ünïcödé</title>');
  });

  it('refuses a document with no text', () => {
    for (const pages of [[], [{ number: 1, runs: [run('   ', 700)] }]]) {
      try {
        documentHtml(pages, 'x', { headings: true, pageBreaks: true });
        throw new Error('expected a refusal');
      } catch (error) {
        expect(error).toBeInstanceOf(ToolError);
        expect((error as ToolError).message).toBe('This PDF has no text to convert.');
      }
    }
  });

  it('handles a long document', () => {
    const pages: PdfTextPage[] = Array.from({ length: 500 }, (_, index) => ({
      number: index + 1,
      runs: [
        run(`Chapter ${index + 1}`, 780, 18),
        ...Array.from({ length: 40 }, (_, line) =>
          run(`Body line ${line} of the chapter text.`, 740 - line * 12),
        ),
      ],
    }));
    const html = documentHtml(pages, 'Book', { headings: true, pageBreaks: true });
    expect(html.match(/<h1>/g)).toHaveLength(500);
    expect(html.match(/<hr>/g)).toHaveLength(499);
  });
});

describe('names and titles', () => {
  it('names the file after the PDF', () => {
    expect(htmlFileName('Report.PDF')).toBe('Report.html');
    expect(htmlFileName('.pdf')).toBe('document.html');
  });

  it('prefers the PDF’s own title', () => {
    expect(documentTitle('  Real Title ', 'file.pdf')).toBe('Real Title');
    expect(documentTitle(null, 'file.pdf')).toBe('file');
    expect(documentTitle('', '.pdf')).toBe('document');
  });
});
