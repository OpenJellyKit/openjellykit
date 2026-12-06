import { PDFDocument } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { countPages, interleaveScans, weaveOrder } from './logic';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

/** Page n is n * 10 points wide; `height` tells the two files apart. */
async function makePdf(pageCount: number, height: number): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (let page = 1; page <= pageCount; page += 1) pdf.addPage([page * 10, height]);
  return pdf.save();
}

/** "F1", "B3"…: which file and which page each page of the result came from. */
async function labels(data: Uint8Array): Promise<string[]> {
  return (await PDFDocument.load(data))
    .getPages()
    .map((page) => `${page.getHeight() === 100 ? 'F' : 'B'}${page.getWidth() / 10}`);
}

const short = (order: ReturnType<typeof weaveOrder>) =>
  order.map(({ from, index }) => `${from === 0 ? 'F' : 'B'}${index + 1}`);

describe('weaveOrder', () => {
  it('alternates fronts and backs in order', () => {
    expect(short(weaveOrder(3, 3, false))).toEqual(['F1', 'B1', 'F2', 'B2', 'F3', 'B3']);
  });

  it('reads the backs from the last page when they were scanned reversed', () => {
    expect(short(weaveOrder(3, 3, true))).toEqual(['F1', 'B3', 'F2', 'B2', 'F3', 'B1']);
  });

  it('appends what is left of the longer file', () => {
    expect(short(weaveOrder(3, 2, true))).toEqual(['F1', 'B2', 'F2', 'B1', 'F3']);
    expect(short(weaveOrder(1, 3, false))).toEqual(['F1', 'B1', 'B2', 'B3']);
  });

  it('handles single pages', () => {
    expect(short(weaveOrder(1, 1, true))).toEqual(['F1', 'B1']);
  });

  it('keeps every page exactly once', () => {
    for (const [fronts, backs] of [
      [5, 5],
      [7, 2],
      [2, 9],
      [400, 399],
    ] as const) {
      for (const reverse of [false, true]) {
        const order = weaveOrder(fronts, backs, reverse);
        expect(order).toHaveLength(fronts + backs);
        expect(new Set(order.map(({ from, index }) => `${from}:${index}`)).size).toBe(
          fronts + backs,
        );
      }
    }
  });
});

describe('interleaveScans', () => {
  it('weaves two files into one named after the fronts', async () => {
    const output = await interleaveScans(
      [
        { name: 'Vorderseiten.pdf', data: await makePdf(3, 100) },
        { name: 'Rückseiten.pdf', data: await makePdf(3, 200) },
      ],
      { reverseBacks: true },
    );
    expect(output.name).toBe('Vorderseiten-interleaved.pdf');
    expect(output.pages).toBe(6);
    expect(await labels(output.data)).toEqual(['F1', 'B3', 'F2', 'B2', 'F3', 'B1']);
  });

  it('keeps the backs in order when told to', async () => {
    const output = await interleaveScans(
      [
        { name: 'a.pdf', data: await makePdf(2, 100) },
        { name: 'b.pdf', data: await makePdf(2, 200) },
      ],
      { reverseBacks: false },
    );
    expect(await labels(output.data)).toEqual(['F1', 'B1', 'F2', 'B2']);
  });

  it('names the file that cannot be read', async () => {
    await expect(
      interleaveScans(
        [
          { name: 'fronts.pdf', data: await makePdf(1, 100) },
          { name: 'backs.pdf', data: new TextEncoder().encode('not a pdf') },
        ],
        { reverseBacks: true },
      ),
    ).rejects.toThrow('backs.pdf could not be read as a PDF.');
  });

  it('needs exactly two files', async () => {
    const one = [{ name: 'a.pdf', data: await makePdf(1, 100) }];
    await expect(interleaveScans(one, { reverseBacks: true })).rejects.toThrow(
      'Add two PDFs: the fronts first, then the backs.',
    );
    await expect(interleaveScans([...one, ...one, ...one], { reverseBacks: true })).rejects.toThrow(
      'Add two PDFs: the fronts first, then the backs.',
    );
  });

  it('reports each file as it is read, and stops when cancelled', async () => {
    const steps: string[] = [];
    const controller = new AbortController();
    const files = [
      { name: 'a.pdf', data: await makePdf(1, 100) },
      { name: 'b.pdf', data: await makePdf(1, 200) },
    ];
    await interleaveScans(files, { reverseBacks: true }, { onStep: (name) => steps.push(name) });
    expect(steps).toEqual(['a.pdf', 'b.pdf']);
    controller.abort();
    await expect(
      interleaveScans(files, { reverseBacks: true }, { signal: controller.signal }),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages({ name: 'a.pdf', data: await makePdf(5, 100) })).toBe(5);
  });
});
