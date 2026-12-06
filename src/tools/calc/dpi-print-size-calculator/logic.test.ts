import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import {
  calculate,
  commonSizes,
  fitDpi,
  MAX_DPI,
  MAX_SIDE,
  pixelsNeeded,
  printResolution,
  printSize,
  verdict,
} from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const base: Inputs = {
  mode: 'size',
  pixelWidth: 4000,
  pixelHeight: 3000,
  dpi: 300,
  printWidth: 8,
  printHeight: 10,
  unit: 'in',
};

type Stats = Extract<ReadoutSection, { kind: 'stats' }>;
const stats = (readout: Readout) => (readout.sections[0] as Stats).stats;
const section = <K extends ReadoutSection['kind']>(readout: Readout, kind: K) =>
  readout.sections.filter(
    (part): part is Extract<ReadoutSection, { kind: K }> => part.kind === kind,
  );

describe('conversions', () => {
  it('turns pixels into a print size', () => {
    expect(printSize({ width: 4000, height: 3000 }, 300)).toEqual({
      width: 4000 / 300,
      height: 10,
    });
    expect(printSize({ width: 1, height: 1 }, 1)).toEqual({ width: 1, height: 1 });
  });

  it('rounds pixels needed up, never down', () => {
    expect(pixelsNeeded({ width: 4, height: 6 }, 300)).toEqual({ width: 1200, height: 1800 });
    // A4 at 300 DPI: 8.27 × 11.69 in -> 2481 × 3508 px, the usual published figure.
    expect(pixelsNeeded({ width: 210 / 25.4, height: 297 / 25.4 }, 300)).toEqual({
      width: 2481,
      height: 3508,
    });
  });

  it('finds the resolution of a print, limited by the weaker side', () => {
    const result = printResolution({ width: 2400, height: 3000 }, { width: 8, height: 10 });
    expect(result).toEqual({ across: 300, down: 300, dpi: 300, mismatched: false, rotated: null });
    const cropped = printResolution({ width: 3000, height: 2000 }, { width: 10, height: 10 });
    expect(cropped.dpi).toBe(200);
    expect(cropped.mismatched).toBe(true);
  });

  it('suggests turning the print when that matches the image better', () => {
    const result = printResolution({ width: 4000, height: 3000 }, { width: 8, height: 10 });
    expect(result.dpi).toBe(300);
    expect(result.rotated).toBe(375); // min(4000 ÷ 10, 3000 ÷ 8)
  });

  it('fits the whole image inside a paper size in either orientation', () => {
    expect(fitDpi({ width: 1800, height: 1200 }, { width: 4, height: 6 })).toBe(300);
    expect(fitDpi({ width: 1200, height: 1800 }, { width: 4, height: 6 })).toBe(300);
    expect(fitDpi({ width: 1200, height: 1200 }, { width: 4, height: 6 })).toBe(200);
  });

  it('lists inch and ISO paper sizes', () => {
    const rows = commonSizes({ width: 1800, height: 1200 });
    expect(rows[0]).toEqual({ label: s.inchPaper('4', '6'), dpi: 300 });
    const a4 = rows.find((row) => row.label === s.isoPaper('A4', '210', '297'));
    expect(a4?.dpi).toBeCloseTo(1200 / (210 / 25.4), 9);
    expect(rows).toHaveLength(15);
  });
});

describe('verdict', () => {
  it('reads the thresholds at their boundaries', () => {
    expect(verdict(300)).toBe(s.verdictSharp);
    expect(verdict(299.99)).toBe(s.verdictGood);
    expect(verdict(200)).toBe(s.verdictGood);
    expect(verdict(150)).toBe(s.verdictFair);
    expect(verdict(149)).toBe(s.verdictSoft);
  });
});

describe('calculate', () => {
  it('print size mode', () => {
    const readout = calculate(base);
    expect(stats(readout)[0]).toMatchObject({
      value: s.inchesSize('13.33', '10'),
      hint: s.cmSize('33.87', '25.4'),
    });
    expect(stats(readout)[1]?.value).toBe(s.verdictSharp);
    expect(section(readout, 'table')[0]?.rows[0]).toEqual([
      s.inchPaper('4', '6'),
      '667',
      s.verdictSharp,
    ]);
  });

  it('pixels needed mode, in inches and centimetres', () => {
    const inches = calculate({ ...base, mode: 'pixels' });
    expect(stats(inches)[0]).toMatchObject({
      value: s.pixelsSize('2,400', '3,000'),
      hint: s.megapixels('7.2'),
    });
    const cm = calculate({
      ...base,
      mode: 'pixels',
      printWidth: 20.32,
      printHeight: 25.4,
      unit: 'cm',
    });
    expect(stats(cm)[0]?.value).toBe(s.pixelsSize('2,400', '3,000'));
    expect(section(cm, 'table')).toHaveLength(0);
  });

  it('resolution mode, with notes on proportion and orientation', () => {
    const readout = calculate({ ...base, mode: 'dpi' });
    expect(stats(readout)[0]?.value).toBe(s.dpiValue('300'));
    expect(stats(readout)[2]?.value).toBe(s.perSide('500', '300'));
    const notes = section(readout, 'note').map((note) => note.text);
    expect(notes).toContain(s.proportionsDiffer);
    expect(notes).toContain(s.rotateBetter('375'));

    const matched = calculate({ ...base, mode: 'dpi', pixelWidth: 2400 });
    const matchedNotes = section(matched, 'note').map((note) => note.text);
    expect(matchedNotes).not.toContain(s.proportionsDiffer);
    expect(matchedNotes).not.toContain(s.rotateBetter('375'));
  });

  it('ignores fields the mode does not use', () => {
    expect(() => calculate({ ...base, printWidth: 0 })).not.toThrow();
    expect(() => calculate({ ...base, mode: 'pixels', pixelWidth: 0 })).not.toThrow();
    expect(() => calculate({ ...base, mode: 'dpi', dpi: 0 })).not.toThrow();
  });

  it('refuses bad input with a message', () => {
    expect(() => calculate({ ...base, pixelWidth: 0 })).toThrow(s.enterPixels);
    expect(() => calculate({ ...base, pixelHeight: Number.NaN })).toThrow(s.enterPixels);
    expect(() => calculate({ ...base, pixelWidth: 10.5 })).toThrow(s.wholePixels);
    expect(() => calculate({ ...base, pixelWidth: MAX_SIDE + 1 })).toThrow(
      s.tooManyPixels('1,000,000'),
    );
    expect(() => calculate({ ...base, dpi: 0 })).toThrow(s.enterDpi('10,000'));
    expect(() => calculate({ ...base, dpi: MAX_DPI + 1 })).toThrow(s.enterDpi('10,000'));
    expect(() => calculate({ ...base, mode: 'pixels', printHeight: -2 })).toThrow(s.enterPrint);
    expect(() => calculate({ ...base, mode: 'dpi', printWidth: Infinity })).toThrow(s.enterPrint);
    // Out-of-range print sizes would show 300-digit pixel counts or an infinite DPI.
    const range = s.printRange('0.01', '10,000');
    expect(() => calculate({ ...base, mode: 'pixels', printWidth: 1e300 })).toThrow(range);
    expect(() => calculate({ ...base, mode: 'dpi', printWidth: 1e-320 })).toThrow(range);
    expect(() => calculate({ ...base, mode: 'pixels', printHeight: 25_401, unit: 'cm' })).toThrow(
      range,
    );
    expect(stats(calculate({ ...base, mode: 'pixels', printWidth: 10_000 }))[0]?.value).toBe(
      s.pixelsSize('3,000,000', '3,000'),
    );
  });

  it('copes with the largest image', () => {
    const readout = calculate({ ...base, pixelWidth: MAX_SIDE, pixelHeight: MAX_SIDE, dpi: 1 });
    expect(stats(readout)[0]?.value).toBe(s.inchesSize('1,000,000', '1,000,000'));
  });
});
