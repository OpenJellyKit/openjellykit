import { PDFDocument, PDFRawStream, decodePDFRawStream, degrees } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { pagesToStamp, stampDate, stampLine } from './logic';
import { fields, type Options } from './options';

const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

const defaults = defaultValues(fields);
const opts = (changes: Partial<Options> = {}): Options => ({ ...defaults, ...changes });
const NOW = new Date(2026, 11, 5, 23, 59);

async function makePdf(pageCount: number, size: [number, number] = [595, 842]) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pageCount; page += 1) pdf.addPage(size);
  return pdf.save();
}

async function pageContents(data: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(data);
  return document.getPages().map((page) => {
    const contents = page.node.normalizedEntries().Contents;
    const parts: string[] = [];
    for (let i = 0; i < (contents?.size() ?? 0); i += 1) {
      const stream = contents && document.context.lookup(contents.get(i));
      if (stream instanceof PDFRawStream) {
        parts.push(Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1'));
      }
    }
    return parts.join('\n');
  });
}

const hex = (text: string) => `<${Buffer.from(text, 'latin1').toString('hex').toUpperCase()}>`;

describe('stampLine', () => {
  it('prints today in each format, from the local calendar', () => {
    expect(stampLine(opts(), NOW)).toBe('5 December 2026');
    expect(stampLine(opts({ format: 'iso' }), NOW)).toBe('2026-12-05');
    expect(stampLine(opts({ format: 'mdy-slash' }), NOW)).toBe('12/05/2026');
    expect(stampLine(opts({ format: 'dmy-dot' }), NOW)).toBe('05.12.2026');
  });

  it('prints a chosen date with words in front', () => {
    expect(
      stampLine(opts({ source: 'chosen', date: '2024-02-29', before: '  Received: ' }), NOW),
    ).toBe('Received: 29 February 2024');
    expect(stampLine(opts({ source: 'chosen', date: '2026-1-9', format: 'long-us' }), NOW)).toBe(
      'January 9, 2026',
    );
  });

  it('reads full-width digits and odd dashes, and keeps century and leap rules', () => {
    const chosen = (date: string) => opts({ source: 'chosen', date, format: 'iso' });
    expect(stampLine(chosen('２０２６／０３／３１'), NOW)).toBe('2026-03-31');
    expect(stampLine(chosen('2026–3–1'), NOW)).toBe('2026-03-01');
    expect(stampLine(chosen('2000-02-29'), NOW)).toBe('2000-02-29');
    expect(() => stampLine(chosen('1900-02-29'), NOW)).toThrow('does not exist');
    expect(() => stampLine(chosen('2026-04-31'), NOW)).toThrow('does not exist');
    expect(() => stampLine(chosen('0000-01-01'), NOW)).toThrow('does not exist');
    expect(stampLine(chosen('0099-01-01'), NOW)).toBe('0099-01-01');
  });

  it('refuses a missing or impossible chosen date', () => {
    expect(() => stampLine(opts({ source: 'chosen', date: '' }), NOW)).toThrow('Enter a date.');
    expect(() => stampLine(opts({ source: 'chosen', date: '2025-02-29' }), NOW)).toThrow(
      '2025-02-29 does not exist in the calendar.',
    );
    expect(() => stampLine(opts({ source: 'chosen', date: 'yesterday' }), NOW)).toThrow(
      '“yesterday” is not a date.',
    );
  });
});

describe('pagesToStamp', () => {
  it('reads every page, the first page and typed lists', () => {
    expect(pagesToStamp(opts(), 3)).toEqual([0, 1, 2]);
    expect(pagesToStamp(opts({ select: 'first' }), 3)).toEqual([0]);
    expect(pagesToStamp(opts({ select: 'list', pages: 'last, 1' }), 3)).toEqual([0, 2]);
    expect(() => pagesToStamp(opts({ select: 'list', pages: '0' }), 3)).toThrow(
      '“0” is not a page number.',
    );
  });
});

describe('stampDate', () => {
  it('stamps the date on every page', async () => {
    const output = await stampDate(await makePdf(2), 'Invoice.pdf', opts({ before: 'Paid' }), {
      now: NOW,
    });
    expect(output.name).toBe('Invoice-dated.pdf');
    expect(output.text).toBe('Paid 5 December 2026');
    const pages = await pageContents(output.data);
    expect(pages[0]).toContain(hex('Paid 5 December 2026'));
    expect(pages[1]).toContain(hex('Paid 5 December 2026'));
  });

  it('stamps only the first page when asked', async () => {
    const output = await stampDate(await makePdf(2), 'a.pdf', opts({ select: 'first' }), {
      now: NOW,
    });
    expect(output.stamped).toBe(1);
    const pages = await pageContents(output.data);
    expect(pages[1] ?? '').not.toContain('Tj');
  });

  it('shrinks the stamp on a page too small for it', async () => {
    const output = await stampDate(
      await makePdf(1, [100, 100]),
      'tiny.pdf',
      opts({ fontSize: 72, margin: 5 }),
      { now: NOW },
    );
    const [page] = await pageContents(output.data);
    const size = Number(/ ([\d.]+) Tf/.exec(page ?? '')?.[1]);
    expect(size).toBeGreaterThan(5);
    expect(size).toBeLessThan(72);
  });

  it('works on a page turned sideways', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]).setRotation(degrees(270));
    const output = await stampDate(await pdf.save(), 'a.pdf', opts(), { now: NOW });
    const [page] = await pageContents(output.data);
    // Turned 270: the text runs down the page, so its matrix is a quarter turn clockwise.
    expect(page).toMatch(/-?[\d.e-]+ -1 1 -?[\d.e-]+ [\d.]+ [\d.]+ Tm/);
  });

  it('refuses words it cannot draw without a rasterizer', async () => {
    await expect(
      stampDate(await makePdf(1), 'a.pdf', opts({ before: 'Получено' }), { now: NOW }),
    ).rejects.toThrow('The standard PDF font cannot draw');
  });
});
