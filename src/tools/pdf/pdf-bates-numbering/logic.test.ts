import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { describe, expect, it, vi } from 'vitest';
import { batesLabel, batesNumber, countPages, outputName, planBates } from './logic';
import meta from './meta';
import type { Options } from './options';

vi.mock('@/lib/vendor/pdfjs', () => ({ openPdf: vi.fn() }));

const defaults: Options = {
  prefix: 'CASE-',
  start: 1,
  digits: 6,
  suffix: '',
  position: 'bottom-right',
  size: 10,
  font: 'sans',
  color: '#000000',
  margin: 8,
};

async function makePdf(count: number) {
  const pdf = await PDFDocument.create();
  for (let page = 0; page < count; page += 1) pdf.addPage([612, 792]).drawText('body');
  return pdf.save();
}

/** The last string drawn with Tj on each page of a saved PDF. */
async function stamped(data: Uint8Array): Promise<string[]> {
  const pdf = await PDFDocument.load(data);
  return pdf.getPages().map((page) => {
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray() : [];
    const text = streams
      .map((ref) => pdf.context.lookup(ref))
      .map((stream) =>
        stream instanceof PDFRawStream
          ? Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1')
          : '',
      )
      .join('\n');
    const all = [...text.matchAll(/<([0-9A-F]*)> Tj/g)];
    return Buffer.from(all.at(-1)?.[1] ?? '', 'hex').toString('latin1');
  });
}

describe('batesLabel', () => {
  it('pads the number and wraps it in prefix and suffix', () => {
    expect(batesLabel(defaults, 101)).toBe('CASE-000101');
    expect(batesLabel({ prefix: '', digits: 1, suffix: '' }, 0)).toBe('0');
    expect(batesLabel({ prefix: 'ABC', digits: 4, suffix: '-CONF' }, 12)).toBe('ABC0012-CONF');
    expect(batesLabel({ prefix: 'Ü-', digits: 12, suffix: '' }, 5)).toBe('Ü-000000000005');
  });
});

describe('planBates', () => {
  it('continues numbering from one file to the next', () => {
    const plans = planBates([3, 2, 1], { ...defaults, start: 101 });
    expect(plans.map(({ first, last }) => [first, last])).toEqual([
      [101, 103],
      [104, 105],
      [106, 106],
    ]);
    expect(plans[1]?.stamps.map((stamp) => [stamp.index, stamp.text])).toEqual([
      [0, 'CASE-000104'],
      [1, 'CASE-000105'],
    ]);
  });

  it('passes the style through to every stamp', () => {
    const [plan] = planBates([1], { ...defaults, color: '#0000ff', margin: 25.4, font: 'serif' });
    expect(plan?.stamps[0]).toMatchObject({
      position: 'bottom-right',
      size: 10,
      font: 'serif',
      color: { r: 0, g: 0, b: 1 },
      margin: 72,
    });
  });

  it('allows the last number to fill the digits exactly, and refuses one more', () => {
    expect(planBates([9], { ...defaults, digits: 1, start: 1 })[0]?.last).toBe(9);
    expect(() => planBates([10], { ...defaults, digits: 1, start: 1 })).toThrow(
      'These files need numbers up to 10, which does not fit in 1 digit.',
    );
    expect(() => planBates([2, 2], { ...defaults, digits: 3, start: 997 })).toThrow(
      'numbers up to 1000, which does not fit in 3 digits',
    );
  });

  it('checks the first number and the digits', () => {
    expect(() => planBates([1], { ...defaults, start: -1 })).toThrow(
      'The first number must be a whole number from 0 to 999999999.',
    );
    expect(() => planBates([1], { ...defaults, start: 2.5 })).toThrow('whole number');
    expect(() => planBates([1], { ...defaults, digits: 0 })).toThrow(
      'Choose between 1 and 12 digits.',
    );
    expect(() => planBates([1], { ...defaults, digits: 13 })).toThrow('between 1 and 12');
  });

  it('plans nothing for no files and a hundred thousand pages quickly', () => {
    expect(planBates([], defaults)).toEqual([]);
    const plans = planBates([50_000, 50_000], defaults);
    expect(plans[1]?.stamps.at(-1)?.text).toBe('CASE-100000');
  });
});

describe('outputName', () => {
  it('names the file after its range, replacing characters file systems refuse', () => {
    const [plan] = planBates([45], defaults);
    if (!plan) throw new Error('no plan');
    expect(outputName('Contract.pdf', defaults, plan)).toBe('Contract-CASE-000001-CASE-000045.pdf');
    expect(outputName('a.pdf', { ...defaults, prefix: 'A/B:' }, plan)).toBe(
      'a-A_B_000001-A_B_000045.pdf',
    );
  });
});

describe('batesNumber', () => {
  it('stamps every page of every file in sequence', async () => {
    const outputs = await batesNumber(
      [
        { name: 'one.pdf', data: await makePdf(2) },
        { name: 'two.pdf', data: await makePdf(3) },
      ],
      { ...defaults, start: 7, digits: 4, suffix: '-C' },
    );
    expect(outputs.map((output) => output.name)).toEqual([
      'one-CASE-0007-C-CASE-0008-C.pdf',
      'two-CASE-0009-C-CASE-0011-C.pdf',
    ]);
    expect(await stamped(outputs[0]?.data ?? new Uint8Array())).toEqual([
      'CASE-0007-C',
      'CASE-0008-C',
    ]);
    expect(await stamped(outputs[1]?.data ?? new Uint8Array())).toEqual([
      'CASE-0009-C',
      'CASE-0010-C',
      'CASE-0011-C',
    ]);
  });

  it('reports each step and names the file it cannot read', async () => {
    const steps: string[] = [];
    await batesNumber([{ name: 'a.pdf', data: await makePdf(1) }], defaults, {
      onStep: (step, name) => steps.push(`${step} ${name}`),
    });
    expect(steps).toEqual(['reading a.pdf', 'stamping a.pdf']);
    await expect(
      batesNumber([{ name: 'broken.pdf', data: new Uint8Array(8) }], defaults),
    ).rejects.toThrow('broken.pdf');
  });

  it('stamps nothing when the digits would overflow', async () => {
    await expect(
      batesNumber([{ name: 'a.pdf', data: await makePdf(3) }], {
        ...defaults,
        digits: 1,
        start: 8,
      }),
    ).rejects.toThrow('numbers up to 10');
  });

  it('needs a rasterizer for a prefix the PDF fonts lack, and stops when cancelled', async () => {
    await expect(
      batesNumber([{ name: 'a.pdf', data: await makePdf(1) }], { ...defaults, prefix: '案件-' }),
    ).rejects.toThrow('built-in PDF fonts cannot draw');
    const controller = new AbortController();
    controller.abort();
    await expect(
      batesNumber([{ name: 'a.pdf', data: await makePdf(1) }], defaults, {
        signal: controller.signal,
      }),
    ).rejects.toThrow();
  });

  it('counts pages', async () => {
    expect(await countPages(await makePdf(4), 'x.pdf')).toBe(4);
  });
});

describe('copy', () => {
  it('describes the move buttons the file list really has, not dragging', () => {
    const answers = meta.faq.map((entry) => entry.a).join(' ');
    expect(answers).not.toMatch(/drag/i);
    expect(answers).toMatch(/move up and move down buttons/);
  });
});
