import { crc32, deflateSync } from 'node:zlib';
import { PDFDocument, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { addHeaderFooter, pagesToStamp, slotTexts } from './logic';
import { fields, type Options } from './options';

const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

const defaults = defaultValues(fields);
const opts = (changes: Partial<Options> = {}): Options => ({ ...defaults, ...changes });
const NOW = new Date(2026, 11, 5, 9, 30);

async function makePdf(pageCount: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < pageCount; page += 1) pdf.addPage([595, 842]);
  return pdf.save();
}

/** Every page's decoded content after saving. */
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

function onePixelPng(): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.from([0, 0, 0, 0, 0]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const rasterize = vi.fn(async (text: string, style: { fontSize: number }) => ({
  png: onePixelPng(),
  width: Array.from(text).length * style.fontSize * 0.6,
  ascent: style.fontSize,
  descent: style.fontSize * 0.25,
}));

describe('slotTexts', () => {
  const context = { fileName: 'Annual Report.PDF', pageCount: 12, today: '5 December 2026' };

  it('fills every placeholder', () => {
    const texts = slotTexts(
      opts({ headerLeft: '{name}', headerRight: '{date}', footerCenter: 'Page {page} of {pages}' }),
      2,
      context,
    );
    expect([...texts]).toEqual([
      ['top-left', 'Annual Report'],
      ['top-right', '5 December 2026'],
      ['bottom-center', 'Page 3 of 12'],
    ]);
  });

  it('counts from the first-page number, so a cover can be page 0', () => {
    const texts = slotTexts(opts({ firstNumber: 0 }), 1, context);
    expect(texts.get('bottom-center')).toBe('Page 1 of 11');
    expect(slotTexts(opts({ firstNumber: 101 }), 0, context).get('bottom-center')).toBe(
      'Page 101 of 112',
    );
  });

  it('skips empty and blank boxes', () => {
    expect(slotTexts(opts({ footerCenter: '   ', headerCenter: 'Draft' }), 0, context).size).toBe(
      1,
    );
  });
});

describe('pagesToStamp', () => {
  it('reads all, odd, even and typed lists', () => {
    expect(pagesToStamp(opts(), 4)).toEqual([0, 1, 2, 3]);
    expect(pagesToStamp(opts({ select: 'even' }), 5)).toEqual([1, 3]);
    expect(pagesToStamp(opts({ select: 'list', pages: '2-' }), 4)).toEqual([1, 2, 3]);
    expect(pagesToStamp(opts({ select: 'list', pages: '3, 1, 3' }), 4)).toEqual([0, 2]);
    expect(() => pagesToStamp(opts({ select: 'list', pages: '9' }), 4)).toThrow(
      'goes past the end',
    );
  });
});

describe('addHeaderFooter', () => {
  it('writes the default “Page n of N” footer on every page', async () => {
    const output = await addHeaderFooter(await makePdf(3), 'report.pdf', opts(), { now: NOW });
    expect(output.name).toBe('report-header-footer.pdf');
    expect(output.stamped).toBe(3);
    const pages = await pageContents(output.data);
    expect(pages[0]).toContain(hex('Page 1 of 3'));
    expect(pages[2]).toContain(hex('Page 3 of 3'));
  });

  it('fills the date and file name, and leaves out pages not chosen', async () => {
    const output = await addHeaderFooter(
      await makePdf(3),
      'Minutes.pdf',
      opts({
        headerLeft: '{name}',
        headerRight: '{date}',
        dateFormat: 'iso',
        select: 'list',
        pages: '2-',
        firstNumber: 0,
      }),
      { now: NOW },
    );
    const pages = await pageContents(output.data);
    expect(pages[0]).not.toContain('Tj');
    expect(pages[1]).toContain(hex('Minutes'));
    expect(pages[1]).toContain(hex('2026-12-05'));
    expect(pages[1]).toContain(hex('Page 1 of 2'));
  });

  it('draws other scripts as an image and keeps the digits as text', async () => {
    rasterize.mockClear();
    const output = await addHeaderFooter(
      await makePdf(2),
      'doc.pdf',
      opts({ footerCenter: 'Страница {page} из {pages}' }),
      { rasterize, now: NOW },
    );
    // "Страница " and "из " are each drawn once and reused on both pages.
    expect(rasterize).toHaveBeenCalledTimes(2);
    const pages = await pageContents(output.data);
    expect(pages[1]).toContain(hex('2 '));
    expect(pages[1]).toMatch(/\/Image\S* Do/);
  });

  it('refuses text it cannot draw without a rasterizer, naming the characters', async () => {
    await expect(
      addHeaderFooter(await makePdf(1), 'a.pdf', opts({ headerCenter: 'Zażółć' })),
    ).rejects.toThrow('The standard PDF font cannot draw ż ł ć.');
  });

  it('refuses six empty boxes and a mistyped placeholder', async () => {
    const blank = opts({ footerCenter: '' });
    await expect(addHeaderFooter(await makePdf(1), 'a.pdf', blank)).rejects.toThrow(
      'All six header and footer boxes are empty.',
    );
    await expect(
      addHeaderFooter(await makePdf(1), 'a.pdf', opts({ footerCenter: 'Page {pgae}' })),
    ).rejects.toThrow('“{pgae}” is not a placeholder this tool knows.');
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(
      addHeaderFooter(new TextEncoder().encode('hello'), 'a.pdf', opts()),
    ).rejects.toThrow(/PDF/);
  });

  it('shrinks a box too long for the page so none of it runs off the edge', async () => {
    const text = 'A'.repeat(250);
    const output = await addHeaderFooter(
      await makePdf(1),
      'a.pdf',
      opts({ headerLeft: text, footerCenter: '' }),
      { now: NOW },
    );
    const [page = ''] = await pageContents(output.data);
    const size = Number(/ (\d+(?:\.\d+)?) Tf/.exec(page)?.[1]);
    const x = Number(/ (-?\d+(?:\.\d+)?) -?\d+(?:\.\d+)? Tm/.exec(page)?.[1]);
    expect(size).toBeLessThan(10);
    const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
    expect(x + font.widthOfTextAtSize(text, size)).toBeLessThanOrEqual(595 - 28);
  });

  it('stamps a long document', async () => {
    const output = await addHeaderFooter(await makePdf(400), 'big.pdf', opts(), { now: NOW });
    expect(output.stamped).toBe(400);
    const pages = await pageContents(output.data);
    expect(pages[399]).toContain(hex('Page 400 of 400'));
  });
});
