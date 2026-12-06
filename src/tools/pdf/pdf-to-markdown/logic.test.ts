import { PDFDocument, StandardFonts } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { extractPdfText, type PdfTextPage, type TextRun } from '@/engines/pdf-text';
import { ToolError } from '@/lib/errors';
import {
  documentMarkdown,
  documentSections,
  escapeBlock,
  escapeInline,
  listMarker,
  markdownFileName,
} from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({
  openPdf: async (data: Uint8Array | ArrayBuffer) => {
    // eslint-disable-next-line no-restricted-syntax -- Node cannot start the vendor loader's browser worker.
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    return pdfjs.getDocument({
      data: data instanceof Uint8Array ? data : new Uint8Array(data),
      useSystemFonts: false,
    }).promise;
  },
}));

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

const all = { headings: true, lists: true, pageBreaks: false };

const report: PdfTextPage[] = [
  {
    number: 1,
    runs: [
      run('Annual Report', 780, 24),
      run('Introduction', 740, 16),
      run('This year the company grew steadily across all regions and', 720),
      run('markets, with a well-', 708),
      run('known product leading sales.', 696),
      run('Highlights', 670, 16),
      run('• Revenue up 12%', 650),
      run('• Two new offices,', 638),
      run('opened in spring', 626, 10, 82),
      run('◦ Lisbon', 614, 10, 90),
      run('◦ Kraków', 602, 10, 90),
      run('• Headcount steady', 590),
      run('Next steps follow below.', 578),
    ],
  },
  { number: 2, runs: [] },
  {
    number: 3,
    runs: [
      run('Outlook', 780, 16),
      run('1. Hire for the new offices', 760),
      run('2) Expand into Japan — 日本', 748),
      run('10. Review in a year', 736),
    ],
  },
];

describe('listMarker', () => {
  it('knows bullets, numbers and what is not a list', () => {
    expect(listMarker('• Item')).toEqual({ ordered: false, number: 0, length: 2 });
    expect(listMarker('•Item')).toEqual({ ordered: false, number: 0, length: 1 });
    expect(listMarker('\uf0b7 Word bullet')?.ordered).toBe(false);
    expect(listMarker('- Item')?.length).toBe(2);
    expect(listMarker('– Item')?.ordered).toBe(false);
    expect(listMarker('12. Item')).toEqual({ ordered: true, number: 12, length: 4 });
    expect(listMarker('3) Item')).toEqual({ ordered: true, number: 3, length: 3 });
    expect(listMarker('-hyphenated')).toBeNull();
    expect(listMarker('2024. A year')).toBeNull();
    expect(listMarker('1.5 metres')).toBeNull();
    expect(listMarker('• ')).toBeNull();
    expect(listMarker('')).toBeNull();
  });
});

describe('escaping', () => {
  it('escapes inline formatting and entities, nothing else', () => {
    expect(escapeInline('a*b_c `d` [e](f) <g> ~h~ \\')).toBe(
      'a\\*b\\_c \\`d\\` \\[e\\](f) \\<g> \\~h\\~ \\\\',
    );
    expect(escapeInline('Tom & Jerry &amp; &#169;')).toBe('Tom & Jerry \\&amp; \\&#169;');
    expect(escapeInline('Ünïcödé 😀 日本')).toBe('Ünïcödé 😀 日本');
    expect(escapeInline('')).toBe('');
  });

  it('escapes line starts that would become structure', () => {
    expect(escapeBlock('# not a heading')).toBe('\\# not a heading');
    expect(escapeBlock('#hashtag')).toBe('#hashtag');
    expect(escapeBlock('> not a quote')).toBe('\\> not a quote');
    expect(escapeBlock('- not an item')).toBe('\\- not an item');
    expect(escapeBlock('+ plus')).toBe('\\+ plus');
    expect(escapeBlock('---')).toBe('\\---');
    expect(escapeBlock('===')).toBe('\\===');
    expect(escapeBlock('1999. A good year')).toBe('1999\\. A good year');
    expect(escapeBlock('3) three')).toBe('3\\) three');
    expect(escapeBlock('1.5 metres')).toBe('1.5 metres');
  });
});

describe('documentSections', () => {
  it('finds headings, paragraphs and nested lists', () => {
    const sections = documentSections(report, all);
    expect(sections[0]).toEqual([
      { kind: 'heading', level: 1, text: 'Annual Report' },
      { kind: 'heading', level: 2, text: 'Introduction' },
      {
        kind: 'paragraph',
        text: 'This year the company grew steadily across all regions and markets, with a well-known product leading sales.',
      },
      { kind: 'heading', level: 2, text: 'Highlights' },
      { kind: 'item', ordered: false, number: 0, depth: 0, text: 'Revenue up 12%' },
      {
        kind: 'item',
        ordered: false,
        number: 0,
        depth: 0,
        text: 'Two new offices, opened in spring',
      },
      { kind: 'item', ordered: false, number: 0, depth: 1, text: 'Lisbon' },
      { kind: 'item', ordered: false, number: 0, depth: 1, text: 'Kraków' },
      { kind: 'item', ordered: false, number: 0, depth: 0, text: 'Headcount steady' },
      { kind: 'paragraph', text: 'Next steps follow below.' },
    ]);
    expect(sections[1]).toEqual([]);
    expect(sections[2]?.slice(1)).toEqual([
      { kind: 'item', ordered: true, number: 1, depth: 0, text: 'Hire for the new offices' },
      { kind: 'item', ordered: true, number: 2, depth: 0, text: 'Expand into Japan — 日本' },
      { kind: 'item', ordered: true, number: 10, depth: 0, text: 'Review in a year' },
    ]);
  });

  it('keeps markers as text with lists off, and blocks as paragraphs with headings off', () => {
    const sections = documentSections(report, { headings: false, lists: false });
    expect(sections[0]?.every((section) => section.kind === 'paragraph')).toBe(true);
    expect(sections[0]?.[0]).toEqual({ kind: 'paragraph', text: 'Annual Report' });
    expect(sections[2]?.[1]).toEqual({
      kind: 'paragraph',
      text: '1. Hire for the new offices 2) Expand into Japan — 日本 10. Review in a year',
    });
  });

  it('never nests an item more than one level below the one above', () => {
    const pages: PdfTextPage[] = [
      {
        number: 1,
        runs: [run('• Top', 700), run('• Deep', 688, 10, 140), run('• Deeper', 676, 10, 200)],
      },
    ];
    const depths = documentSections(pages, all)[0]?.map((section) =>
      section.kind === 'item' ? section.depth : -1,
    );
    expect(depths).toEqual([0, 1, 2]);
    const startsDeep: PdfTextPage[] = [
      { number: 1, runs: [run('• A', 700, 10, 140), run('• B', 688, 10, 72)] },
    ];
    expect(
      documentSections(startsDeep, all)[0]?.map((section) =>
        section.kind === 'item' ? section.depth : -1,
      ),
    ).toEqual([0, 0]);
  });

  it('drops control characters and lone surrogates', () => {
    const pages: PdfTextPage[] = [{ number: 1, runs: [run('Bad\u0001 text \ud800here', 700)] }];
    expect(documentSections(pages, all)).toEqual([[{ kind: 'paragraph', text: 'Bad text here' }]]);
  });
});

describe('documentMarkdown', () => {
  it('writes a known document', () => {
    expect(documentMarkdown(report, all)).toBe(
      [
        '# Annual Report',
        '',
        '## Introduction',
        '',
        'This year the company grew steadily across all regions and markets, with a well-known product leading sales.',
        '',
        '## Highlights',
        '',
        '- Revenue up 12%',
        '- Two new offices, opened in spring',
        '    - Lisbon',
        '    - Kraków',
        '- Headcount steady',
        '',
        'Next steps follow below.',
        '',
        '## Outlook',
        '',
        '1. Hire for the new offices',
        '2. Expand into Japan — 日本',
        '10. Review in a year',
        '',
      ].join('\n'),
    );
  });

  it('marks page ends when asked', () => {
    const markdown = documentMarkdown(report, { ...all, pageBreaks: true });
    expect(markdown).toContain('Next steps follow below.\n\n---\n\n---\n\n## Outlook');
    expect(markdown).not.toMatch(/\n{3,}/);
  });

  it('escapes text that would otherwise turn into markup', () => {
    const pages: PdfTextPage[] = [
      {
        number: 1,
        runs: [
          run('<b> in C#', 760, 20),
          run('Use *stars* and [links](http://x) carefully.', 740),
          run('Body text to set the size of the page body.', 720, 10, 72),
        ],
      },
    ];
    const markdown = documentMarkdown(pages, all);
    expect(markdown).toContain('# \\<b> in C\\#\n');
    expect(markdown).toContain('Use \\*stars\\* and \\[links\\](http://x) carefully.');
  });

  it('refuses a document with no text', () => {
    const scan: PdfTextPage[] = [
      { number: 1, runs: [] },
      { number: 2, runs: [run('   ', 700)] },
    ];
    expect(() => documentMarkdown(scan, all)).toThrow(ToolError);
    expect(() => documentMarkdown(scan, all)).toThrow('This PDF has no text to convert.');
    expect(() => documentMarkdown([], all)).toThrow('This PDF has no text to convert.');
  });

  it('handles a long document quickly', () => {
    const runs: TextRun[] = [];
    for (let line = 0; line < 4000; line += 1) {
      runs.push(
        run(line % 10 === 0 ? `• Item ${line}` : `Line ${line} of body text`, 800 - line * 12),
      );
    }
    const started = performance.now();
    const markdown = documentMarkdown([{ number: 1, runs }], all);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(markdown).toContain('- Item 3990\n\nLine 3991 of body text');
  });

  it('converts a real PDF end to end', async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const page = pdf.addPage([595, 842]);
    page.drawText('Packing list', { x: 72, y: 760, size: 22, font });
    page.drawText('Bring what you need for three days away.', { x: 72, y: 730, size: 11, font });
    page.drawText('- Water bottle', { x: 72, y: 712, size: 11, font });
    page.drawText('- Rain jacket', { x: 72, y: 698, size: 11, font });
    const text = await extractPdfText(await pdf.save());
    expect(documentMarkdown(text.pages, all)).toBe(
      '# Packing list\n\nBring what you need for three days away.\n\n- Water bottle\n- Rain jacket\n',
    );
  });
});

describe('markdownFileName', () => {
  it('swaps the extension', () => {
    expect(markdownFileName('Report.PDF')).toBe('Report.md');
    expect(markdownFileName('notes')).toBe('notes.md');
    expect(markdownFileName('.pdf')).toBe('document.md');
    expect(markdownFileName('Résumé 2024.pdf')).toBe('Résumé 2024.md');
  });
});
