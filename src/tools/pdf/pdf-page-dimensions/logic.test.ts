import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { readGeometry, type PageGeometry } from '@/engines/pdf-geometry';
import type { ReadoutSection } from '@/lib/readout';
import { dimensionsReadout, formatSize, MAX_TABLE_ROWS, paperLabel } from './logic';

function tables(sections: readonly ReadoutSection[]) {
  return sections.filter(
    (item): item is Extract<ReadoutSection, { kind: 'table' }> => item.kind === 'table',
  );
}

function notes(sections: readonly ReadoutSection[]): string[] {
  return sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));
}

function stats(sections: readonly ReadoutSection[]) {
  const found = sections.find(
    (item): item is Extract<ReadoutSection, { kind: 'stats' }> => item.kind === 'stats',
  );
  return (found?.stats ?? []).map((stat) => [stat.label, stat.value, stat.hint]);
}

function page(number: number, width: number, height: number, extra: Partial<PageGeometry> = {}) {
  const media = { x: 0, y: 0, width, height };
  return {
    number,
    rotation: 0,
    userUnit: 1,
    media,
    crop: media,
    cropSet: false,
    bleed: null,
    trim: null,
    art: null,
    width,
    height,
    ...extra,
  } satisfies PageGeometry;
}

describe('formatSize', () => {
  it('gives A4 in points, millimetres and inches', () => {
    expect(formatSize(595.28, 841.89, 'pt')).toBe('595.28 × 841.89');
    expect(formatSize(595.28, 841.89, 'mm')).toBe('210 × 297');
    expect(formatSize(595.28, 841.89, 'in')).toBe('8.27 × 11.69');
  });

  it('gives Letter exactly', () => {
    expect(formatSize(612, 792, 'in')).toBe('8.5 × 11');
    expect(formatSize(612, 792, 'mm')).toBe('215.9 × 279.4');
  });

  it('separates thousands on a large sheet', () => {
    expect(formatSize(14_400, 14_400, 'pt')).toBe('14,400 × 14,400');
  });
});

describe('paperLabel', () => {
  it('names standard sizes either way up', () => {
    expect(paperLabel(595.28, 841.89)).toBe('A4');
    expect(paperLabel(841.89, 595.28)).toBe('A4');
    expect(paperLabel(612, 1008)).toBe('Legal');
    expect(paperLabel(960, 540)).toBe('16:9');
  });

  it('says how far a near size is off, and gives up when nothing is near', () => {
    // 600 points is 1.7 mm wider than A4: within the tolerance.
    expect(paperLabel(600, 841.89)).toBe('A4');
    expect(paperLabel(620, 841.89)).toBe('Custom, near A4 (8.7 mm off)');
    expect(paperLabel(14_400, 50)).toBe('Custom');
    expect(paperLabel(0, 0)).toBe('Custom');
  });
});

describe('dimensionsReadout', () => {
  it('reports a uniform document in one line', () => {
    const readout = dimensionsReadout(
      { encrypted: false, pages: [page(1, 595.28, 841.89), page(2, 595.28, 841.89)] },
      { boxUnit: 'pt' },
    );
    expect(readout.summary).toEqual({ tone: 'ok', text: '2 pages, all A4 portrait' });
    expect(stats(readout.sections)).toEqual([
      ['Pages', '2', undefined],
      ['Most common size', 'A4 portrait', '210 × 297'],
      ['Different sizes', '1', undefined],
      ['Orientation', '2 portrait', undefined],
    ]);
  });

  it('lists every page with its paper, orientation and rotation', () => {
    const readout = dimensionsReadout(
      {
        encrypted: false,
        pages: [
          page(1, 612, 792),
          page(2, 792, 612, { rotation: 90 }),
          page(3, 612, 792),
          page(4, 400, 400),
        ],
      },
      { boxUnit: 'in' },
    );
    expect(readout.summary?.text).toBe('4 pages in 3 different sizes');
    expect(stats(readout.sections)[3]).toEqual([
      'Orientation',
      '2 portrait, 1 landscape, 1 square',
      undefined,
    ]);
    const [pagesTable, boxesTable] = tables(readout.sections);
    expect(pagesTable?.columns).toEqual([
      'Page',
      'Points',
      'Millimetres',
      'Inches',
      'Paper',
      'Orientation',
      'Rotation',
    ]);
    expect(pagesTable?.rows[1]).toEqual([
      '2',
      '792 × 612',
      '279.4 × 215.9',
      '11 × 8.5',
      'Letter',
      'Landscape',
      '90°',
    ]);
    // 141 mm square is more than 25 mm from every named size.
    expect(pagesTable?.rows[3]?.[4]).toBe('Custom');
    expect(boxesTable?.title).toBe('Page boxes, in inches');
    expect(boxesTable?.rows[0]).toEqual([
      '1',
      '8.5 × 11',
      'Not set',
      'Not set',
      'Not set',
      'Not set',
    ]);
  });

  it('shows the boxes a page sets, in the chosen unit', () => {
    const media = { x: 0, y: 0, width: 648, height: 864 };
    const trim = { x: 18, y: 18, width: 612, height: 828 };
    const crop = { x: 9, y: 9, width: 630, height: 846 };
    const readout = dimensionsReadout(
      {
        encrypted: false,
        pages: [page(1, 630, 846, { media, crop, cropSet: true, trim, bleed: crop, art: null })],
      },
      { boxUnit: 'mm' },
    );
    expect(tables(readout.sections)[1]?.rows[0]).toEqual([
      '1',
      '228.6 × 304.8',
      '222.3 × 298.5',
      '222.3 × 298.5',
      '215.9 × 292.1',
      'Not set',
    ]);
  });

  it('notes encryption and user units', () => {
    const readout = dimensionsReadout(
      { encrypted: true, pages: [page(1, 2500, 1250, { userUnit: 2.5 })] },
      { boxUnit: 'pt' },
    );
    const text = notes(readout.sections);
    expect(text).toContain(
      'This PDF is encrypted. Page sizes are not, so they were read without unlocking it.',
    );
    expect(text.some((note) => note.startsWith('Some pages set a user unit'))).toBe(true);
  });

  it('lists the first pages of a huge document and says so', () => {
    const pages = Array.from({ length: 2500 }, (_, index) => page(index + 1, 612, 792));
    const readout = dimensionsReadout({ encrypted: false, pages }, { boxUnit: 'pt' });
    expect(readout.summary?.text).toBe('2,500 pages, all Letter portrait');
    for (const table of tables(readout.sections)) expect(table.rows).toHaveLength(MAX_TABLE_ROWS);
    expect(notes(readout.sections)).toContain(
      'Listing the first 1,000 of 2,500 pages. The summary covers every page.',
    );
  });

  it('works end to end on a real file', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([595.28, 841.89]);
    pdf.addPage([595.28, 841.89]).setRotation(degrees(270));
    const geometry = await readGeometry(await pdf.save());
    const readout = dimensionsReadout(geometry, { boxUnit: 'mm' });
    expect(readout.summary?.text).toBe('2 pages in 2 different sizes');
    const rows = tables(readout.sections)[0]?.rows;
    expect(rows?.map((row) => [row[2], row[4], row[5], row[6]])).toEqual([
      ['210 × 297', 'A4', 'Portrait', '0°'],
      ['297 × 210', 'A4', 'Landscape', '270°'],
    ]);
  });
});
