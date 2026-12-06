import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { aspect, calculate, nearestEven } from './logic';
import type { Inputs } from './options';
import { s } from './strings';

const base: Inputs = {
  width: 1920,
  height: 1080,
  side: 'width',
  targetWidth: 1280,
  targetHeight: 720,
};

function stats(readout: Readout) {
  const section = readout.sections[0] as Extract<ReadoutSection, { kind: 'stats' }>;
  return section.stats;
}

function rows(readout: Readout) {
  const section = readout.sections[1] as Extract<ReadoutSection, { kind: 'rows' }>;
  return section.rows;
}

describe('aspect', () => {
  it('reduces and scales a 16:9 size by width', () => {
    const result = aspect(base);
    expect(result.ratio).toEqual({ a: 16, b: 9 });
    expect(result.scaled).toEqual({ width: 1280, height: 720 });
    expect(result.factor).toBeCloseTo(2 / 3, 12);
    expect(result.named?.label).toBe('16:9');
  });

  it('scales by height', () => {
    const result = aspect({
      ...base,
      width: 4000,
      height: 3000,
      side: 'height',
      targetHeight: 600,
    });
    expect(result.ratio).toEqual({ a: 4, b: 3 });
    expect(result.scaled).toEqual({ width: 800, height: 600 });
  });

  it('keeps precision for sizes that do not reduce neatly', () => {
    const result = aspect({ ...base, width: 1366, height: 768, targetWidth: 1000 });
    expect(result.ratio).toEqual({ a: 683, b: 384 });
    expect(result.scaled.height).toBeCloseTo((1000 * 768) / 1366, 10);
  });

  it('works with portrait, square, decimal and huge sizes', () => {
    expect(aspect({ ...base, width: 1080, height: 1920 }).ratio).toEqual({ a: 9, b: 16 });
    expect(aspect({ ...base, width: 5, height: 5 }).ratio).toEqual({ a: 1, b: 1 });
    expect(aspect({ ...base, width: 29.7, height: 21 }).ratio).toEqual({ a: 99, b: 70 });
    expect(aspect({ ...base, width: 1e9, height: 5e8, targetWidth: 2 }).scaled.height).toBe(1);
  });

  it('refuses missing or non-positive sizes', () => {
    expect(() => aspect({ ...base, width: 0 })).toThrow(s.enterSize);
    expect(() => aspect({ ...base, height: Number.NaN })).toThrow(s.enterSize);
    expect(() => aspect({ ...base, width: -16 })).toThrow(s.enterSize);
    expect(() => aspect({ ...base, targetWidth: 0 })).toThrow(s.enterTarget);
    expect(() => aspect({ ...base, side: 'height', targetHeight: -1 })).toThrow(s.enterTarget);
  });

  it('ignores the target for the side not in use', () => {
    expect(() => aspect({ ...base, targetHeight: 0 })).not.toThrow();
  });
});

describe('nearestEven', () => {
  it('rounds to even numbers, never below 2', () => {
    expect(nearestEven(719)).toBe(720);
    expect(nearestEven(721)).toBe(722);
    expect(nearestEven(720.4)).toBe(720);
    expect(nearestEven(0.3)).toBe(2);
  });
});

describe('calculate', () => {
  it('shows the ratio, the name and the scaled size', () => {
    const readout = calculate(base);
    expect(stats(readout)[0]).toMatchObject({ value: '16:9', hint: s.exactly('16:9') });
    expect(stats(readout)[1]?.value).toBe(s.decimalValue('1.7778'));
    expect(stats(readout)[2]?.value).toBe(s.landscape);
    expect(rows(readout)[0]).toMatchObject({ value: s.size('1,280', '720'), hint: undefined });
    expect(rows(readout)[3]?.value).toBe(s.scaleValue('66.67'));
  });

  it('says when a size is only close to a named ratio', () => {
    const readout = calculate({ ...base, width: 1366, height: 768 });
    expect(stats(readout)[0]?.hint).toBe(s.closeTo('16:9', '0.05', true));
    expect(stats(readout)[0]?.value).toBe('683:384');
  });

  it('says when no named ratio is close', () => {
    expect(stats(calculate({ ...base, width: 1000, height: 700 }))[0]?.hint).toBe(s.noCommonName);
    expect(stats(calculate({ ...base, width: 700, height: 700 }))[2]?.value).toBe(s.square);
    expect(stats(calculate({ ...base, width: 700, height: 900 }))[2]?.value).toBe(s.portrait);
  });

  it('notes rounding of the derived side', () => {
    const readout = calculate({ ...base, width: 1366, height: 768, targetWidth: 1000 });
    expect(rows(readout)[0]?.value).toBe(s.size('1,000', '562'));
    expect(rows(readout)[0]?.hint).toBe(s.roundedNote('562.225476', '562'));
    expect(rows(readout)[2]?.value).toBe(s.size('1,000', '562'));
  });
});
