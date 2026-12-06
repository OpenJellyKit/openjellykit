import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { readGeometry, type PageGeometry } from '@/engines/pdf-geometry';
import type { ReadoutSection } from '@/lib/readout';
import {
  countFile,
  countsCsv,
  countsReadout,
  describeSizes,
  MAX_TABLE_ROWS,
  sizeName,
  type CountResult,
} from './logic';

function page(width: number, height: number): PageGeometry {
  const media = { x: 0, y: 0, width, height };
  return {
    number: 1,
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
  };
}

const A4 = [595.28, 841.89] as const;

function ok(name: string, pages: number, encrypted = false): CountResult {
  return {
    name,
    ok: true,
    count: countFile(
      Array.from({ length: pages }, () => page(...A4)),
      encrypted,
    ),
  };
}

function find<K extends ReadoutSection['kind']>(sections: readonly ReadoutSection[], kind: K) {
  return sections.filter(
    (item): item is Extract<ReadoutSection, { kind: K }> => item.kind === kind,
  );
}

describe('sizeName', () => {
  it('names standard sheets and gives others in millimetres', () => {
    expect(sizeName(...A4)).toBe('A4');
    expect(sizeName(792, 612)).toBe('Letter');
    expect(sizeName(283.46, 566.93)).toBe('100 × 200 mm');
  });
});

describe('countFile', () => {
  it('groups pages by sheet and orientation, most common first', () => {
    const count = countFile(
      [page(...A4), page(612, 792), page(841.89, 595.28), page(...A4), page(...A4)],
      false,
    );
    expect(count.pages).toBe(5);
    expect(count.sizes).toEqual([
      { size: 'A4', orientation: 'portrait', count: 3 },
      { size: 'Letter', orientation: 'portrait', count: 1 },
      { size: 'A4', orientation: 'landscape', count: 1 },
    ]);
    expect(describeSizes(count)).toBe('3 × A4 portrait, 1 × Letter portrait, 1 × A4 landscape');
  });

  it('counts a single page and an empty list', () => {
    expect(countFile([page(400, 400)], true)).toEqual({
      pages: 1,
      encrypted: true,
      sizes: [{ size: '141 × 141 mm', orientation: 'square', count: 1 }],
    });
    expect(countFile([], false)).toEqual({ pages: 0, encrypted: false, sizes: [] });
  });

  it('counts a real file, rotation included', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([...A4]);
    pdf.addPage([...A4]).setRotation(degrees(90));
    pdf.addPage([612, 792]);
    const geometry = await readGeometry(await pdf.save());
    expect(describeSizes(countFile(geometry.pages, geometry.encrypted))).toBe(
      '1 × A4 portrait, 1 × A4 landscape, 1 × Letter portrait',
    );
  });
});

describe('countsReadout', () => {
  it('shows nothing before any file is counted', () => {
    expect(countsReadout([])).toBeNull();
  });

  it('totals pages across files', () => {
    const readout = countsReadout([ok('a.pdf', 12), ok('b.pdf', 3), ok('Ünïcödé 📄.pdf', 30)]);
    expect(readout?.summary).toEqual({ tone: 'ok', text: '45 pages in 3 PDFs' });
    const stats = find(readout?.sections ?? [], 'stats')[0]?.stats;
    expect(stats?.map((stat) => [stat.label, stat.value, stat.hint])).toEqual([
      ['Total pages', '45', undefined],
      ['PDFs counted', '3', undefined],
      ['Average per PDF', '15', undefined],
      ['Most pages', '30', 'Ünïcödé 📄.pdf'],
    ]);
    expect(find(readout?.sections ?? [], 'table')[0]?.rows).toEqual([
      ['a.pdf', '12', '12 × A4 portrait', ''],
      ['b.pdf', '3', '3 × A4 portrait', ''],
      ['Ünïcödé 📄.pdf', '30', '30 × A4 portrait', ''],
    ]);
  });

  it('singular wording for one page in one PDF', () => {
    expect(countsReadout([ok('one.pdf', 1)])?.summary?.text).toBe('1 page in 1 PDF');
  });

  it('lists files that could not be read, and marks encrypted ones', () => {
    const readout = countsReadout([
      ok('locked.pdf', 2, true),
      {
        name: 'broken.pdf',
        ok: false,
        message: 'This file could not be read as a PDF.',
        detail: 'x',
      },
    ]);
    expect(readout?.summary).toEqual({
      tone: 'warn',
      text: '2 pages in 1 PDF; 1 could not be read',
    });
    const sections = readout?.sections ?? [];
    expect(find(sections, 'table')[0]?.rows[0]?.[3]).toBe('Encrypted');
    expect(find(sections, 'note')[0]?.text).toContain('without unlocking them');
    expect(find(sections, 'rows')[0]?.rows).toEqual([
      {
        label: 'broken.pdf',
        value: 'This file could not be read as a PDF.',
        hint: 'x',
        tone: 'danger',
      },
    ]);
  });

  it('says so when nothing could be read', () => {
    const failure: CountResult = { name: 'x.pdf', ok: false, message: 'Nope.' };
    expect(countsReadout([failure])?.summary).toEqual({
      tone: 'danger',
      text: 'The PDF could not be read',
    });
    expect(countsReadout([failure, { ...failure, name: 'y.pdf' }])?.summary?.text).toBe(
      'None of the 2 PDFs could be read',
    );
  });

  it('lists the first files of a very large batch and says so', () => {
    const many = Array.from({ length: 800 }, (_, index) => ok(`f${index}.pdf`, 2));
    const readout = countsReadout(many);
    expect(readout?.summary?.text).toBe('1,600 pages in 800 PDFs');
    expect(find(readout?.sections ?? [], 'table')[0]?.rows).toHaveLength(MAX_TABLE_ROWS);
    expect(find(readout?.sections ?? [], 'note')[0]?.text).toBe(
      'Listing 500 of 800 files. The totals and the CSV cover all of them.',
    );
  });
});

describe('countsCsv', () => {
  it('writes a row per file, quoting where needed and defusing formulas', () => {
    const csv = countsCsv([
      ok('plain.pdf', 2),
      ok('comma, "quoted".pdf', 1, true),
      ok('=HYPERLINK("x").pdf', 1),
      { name: 'bad.pdf', ok: false, message: 'Could not read.' },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'File,Pages,Page sizes,Encrypted,Error',
      'plain.pdf,2,2 × A4 portrait,no,',
      '"comma, ""quoted"".pdf",1,1 × A4 portrait,yes,',
      `"'=HYPERLINK(""x"").pdf",1,1 × A4 portrait,no,`,
      'bad.pdf,,,,Could not read.',
      '',
    ]);
  });

  it('quotes a size list that has commas in it', () => {
    const mixed: CountResult = {
      name: 'mixed.pdf',
      ok: true,
      count: countFile([page(...A4), page(612, 792)], false),
    };
    expect(countsCsv([mixed]).split('\r\n')[1]).toBe(
      'mixed.pdf,2,"1 × A4 portrait, 1 × Letter portrait",no,',
    );
  });
});
