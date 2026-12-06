import { describe, expect, it, vi } from 'vitest';
import { openPdf } from '@/lib/vendor/pdfjs';
import {
  annotationsOnPage,
  cleanComment,
  cleanHighlighted,
  escapeMarkdown,
  exportAnnotations,
  formatPdfDate,
  orderAnnotations,
  readAnnotations,
  toAnnotation,
  toCsv,
  toMarkdown,
  typeLabel,
  type Annotation,
} from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const raw = (fields: Record<string, unknown>) => ({
  subtype: 'Highlight',
  rect: [100, 600, 300, 620],
  ...fields,
});

const entry = (fields: Partial<Annotation> = {}): Annotation => ({
  id: null,
  page: 1,
  subtype: 'Highlight',
  author: null,
  date: null,
  highlighted: null,
  comment: null,
  replyTo: null,
  top: 0,
  left: 0,
  ...fields,
});

describe('formatPdfDate', () => {
  it('reads full dates with each kind of time zone', () => {
    expect(formatPdfDate("D:20240115103000+01'00'")).toBe('2024-01-15 10:30 +01:00');
    expect(formatPdfDate("D:20231231235959-05'30")).toBe('2023-12-31 23:59 -05:30');
    expect(formatPdfDate('D:20240229080000Z')).toBe('2024-02-29 08:00 UTC');
    expect(formatPdfDate('20240115103000')).toBe('2024-01-15 10:30');
  });

  it('keeps only the parts the file gives', () => {
    expect(formatPdfDate('D:2024')).toBe('2024');
    expect(formatPdfDate('D:202403')).toBe('2024-03');
    expect(formatPdfDate('D:20240307')).toBe('2024-03-07');
    expect(formatPdfDate('D:2024030714')).toBe('2024-03-07 14:00');
  });

  it('returns text it cannot read as written, and nothing for nothing', () => {
    expect(formatPdfDate('yesterday')).toBe('yesterday');
    expect(formatPdfDate('D:20241345000000')).toBe('D:20241345000000');
    expect(formatPdfDate('')).toBeNull();
    expect(formatPdfDate('   ')).toBeNull();
    expect(formatPdfDate(undefined)).toBeNull();
    expect(formatPdfDate(20240101)).toBeNull();
    expect(formatPdfDate('x'.repeat(10_000))).toHaveLength(64);
  });
});

describe('cleaning text', () => {
  it('keeps comment paragraphs and drops control characters', () => {
    expect(cleanComment({ str: '  First line  \r\nSecond\r\n\r\n\r\n\r\nThird\u0007 ' })).toBe(
      'First line\nSecond\n\nThird',
    );
    expect(cleanComment({ str: '   ' })).toBeNull();
    expect(cleanComment(null)).toBeNull();
    expect(cleanComment('plain string')).toBe('plain string');
  });

  it('joins highlighted text into one passage, closing words split at line ends', () => {
    expect(cleanHighlighted('the well-\nknown   result\nholds')).toBe('the wellknown result holds');
    expect(cleanHighlighted('Résumé of naïve café 日本語 😀\n')).toBe(
      'Résumé of naïve café 日本語 😀',
    );
    expect(cleanHighlighted('Line-\nEnd')).toBe('Line- End');
    expect(cleanHighlighted('')).toBeNull();
  });
});

describe('toAnnotation', () => {
  it('reads a highlight with its text, author and date', () => {
    expect(
      toAnnotation(
        raw({
          id: '12R',
          overlaidText: 'important\nfinding',
          contentsObj: { str: 'Cite this.' },
          titleObj: { str: 'Ana Gómez' },
          modificationDate: 'D:20240115103000Z',
        }),
        3,
      ),
    ).toEqual({
      id: '12R',
      page: 3,
      subtype: 'Highlight',
      author: 'Ana Gómez',
      date: '2024-01-15 10:30 UTC',
      highlighted: 'important finding',
      comment: 'Cite this.',
      replyTo: null,
      top: 620,
      left: 100,
    });
  });

  it('falls back to the creation date', () => {
    expect(toAnnotation(raw({ creationDate: 'D:2023' }), 1)?.date).toBe('2023');
  });

  it('keeps notes without a comment, and shapes only with one', () => {
    expect(toAnnotation(raw({ subtype: 'Text' }), 1)).not.toBeNull();
    expect(
      toAnnotation(raw({ subtype: 'FreeText', contentsObj: { str: 'Box' } }), 1),
    ).not.toBeNull();
    expect(toAnnotation(raw({ subtype: 'Ink' }), 1)).toBeNull();
    expect(toAnnotation(raw({ subtype: 'Square', contentsObj: { str: 'Why?' } }), 1)?.comment).toBe(
      'Why?',
    );
  });

  it('leaves out links, form fields, popups, grouped replies and junk', () => {
    for (const subtype of ['Link', 'Widget', 'Popup', '__proto__', 'constructor']) {
      expect(toAnnotation(raw({ subtype }), 1)).toBeNull();
    }
    expect(toAnnotation(raw({ inReplyTo: '5R', replyType: 'Group' }), 1)).toBeNull();
    expect(toAnnotation(null, 1)).toBeNull();
    expect(toAnnotation('Highlight', 1)).toBeNull();
  });

  it('does not take the highlighted text of a note', () => {
    expect(toAnnotation(raw({ subtype: 'Text', overlaidText: 'x' }), 1)?.highlighted).toBeNull();
  });

  it('survives a missing or broken rectangle', () => {
    const annotation = toAnnotation({ subtype: 'Text', rect: ['a', null] }, 1);
    expect(annotation).toMatchObject({ top: 0, left: 0 });
  });

  it('ignores a list that is not an array', () => {
    expect(annotationsOnPage(undefined, 1)).toEqual([]);
    expect(annotationsOnPage([raw({}), raw({ subtype: 'Link' })], 2)).toHaveLength(1);
  });
});

describe('orderAnnotations', () => {
  it('sorts by page, top to bottom, then left to right on a line', () => {
    const list = [
      entry({ page: 2, top: 700, comment: 'c' }),
      entry({ page: 1, top: 100, comment: 'b' }),
      entry({ page: 1, top: 701, left: 300, comment: 'a2' }),
      entry({ page: 1, top: 700, left: 50, comment: 'a1' }),
    ];
    expect(orderAnnotations(list).map((item) => item.comment)).toEqual(['a1', 'a2', 'b', 'c']);
  });

  it('puts replies, and replies to replies, after what they answer', () => {
    const list = [
      entry({ id: '3R', replyTo: '1R', top: 900, comment: 'reply' }),
      entry({ id: '2R', top: 500, comment: 'second' }),
      entry({ id: '1R', top: 800, comment: 'first' }),
      entry({ id: '4R', replyTo: '3R', top: 50, comment: 'reply to reply' }),
      entry({ id: '5R', replyTo: '99R', top: 10, comment: 'orphan' }),
    ];
    expect(orderAnnotations(list).map((item) => item.comment)).toEqual([
      'first',
      'reply',
      'reply to reply',
      'second',
      'orphan',
    ]);
  });

  it('does not loop on a reply cycle', () => {
    const list = [
      entry({ id: '1R', replyTo: '2R', comment: 'a' }),
      entry({ id: '2R', replyTo: '1R', comment: 'b' }),
      entry({ id: '3R', replyTo: '3R', comment: 'self' }),
    ];
    // Both halves of a cycle answer each other, so neither is a root: only the self-reply shows.
    expect(orderAnnotations(list).map((item) => item.comment)).toEqual(['self']);
  });
});

describe('typeLabel', () => {
  it('names each kind of annotation', () => {
    expect(typeLabel(entry({ subtype: 'StrikeOut' }))).toBe('Strikethrough');
    expect(typeLabel(entry({ subtype: 'Text' }))).toBe('Note');
    expect(typeLabel(entry({ subtype: 'Text', replyTo: '1R' }))).toBe('Reply');
  });
});

describe('escapeMarkdown', () => {
  it('escapes syntax so comments print as written', () => {
    expect(escapeMarkdown('*bold* _x_ [link](y) <b> # h | `c`')).toBe(
      '\\*bold\\* \\_x\\_ \\[link\\](y) \\<b\\> \\# h \\| \\`c\\`',
    );
    expect(escapeMarkdown('- item')).toBe('\\- item');
    expect(escapeMarkdown('12. step')).toBe('12\\. step');
    expect(escapeMarkdown('C:\\path')).toBe('C:\\\\path');
    expect(escapeMarkdown('3 - 2 = 1')).toBe('3 - 2 = 1');
  });

  it('keeps a line of dashes or equals signs from turning the line above into a heading', () => {
    expect(escapeMarkdown('---')).toBe('\\---');
    expect(escapeMarkdown('==')).toBe('\\==');
    expect(escapeMarkdown('  =  ')).toBe('  \\=  ');
    expect(escapeMarkdown('--> next')).toBe('--\\> next');
    const markdown = toMarkdown('a.pdf', [entry({ subtype: 'Text', comment: 'Done\n---' })]);
    expect(markdown).toContain('  Done\n  \\---\n');
  });
});

const sampleList: Annotation[] = [
  entry({
    id: '1R',
    page: 1,
    author: 'Ana',
    date: '2024-01-15 10:30 UTC',
    highlighted: 'growth was 4%',
    comment: 'Source?\n\nCheck *table 2*.',
  }),
  entry({ id: '2R', page: 1, subtype: 'Text', author: 'Ben', comment: 'Agreed', replyTo: '1R' }),
  entry({ page: 4, subtype: 'Text', comment: '=SUM(A1) "quoted", ok' }),
];

describe('toMarkdown', () => {
  it('writes a heading per page and nests replies', () => {
    expect(toMarkdown('report_v2.pdf', sampleList)).toBe(
      [
        '# Annotations in report\\_v2.pdf',
        '',
        '3 annotations on 2 pages.',
        '',
        '## Page 1',
        '',
        '- **Highlight** by Ana, 2024-01-15 10:30 UTC',
        '  > growth was 4%',
        '',
        '  Source?',
        '',
        '  Check \\*table 2\\*.',
        '  - **Reply** by Ben',
        '    Agreed',
        '',
        '## Page 4',
        '',
        '- **Note**',
        '  =SUM(A1) "quoted", ok',
        '',
      ].join('\n'),
    );
  });
});

describe('toCsv', () => {
  it('writes UTF-8 CSV with quoting, CRLF and formula protection', () => {
    const csv = toCsv(sampleList);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv.slice(1).split('\r\n')[0]).toBe('Page,Type,Author,Date,Highlighted text,Comment');
    expect(csv).toContain(
      '1,Highlight,Ana,2024-01-15 10:30 UTC,growth was 4%,"Source?\r\n\r\nCheck *table 2*."',
    );
    expect(csv).toContain('1,Reply,Ben,,,Agreed');
    expect(csv).toContain(`4,Note,,,,"'=SUM(A1) ""quoted"", ok"`);
    expect(csv.endsWith('\r\n')).toBe(true);
  });
});

describe('exportAnnotations', () => {
  it('names the file after the PDF and the format', () => {
    expect(exportAnnotations('Draft.v3.pdf', sampleList, { format: 'csv' })).toMatchObject({
      name: 'Draft.v3-annotations.csv',
      mime: 'text/csv',
      count: 3,
    });
    expect(exportAnnotations('notes', sampleList, { format: 'markdown' }).name).toBe(
      'notes-annotations.md',
    );
  });

  it('says plainly when there is nothing to export', () => {
    expect(() => exportAnnotations('clean.pdf', [], { format: 'markdown' })).toThrow(
      'clean.pdf has no highlights, comments or notes.',
    );
  });
});

describe('readAnnotations', () => {
  function fakePdf(pages: unknown[][]) {
    const destroy = vi.fn(async () => undefined);
    const document = {
      numPages: pages.length,
      getPage: vi.fn(async (number: number) => ({
        getAnnotations: vi.fn(async () => pages[number - 1]),
        cleanup: vi.fn(),
      })),
      loadingTask: { destroy },
    };
    vi.mocked(openPdf).mockResolvedValueOnce(document as never);
    return { document, destroy };
  }

  it('reads every page, reports progress and closes the document', async () => {
    const { destroy } = fakePdf([
      [raw({ contentsObj: { str: 'one' } }), raw({ subtype: 'Link' })],
      [],
      [raw({ subtype: 'Text', contentsObj: { str: 'three' } })],
    ]);
    const pages: number[] = [];
    const list = await readAnnotations(new Uint8Array(1), { onPage: (page) => pages.push(page) });
    expect(list.map((item) => [item.page, item.comment])).toEqual([
      [1, 'one'],
      [3, 'three'],
    ]);
    expect(pages).toEqual([1, 2, 3]);
    expect(destroy).toHaveBeenCalled();
  });

  it('stops when cancelled and still closes the document', async () => {
    const { destroy } = fakePdf([[raw({})]]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      readAnnotations(new Uint8Array(1), { signal: controller.signal }),
    ).rejects.toThrow();
    expect(destroy).toHaveBeenCalled();
  });

  it('handles a page with thousands of annotations', async () => {
    const many = Array.from({ length: 5000 }, (_, index) =>
      raw({ rect: [0, index, 10, index + 5], contentsObj: { str: `c${index}` } }),
    );
    fakePdf([many]);
    const list = await readAnnotations(new Uint8Array(1));
    expect(list).toHaveLength(5000);
    expect(list[0]?.comment).toBe('c4999');
  });
});
