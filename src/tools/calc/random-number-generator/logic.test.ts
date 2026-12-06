import { describe, expect, it } from 'vitest';
import type { RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import {
  describeDraw,
  drawNumbers,
  drawSteps,
  formatStep,
  grid,
  possibleValues,
  type DrawOptions,
} from './logic';
import { s } from './strings';

const base: DrawOptions = {
  min: 1,
  max: 6,
  kind: 'integer',
  places: 2,
  count: 1,
  unique: false,
  sort: 'none',
  separator: 'newline',
};

const zero: RandomBelow = () => 0;
const top: RandomBelow = (n) => n - 1;

describe('grid', () => {
  it('includes both ends of an integer range', () => {
    expect(grid(base)).toEqual({ low: 1, high: 6, scale: 1 });
    expect(drawNumbers(base, zero)).toBe('1');
    expect(drawNumbers(base, top)).toBe('6');
  });

  it('turns decimal ends into exact steps', () => {
    expect(grid({ ...base, kind: 'decimal', min: 0.7, max: 1.3, places: 1 })).toEqual({
      low: 7,
      high: 13,
      scale: 10,
    });
    expect(grid({ ...base, kind: 'decimal', min: 0.105, max: 0.2, places: 2 })).toMatchObject({
      low: 11,
      high: 20,
    });
    expect(possibleValues({ ...base, kind: 'decimal', min: 0, max: 1, places: 2 })).toBe(101);
  });

  it('ignores decimal places for whole numbers and rounds inward for fractional ends', () => {
    expect(grid({ ...base, min: 0.5, max: 3.5 })).toEqual({ low: 1, high: 3, scale: 1 });
  });

  it('refuses ranges it cannot draw from exactly', () => {
    const cases: [Partial<DrawOptions>, string][] = [
      [{ min: Number.NaN }, s.enterRange],
      [{ min: 7, max: 6 }, s.reversed],
      [{ max: 2 ** 60 }, s.tooBig],
      [{ kind: 'decimal', places: 10, min: 0, max: 1e9 }, s.tooWide],
      [{ min: 0.2, max: 0.8 }, s.emptyGrid(0)],
    ];
    for (const [patch, message] of cases) {
      expect(() => drawNumbers({ ...base, ...patch })).toThrow(ToolError);
      expect(() => drawNumbers({ ...base, ...patch })).toThrow(message);
    }
  });

  it('covers the widest exact range', () => {
    const options = { ...base, min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER };
    expect(() => drawNumbers(options)).toThrow(s.tooWide);
    const half = { ...base, min: 0, max: Number.MAX_SAFE_INTEGER };
    expect(drawNumbers(half, top)).toBe('9007199254740991');
  });

  it('refuses a range one value wider than it can draw from', () => {
    // 2^53 + 1 values: the count rounds down to 2^53 in floating point.
    expect(() => grid({ ...base, min: -(2 ** 52), max: 2 ** 52 })).toThrow(s.tooWide);
    expect(possibleValues({ ...base, min: -(2 ** 52), max: 2 ** 52 - 1 })).toBe(2 ** 53);
  });
});

describe('drawSteps', () => {
  it('stays in range and hits every value over many draws', () => {
    const seen = new Set(drawSteps({ ...base, count: 2000 }));
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('draws without repeats, even from a huge range', () => {
    const all = drawSteps({ ...base, min: 1, max: 10, count: 10, unique: true });
    expect([...all].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const few = drawSteps({ ...base, min: 0, max: 1e15, count: 1000, unique: true });
    expect(new Set(few).size).toBe(1000);
    const many = drawSteps({ ...base, min: 1, max: 20_000, count: 10_000, unique: true });
    expect(new Set(many).size).toBe(10_000);
  });

  it('gives every unordered lottery draw a fair chance', () => {
    // 2 from {1, 2, 3}: three pairs, each about a third of the time.
    const counts = new Map<string, number>();
    for (let i = 0; i < 6000; i++) {
      const key = drawSteps({
        ...base,
        min: 1,
        max: 3,
        count: 2,
        unique: true,
        sort: 'asc',
      }).join();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(['1,2', '1,3', '2,3']);
    for (const count of counts.values()) expect(Math.abs(count - 2000)).toBeLessThan(250);
  });

  it('sorts both ways', () => {
    const up = drawSteps({ ...base, max: 1000, count: 50, sort: 'asc' });
    expect(up).toEqual([...up].sort((a, b) => a - b));
    const down = drawSteps({ ...base, max: 1000, count: 50, sort: 'desc' });
    expect(down).toEqual([...down].sort((a, b) => b - a));
  });

  it('refuses counts out of range and impossible unique draws', () => {
    for (const count of [0, -1, 1.5, 10_001]) {
      expect(() => drawSteps({ ...base, count })).toThrow(s.badCount(10_000));
    }
    expect(() => drawSteps({ ...base, count: 7, unique: true })).toThrow(s.notEnough('6'));
  });
});

describe('formatting', () => {
  it('prints decimals with a fixed number of places and no negative zero', () => {
    expect(formatStep(7, 10)).toBe('0.7');
    expect(formatStep(-5, 100)).toBe('-0.05');
    expect(formatStep(100, 100)).toBe('1.00');
    expect(formatStep(-0, 1)).toBe('0');
    expect(formatStep(-0, 100)).toBe('0.00');
  });

  it('prints the drawn step exactly, even where division would round', () => {
    expect(formatStep(8267022877713955, 1e5)).toBe('82670228777.13955');
    expect(formatStep(-6685490452219157, 1e4)).toBe('-668549045221.9157');
    expect(formatStep(9007199254740991, 1e10)).toBe('900719.9254740991');
    expect(formatStep(3, 1e10)).toBe('0.0000000003');
  });

  it('joins with the chosen separator', () => {
    const options = { ...base, count: 3 };
    expect(drawNumbers({ ...options, separator: 'comma' }, zero)).toBe('1, 1, 1');
    expect(drawNumbers({ ...options, separator: 'space' }, top)).toBe('6 6 6');
    expect(drawNumbers(options, zero)).toBe('1\n1\n1');
    expect(
      drawNumbers({ ...base, kind: 'decimal', min: -1, max: 1, places: 3, count: 2 }, zero),
    ).toBe('-1.000\n-1.000');
  });

  it('describes the draw, or nothing while the options are invalid', () => {
    expect(describeDraw({ ...base, count: 3 })).toBe(s.summary(3, '6'));
    expect(describeDraw({ ...base, min: 9 })).toBeNull();
  });
});
