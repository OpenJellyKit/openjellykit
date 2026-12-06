import { crc32, deflateSync } from 'node:zlib';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { pagesToStamp, watermarkPdf, watermarkStamp } from './logic';
import { fields, type Options } from './options';

const pdfjs = vi.hoisted(() => ({ openPdf: vi.fn() }));
vi.mock('@/lib/vendor/pdfjs', () => pdfjs);

const defaults = defaultValues(fields);
const opts = (changes: Partial<Options> = {}): Options => ({ ...defaults, ...changes });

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
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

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

describe('watermarkStamp', () => {
  it('turns the options into one stamp, in points and fractions', () => {
    expect(watermarkStamp(opts())).toEqual({
      text: 'CONFIDENTIAL',
      anchor: 'center',
      margin: expect.closeTo(28.35, 2),
      fontSize: 64,
      color: '#c62828',
      bold: true,
      opacity: 0.25,
      angle: 45,
      fit: true,
    });
    const tiled = watermarkStamp(opts({ layout: 'tiled', gap: 25.4 }));
    expect(tiled.tile?.gap).toBeCloseTo(72);
    expect(tiled.fit).toBeUndefined();
    expect(tiled.margin).toBe(0);
  });

  it('refuses empty text and flattens line breaks', () => {
    expect(() => watermarkStamp(opts({ text: ' \n ' }))).toThrow('Type the watermark text first.');
    expect(watermarkStamp(opts({ text: 'NOT\nFOR SALE' })).text).toBe('NOT FOR SALE');
  });
});

describe('pagesToStamp', () => {
  it('reads all, odd, even and typed lists', () => {
    expect(pagesToStamp(opts({ select: 'odd' }), 5)).toEqual([0, 2, 4]);
    expect(pagesToStamp(opts({ select: 'list', pages: '5-3' }), 5)).toEqual([2, 3, 4]);
  });
});

describe('watermarkPdf', () => {
  it('draws one see-through, diagonal watermark per page', async () => {
    const output = await watermarkPdf(await makePdf(2), 'Plan.pdf', opts());
    expect(output.name).toBe('Plan-watermarked.pdf');
    expect(output.stamped).toBe(2);
    for (const page of await pageContents(output.data)) {
      expect(count(page, hex('CONFIDENTIAL'))).toBe(1);
      expect(page).toMatch(/\/GS\S* gs/);
      // A 45-degree text matrix: cos and sin both about 0.7071.
      expect(page).toMatch(/0\.7071\d* 0\.7071\d* -0\.7071\d* 0\.7071\d* [\d.]+ [\d.]+ Tm/);
    }
  });

  it('tiles the watermark across the page', async () => {
    const output = await watermarkPdf(
      await makePdf(1),
      'a.pdf',
      opts({ layout: 'tiled', text: 'COPY', fontSize: 24, gap: 20 }),
    );
    const [page] = await pageContents(output.data);
    expect(count(page ?? '', hex('COPY'))).toBeGreaterThan(15);
  });

  it('refuses a tile setting that would flood the page', async () => {
    await expect(
      watermarkPdf(
        await makePdf(1),
        'a.pdf',
        opts({ layout: 'tiled', text: '.', fontSize: 8, gap: 5, angle: 0 }),
      ),
    ).rejects.toThrow('more than this tool draws');
  });

  it('never draws more copies than the limit on a large page', async () => {
    const a0 = await makePdf(1, [2384, 3370]);
    for (const fontSize of [20, 24, 30, 40]) {
      try {
        const output = await watermarkPdf(
          a0,
          'a0.pdf',
          opts({ layout: 'tiled', text: 'DRAFT', fontSize, gap: 5, angle: 30 }),
        );
        const [page] = await pageContents(output.data);
        expect(count(page ?? '', hex('DRAFT'))).toBeLessThanOrEqual(600);
      } catch (error) {
        expect(String(error)).toContain('more than this tool draws');
      }
    }
  });

  it('draws other scripts as an image when it has a rasterizer', async () => {
    const rasterize = vi.fn(async () => ({
      png: onePixelPng(),
      width: 200,
      ascent: 50,
      descent: 12,
    }));
    const output = await watermarkPdf(await makePdf(1), 'a.pdf', opts({ text: 'ЧЕРНОВИК' }), {
      rasterize,
    });
    expect(rasterize).toHaveBeenCalledWith('ЧЕРНОВИК', {
      fontSize: 64,
      bold: true,
      color: '#c62828',
    });
    const [page] = await pageContents(output.data);
    expect(page).toMatch(/\/Image\S* Do/);
    expect(page).not.toContain('Tj');
  });

  it('only marks the chosen pages', async () => {
    const output = await watermarkPdf(await makePdf(3), 'a.pdf', opts({ select: 'even' }));
    const pages = await pageContents(output.data);
    expect(pages[0]).not.toContain('Tj');
    expect(pages[1]).toContain(hex('CONFIDENTIAL'));
    expect(pages[2]).not.toContain('Tj');
  });

  it('refuses a file that is not a PDF', async () => {
    await expect(watermarkPdf(new Uint8Array([1, 2, 3]), 'a.pdf', opts())).rejects.toThrow(/PDF/);
  });
});
