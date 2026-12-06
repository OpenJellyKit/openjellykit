import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  fileName,
  formatMm,
  guidesFor,
  mmToPt,
  mmToPx,
  PAPERS,
  photoPixels,
  placeImage,
  SHEET_GAP,
  SHEET_MARGIN,
  sheetLayout,
  SPECS,
  specOf,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);

describe('sizes', () => {
  it('converts millimetres to 300 DPI pixels and to points', () => {
    expect(mmToPx(25.4)).toBe(300);
    expect(mmToPx(35)).toBe(413);
    expect(mmToPx(45)).toBe(531);
    expect(mmToPt(25.4)).toBeCloseTo(72, 10);
    expect(mmToPt(210)).toBeCloseTo(595.28, 2);
  });

  it('gives the known pixel sizes of common photos', () => {
    expect(photoPixels(SPECS.us)).toEqual({ width: 600, height: 600 });
    expect(photoPixels(SPECS.uk)).toEqual({ width: 413, height: 531 });
    expect(photoPixels(SPECS.ca)).toEqual({ width: 591, height: 827 });
    expect(photoPixels(SPECS.cn)).toEqual({ width: 390, height: 567 });
  });
});

describe('every built-in rule', () => {
  it('keeps the whole head band inside the photo, above the chin line', () => {
    for (const spec of Object.values(SPECS)) {
      expect(spec.headMin).toBeLessThanOrEqual(spec.headMax);
      expect(spec.chin).toBeGreaterThan(0);
      expect(spec.chin + spec.headMax).toBeLessThan(spec.height);
      const g = guidesFor(spec);
      expect(g.crownTop).toBeGreaterThan(0);
      expect(g.crownTop).toBeLessThan(g.crownBottom);
      expect(g.crownBottom).toBeLessThan(g.chin);
      expect(g.chin).toBeLessThan(photoPixels(spec).height);
    }
  });

  it('uses the published United States figures in inches', () => {
    const g = guidesFor(SPECS.us);
    // 2 in = 600 px. Chin 14 mm up (165 px); head 1 in to 1 3/8 in above it.
    expect(g.chin).toBe(600 - 165);
    expect(g.crownBottom).toBe(mmToPx(50.8 - 14 - 25.4));
    expect(g.crownTop).toBe(mmToPx(50.8 - 14 - 34.925));
    // Eyes between 1 1/8 in and 1 3/8 in from the bottom: 337.5 and 412.5 px up.
    expect(g.eyes).toEqual([188, 263]);
    expect(g.centre).toBe(300);
    // A typical head puts the eyes about half way up it, inside the eye band.
    const eyes = 14 + 30 / 2;
    expect(eyes).toBeGreaterThanOrEqual(28.575);
    expect(eyes).toBeLessThanOrEqual(34.925);
  });

  it('has no eye band where the rule states none', () => {
    expect(guidesFor(SPECS.uk).eyes).toBeNull();
  });
});

describe('specOf', () => {
  it('returns the chosen rule', () => {
    expect(specOf({ ...base, spec: 'eu' })).toBe(SPECS.eu);
  });

  it('builds a custom rule with its chin line in the room the head leaves', () => {
    const spec = specOf({
      ...base,
      spec: 'custom',
      customWidth: 40,
      customHeight: 50,
      customHeadMin: 30,
      customHeadMax: 35,
    });
    expect(spec).toEqual({ width: 40, height: 50, headMin: 30, headMax: 35, chin: 6 });
  });

  it('refuses contradictory custom figures', () => {
    const custom = { ...base, spec: 'custom' as const };
    expect(() => specOf({ ...custom, customHeadMin: 40, customHeadMax: 30 })).toThrow(s.headOrder);
    expect(() =>
      specOf({ ...custom, customHeight: 30, customHeadMin: 20, customHeadMax: 30 }),
    ).toThrow(s.headTooBig);
  });

  it('clamps out-of-range and missing numbers', () => {
    const spec = specOf({
      ...base,
      spec: 'custom',
      customWidth: 1e9,
      customHeight: Number.NaN,
      customHeadMin: 5,
      customHeadMax: 10,
    });
    expect(spec.width).toBe(100);
    expect(spec.height).toBe(15);
  });
});

describe('placeImage', () => {
  it('covers the frame at 100 % and centres the image', () => {
    const place = placeImage({ width: 3000, height: 4000 }, { width: 600, height: 600 }, base);
    expect(place).toEqual({ x: 300, y: 300, scale: 0.2, angle: 0 });
  });

  it('zooms, moves and turns', () => {
    const place = placeImage(
      { width: 1000, height: 500 },
      { width: 400, height: 500 },
      { zoom: 200, moveX: 10, moveY: -50, rotate: -15 },
    );
    expect(place.scale).toBe(2);
    expect(place.x).toBe(240);
    expect(place.y).toBe(0);
    expect(place.angle).toBeCloseTo(-Math.PI / 12, 10);
  });

  it('clamps hostile values and an empty source', () => {
    const place = placeImage(
      { width: 0, height: 0 },
      { width: 100, height: 100 },
      { zoom: 1e6, moveX: -1e6, moveY: Number.NaN, rotate: 90 },
    );
    expect(place.scale).toBe(4);
    expect(place.x).toBe(0);
    expect(place.y).toBe(0);
    expect(place.angle).toBeCloseTo(Math.PI / 12, 10);
  });
});

describe('sheetLayout', () => {
  it('fits two 2 × 2 in photos on 4 × 6 in paper', () => {
    const sheet = sheetLayout(PAPERS['4x6'], SPECS.us);
    // Two side by side need 2 × 50.8 + 2 = 103.6 mm, more than the 101.6 mm paper is wide.
    expect(sheet.cols).toBe(1);
    expect(sheet.rows).toBe(2);
    expect(sheet.cells).toHaveLength(2);
  });

  it('fits six 35 × 45 mm photos on 4 × 6 in paper either way up', () => {
    const sheet = sheetLayout(PAPERS['4x6'], SPECS.uk);
    const portrait = {
      cols: Math.floor((101.6 - 2 * SHEET_MARGIN + SHEET_GAP) / 37),
      rows: Math.floor((152.4 - 2 * SHEET_MARGIN + SHEET_GAP) / 47),
    };
    const landscape = {
      cols: Math.floor((152.4 - 2 * SHEET_MARGIN + SHEET_GAP) / 37),
      rows: Math.floor((101.6 - 2 * SHEET_MARGIN + SHEET_GAP) / 47),
    };
    expect(portrait).toEqual({ cols: 2, rows: 3 });
    expect(landscape).toEqual({ cols: 3, rows: 2 });
    expect(sheet.cells).toHaveLength(6);
    // A tie keeps the paper upright.
    expect(sheet.width).toBeCloseTo(101.6, 6);
  });

  it('fills an A4 sheet, centred, with every photo inside the margins and none overlapping', () => {
    const sheet = sheetLayout(PAPERS.a4, SPECS.eu);
    expect(sheet.cols * sheet.rows).toBe(5 * 6);
    for (const cell of sheet.cells) {
      expect(cell.x).toBeGreaterThanOrEqual(SHEET_MARGIN);
      expect(cell.y).toBeGreaterThanOrEqual(SHEET_MARGIN);
      expect(cell.x + 35).toBeLessThanOrEqual(sheet.width - SHEET_MARGIN + 1e-9);
      expect(cell.y + 45).toBeLessThanOrEqual(sheet.height - SHEET_MARGIN + 1e-9);
    }
    const first = sheet.cells[0];
    const last = sheet.cells[sheet.cells.length - 1];
    expect(first && last && first.x + (last.x + 35)).toBeCloseTo(sheet.width, 6);
    expect(sheet.cells[1]?.x).toBeCloseTo((first?.x ?? 0) + 35 + SHEET_GAP, 9);
  });

  it('returns no cells when the photo is larger than the paper', () => {
    const sheet = sheetLayout({ width: 40, height: 40 }, { width: 50, height: 70 });
    expect(sheet.cells).toEqual([]);
  });
});

describe('names', () => {
  it('formats millimetres and file names', () => {
    expect(formatMm(50.8)).toBe('50.8');
    expect(formatMm(35)).toBe('35');
    expect(fileName(base)).toBe('passport-photo-us');
    expect(fileName({ ...base, layout: 'sheet', paper: 'a4', spec: 'uk' })).toBe(
      'passport-photos-uk-a4',
    );
  });
});
