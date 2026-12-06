import { PDFDocument, PDFName } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { partNames, planParts, splitBySize, targetBytes, type Probe } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  size: 10,
  unit: 'mb',
  ...overrides,
});

/** A probe whose sizes add up: a fixed overhead plus each page's own bytes. */
function additive(pageSizes: number[], overhead = 100) {
  const calls: [number, number][] = [];
  const probe: Probe = async (first, last) => {
    calls.push([first, last]);
    let size = overhead;
    for (let page = first; page <= last; page += 1) size += pageSizes[page] ?? 0;
    return new Uint8Array(size);
  };
  return { probe, calls };
}

/** Checks that parts cover every page once, in order, and that each is as long as it can be. */
function expectGoodParts(
  parts: { first: number; last: number; data: Uint8Array; oversize: boolean }[],
  pageSizes: number[],
  target: number,
) {
  let next = 0;
  for (const part of parts) {
    expect(part.first).toBe(next);
    expect(part.last).toBeGreaterThanOrEqual(part.first);
    if (part.oversize) expect(part.last).toBe(part.first);
    else expect(part.data.length).toBeLessThanOrEqual(target);
    const following = pageSizes[part.last + 1];
    if (!part.oversize && following !== undefined) {
      expect(part.data.length + following).toBeGreaterThan(target);
    }
    next = part.last + 1;
  }
  expect(next).toBe(pageSizes.length);
}

describe('targetBytes', () => {
  it('reads megabytes and kilobytes as binary multiples', () => {
    expect(targetBytes(options())).toBe(10 * 1024 * 1024);
    expect(targetBytes(options({ size: 500, unit: 'kb' }))).toBe(512_000);
    expect(targetBytes(options({ size: 1.5 }))).toBe(1_572_864);
  });

  it('refuses sizes outside 20 KB to 2,000 MB', () => {
    for (const size of [19, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => targetBytes(options({ size, unit: 'kb' }))).toThrow(
        'Choose a size from 20 KB to 2,000 MB.',
      );
    }
    expect(() => targetBytes(options({ size: 2001 }))).toThrow('Choose a size');
    expect(targetBytes(options({ size: 20, unit: 'kb' }))).toBe(20_480);
    expect(targetBytes(options({ size: 2000 }))).toBe(2000 * 1024 * 1024);
  });
});

describe('planParts', () => {
  it('fills each part as far as the target allows', async () => {
    const sizes = [300, 300, 300, 300, 300, 300, 300];
    const { probe } = additive(sizes);
    const parts = await planParts(sizes.length, 1000, probe, 300);
    expect(parts.map((part) => [part.first, part.last])).toEqual([
      [0, 2],
      [3, 5],
      [6, 6],
    ]);
    expectGoodParts(parts, sizes, 1000);
  });

  it('gives a page larger than the target a part of its own, marked', async () => {
    const sizes = [100, 5000, 100, 100];
    const parts = await planParts(sizes.length, 1000, additive(sizes).probe, 1000);
    expect(parts.map((part) => [part.first, part.last, part.oversize])).toEqual([
      [0, 0, false],
      [1, 1, true],
      [2, 3, false],
    ]);
    expect(parts[1]?.data.length).toBe(5100);
  });

  it('keeps everything in one part when it all fits', async () => {
    const sizes = Array.from({ length: 50 }, () => 10);
    const { probe, calls } = additive(sizes);
    const parts = await planParts(sizes.length, 1_000_000, probe, 10);
    expect(parts).toHaveLength(1);
    expect(calls).toEqual([[0, 49]]);
  });

  it('finds correct parts for uneven pages, whatever the first guess', async () => {
    let seed = 7;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31;
    for (const guess of [1, 50, 400, 10_000]) {
      const sizes = Array.from({ length: 300 }, () => Math.floor(random() * 900) + 1);
      const parts = await planParts(sizes.length, 5000, additive(sizes).probe, guess);
      expectGoodParts(parts, sizes, 5000);
    }
  });

  it('stays correct when a longer run saves smaller than a shorter one', async () => {
    // Shared resources can make sizes jump about; every part must still be measured and fit.
    const probe: Probe = async (first, last) =>
      new Uint8Array(500 + (last - first + 1) * 90 + ((last * 7919) % 400));
    const parts = await planParts(5000, 2000, probe, 90);
    let next = 0;
    for (const part of parts) {
      expect(part.first).toBe(next);
      expect(part.oversize).toBe(false);
      expect(part.data.length).toBeLessThanOrEqual(2000);
      next = part.last + 1;
    }
    expect(next).toBe(5000);
  });

  it('takes a run that lands exactly on the target', async () => {
    const sizes = [450, 450, 450, 450];
    const parts = await planParts(sizes.length, 1000, additive(sizes).probe, 450);
    expect(parts.map((part) => [part.first, part.last])).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it('needs only a few trial saves per part', async () => {
    const sizes = Array.from({ length: 2000 }, () => 1000);
    const { probe, calls } = additive(sizes);
    const parts = await planParts(sizes.length, 100_000, probe, 1);
    expect(parts).toHaveLength(21);
    expect(calls.length / parts.length).toBeLessThan(12);
  });

  it('reports progress and stops when cancelled', async () => {
    const sizes = [600, 600, 600];
    const seen: number[] = [];
    await planParts(3, 1000, additive(sizes).probe, 600, { onProgress: (done) => seen.push(done) });
    expect(seen).toEqual([0, 1, 2, 3]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      planParts(3, 1000, additive(sizes).probe, 600, { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('partNames', () => {
  it('numbers parts and marks those over the limit', () => {
    expect(
      partNames('Annual Report.PDF', [
        { oversize: false },
        { oversize: true },
        { oversize: false },
      ]),
    ).toEqual([
      'Annual Report-part-1-of-3.pdf',
      'Annual Report-part-2-of-3-over-limit.pdf',
      'Annual Report-part-3-of-3.pdf',
    ]);
    expect(partNames('報告書.pdf', [{ oversize: false }])).toEqual(['報告書-part-1-of-1.pdf']);
  });
});

/** A PDF whose pages each carry an uncompressed content stream of `bytesPerPage` bytes. */
async function paddedPdf(
  pageCount: number,
  bytesPerPage: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Größe ✓');
  for (let index = 0; index < pageCount; index += 1) {
    const page = pdf.addPage([200 + index, 200]);
    const filler = `% ${String(index).padStart(4, '0')} ${'x'.repeat(bytesPerPage)}\n`;
    page.node.set(PDFName.of('Contents'), pdf.context.register(pdf.context.stream(filler)));
  }
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

describe('splitBySize', () => {
  it('splits a real PDF into parts under the limit, every page once and in order', async () => {
    const data = await paddedPdf(30, 20_000);
    const parts = await splitBySize(data, 'scan.pdf', options({ size: 100, unit: 'kb' }));
    expect(parts).toHaveLength(6);
    const widths: number[] = [];
    for (const part of parts) {
      expect(part.oversize).toBe(false);
      expect(part.data.length).toBeLessThanOrEqual(102_400);
      const document = await PDFDocument.load(part.data);
      expect(document.getPageCount()).toBe(part.last - part.first + 1);
      expect(document.getTitle()).toBe('Größe ✓');
      widths.push(...document.getPages().map((page) => page.getWidth()));
    }
    expect(widths).toEqual(Array.from({ length: 30 }, (_, index) => 200 + index));
    expect(parts[0]?.name).toBe(`scan-part-1-of-${parts.length}.pdf`);
  });

  it('marks pages that cannot fit on their own', async () => {
    const data = await paddedPdf(3, 40_000);
    const parts = await splitBySize(data, 'big.pdf', options({ size: 20, unit: 'kb' }));
    expect(parts.map((part) => part.oversize)).toEqual([true, true, true]);
    expect(parts[1]?.name).toBe('big-part-2-of-3-over-limit.pdf');
  });

  it('refuses a file that is already under the limit, and one that is not a PDF', async () => {
    await expect(splitBySize(await paddedPdf(2, 100), 'small.pdf', options())).rejects.toThrow(
      'This PDF is already under 10 MB.',
    );
    await expect(
      splitBySize(new Uint8Array(30_000), 'x.pdf', options({ size: 20, unit: 'kb' })),
    ).rejects.toThrow('That file could not be read as a PDF.');
  });
});
