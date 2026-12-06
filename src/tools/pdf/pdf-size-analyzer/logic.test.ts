import { deflateSync } from 'node:zlib';
import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { CATEGORIES, analyzeSize, formatPages, sizeReadout, type SizeAnalysis } from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

/** Filler bytes. Stored sizes are taken from what is written, so they need not be random. */
function noise(length: number, seed = 7): Uint8Array {
  const out = new Uint8Array(length);
  let state = seed;
  for (let index = 0; index < length; index += 1) {
    state = (state * 1103515245 + 12345) >>> 0;
    out[index] = state >>> 24;
  }
  return out;
}

const IMAGE = deflateSync(noise(120 * 80 * 3));
const FONT_PROGRAM = noise(30_000, 3);
const FORM_BODY = new TextEncoder().encode('0 0 m 10 10 l S\n'.repeat(500));

/** Three pages: an image on page 2, a font on page 1, a drawing reused on pages 1 and 3. */
async function makeSample(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create({ updateMetadata: false });
  const { context } = pdf;
  const pages = [pdf.addPage([300, 300]), pdf.addPage([300, 300]), pdf.addPage([300, 300])];

  const image = context.register(
    context.stream(IMAGE, {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 120,
      Height: 80,
      ColorSpace: 'DeviceRGB',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
    }),
  );
  pages[1]?.node.setXObject(PDFName.of('Im1'), image);

  const fontFile = context.register(context.stream(FONT_PROGRAM, { Length1: FONT_PROGRAM.length }));
  const descriptor = context.register(
    context.obj({ Type: 'FontDescriptor', FontName: 'ABCDEF+Noto Sans', FontFile2: fontFile }),
  );
  const font = context.register(
    context.obj({
      Type: 'Font',
      Subtype: 'TrueType',
      BaseFont: 'ABCDEF+Noto Sans',
      FontDescriptor: descriptor,
    }),
  );
  pages[0]?.node.setFontDictionary(PDFName.of('F1'), font);

  // The reused drawing is reached through another drawing on page 3.
  const form = context.register(
    context.stream(FORM_BODY, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 10, 10] }),
  );
  const wrapper = context.register(
    context.stream('/Fm1 Do', {
      Type: 'XObject',
      Subtype: 'Form',
      BBox: [0, 0, 10, 10],
      Resources: { XObject: { Fm1: form } },
    }),
  );
  pages[0]?.node.setXObject(PDFName.of('Fm1'), form);
  pages[2]?.node.setXObject(PDFName.of('Wr1'), wrapper);
  pages[0]?.drawText('Hello', { x: 10, y: 10, size: 12 });
  await pdf.attach(noise(5000, 11), 'data.bin', { mimeType: 'application/octet-stream' });
  return pdf.save();
}

describe('analyzeSize', () => {
  it('counts each kind at its exact stored size', async () => {
    const data = await makeSample();
    const analysis = await analyzeSize(data);
    expect(analysis.fileBytes).toBe(data.length);
    expect(analysis.pageCount).toBe(3);
    expect(analysis.totals.images).toEqual({ bytes: IMAGE.length, count: 1 });
    expect(analysis.totals.fonts).toEqual({ bytes: FONT_PROGRAM.length, count: 1 });
    expect(analysis.totals.forms.count).toBe(2);
    expect(analysis.totals.forms.bytes).toBe(FORM_BODY.length + '/Fm1 Do'.length);
    expect(analysis.totals.attachments.count).toBe(1);
    expect(analysis.totals.content.count).toBeGreaterThanOrEqual(1);
  });

  it('counts page content held in an indirect array as content', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    const { context } = pdf;
    const page = pdf.addPage([200, 200]);
    const first = context.register(context.stream('0 0 m 50 50 l S'));
    const second = context.register(context.stream('10 10 m 90 90 l S'));
    page.node.set(PDFName.of('Contents'), context.register(context.obj([first, second])));
    const analysis = await analyzeSize(await pdf.save());
    expect(analysis.totals.content).toEqual({ bytes: 15 + 17, count: 2 });
    expect(analysis.totals.otherStreams.count).toBe(0);
  });

  it('accounts for every byte of the file', async () => {
    const analysis = await analyzeSize(await makeSample());
    const streams = CATEGORIES.reduce((sum, category) => sum + analysis.totals[category].bytes, 0);
    expect(streams + analysis.structureBytes).toBe(analysis.fileBytes);
    expect(analysis.structureBytes).toBeGreaterThan(0);
  });

  it('lists the largest objects with details and the pages that use them', async () => {
    const analysis = await analyzeSize(await makeSample());
    const [first, , third] = analysis.largest;
    expect(first).toMatchObject({
      category: 'fonts',
      name: 'Noto Sans',
      bytes: FONT_PROGRAM.length,
    });
    expect(third).toMatchObject({
      bytes: IMAGE.length,
      category: 'images',
      width: 120,
      height: 80,
      encoding: 'FlateDecode',
      pages: [2],
    });
    const forms = analysis.largest.filter((entry) => entry.category === 'forms');
    expect(forms.find((entry) => entry.bytes === FORM_BODY.length)?.pages).toEqual([1, 3]);
    const content = analysis.largest.find((entry) => entry.category === 'content');
    expect(content?.pages).toEqual([1]);
  });

  it('flags large uncompressed data, but not attachments', async () => {
    const analysis = await analyzeSize(await makeSample());
    // The font program and the reused drawing are both stored raw; only the font is over 16 KB.
    expect(analysis.uncompressed).toEqual({ count: 1, bytes: FONT_PROGRAM.length });
  });

  it('handles a bare one-page file', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    pdf.addPage();
    const analysis = await analyzeSize(await pdf.save());
    expect(analysis.streamCount).toBe(0);
    expect(analysis.structureBytes).toBe(analysis.fileBytes);
    expect(sizeReadout(analysis).summary?.text).toMatch(/Largest share: Structure and index, 100%/);
  });

  it('copes with many pages', async () => {
    const pdf = await PDFDocument.create({ updateMetadata: false });
    for (let index = 0; index < 2000; index += 1) pdf.addPage([50, 50]).drawText(String(index));
    const analysis = await analyzeSize(await pdf.save());
    expect(analysis.pageCount).toBe(2000);
    expect(analysis.totals.content.count).toBe(2000);
    expect(analysis.largest).toHaveLength(25);
  });

  it('refuses something that is not a PDF', async () => {
    await expect(analyzeSize(new TextEncoder().encode('hello'))).rejects.toThrow(/PDF/);
  });
});

describe('formatPages', () => {
  it('joins runs of pages', () => {
    expect(formatPages([])).toBe('—');
    expect(formatPages([4])).toBe('4');
    expect(formatPages([1, 2, 3, 5, 7, 8])).toBe('1–3, 5, 7–8');
  });

  it('cuts a long list short', () => {
    const odd = Array.from({ length: 20 }, (_, index) => index * 2 + 1);
    expect(formatPages(odd)).toBe('1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23 and 8 more');
  });
});

describe('sizeReadout', () => {
  const base = (
    overrides: Partial<SizeAnalysis['totals']>,
    structureBytes = 1000,
  ): SizeAnalysis => {
    const totals = Object.fromEntries(
      CATEGORIES.map((category) => [category, { bytes: 0, count: 0 }]),
    ) as SizeAnalysis['totals'];
    Object.assign(totals, overrides);
    const streams = Object.values(totals).reduce((sum, item) => sum + item.bytes, 0);
    return {
      fileBytes: streams + structureBytes,
      pageCount: 4,
      totals,
      structureBytes,
      largest: [],
      streamCount: 0,
      uncompressed: { count: 0, bytes: 0 },
    };
  };

  it('leads with the largest share and sorts the breakdown', () => {
    const readout = sizeReadout(
      base({ images: { bytes: 9000, count: 3 }, fonts: { bytes: 0, count: 0 } }),
    );
    expect(readout.summary?.text).toBe('9.77 KB in all. Largest share: Images, 90%.');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.map((row) => row[0])).toEqual([
      'Images',
      'Structure and index',
    ]);
  });

  it('gives advice only where it applies', () => {
    const notes = (analysis: SizeAnalysis) =>
      sizeReadout(analysis)
        .sections.filter((section) => section.kind === 'note')
        .map((section) => (section.kind === 'note' ? section.text : ''));
    expect(
      notes(base({ images: { bytes: 9000, count: 1 } })).some((text) =>
        text.startsWith('Images are most'),
      ),
    ).toBe(true);
    expect(
      notes(base({ fonts: { bytes: 4000, count: 2 } }, 6000)).some((text) =>
        text.startsWith('Fonts take'),
      ),
    ).toBe(true);
    const plain = notes(base({ content: { bytes: 400, count: 1 } }, 600));
    expect(plain).toHaveLength(1);
  });

  it('shows small shares with a decimal', () => {
    const analysis = base({ images: { bytes: 5, count: 1 } }, 995);
    const table = sizeReadout(analysis).sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[1]).toEqual(['Images', '1', '5 B', '0.5%']);
  });
});
