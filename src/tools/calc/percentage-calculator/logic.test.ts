import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  adjustBy,
  percentageReadout,
  percentChange,
  percentOf,
  subtract,
  tidy,
  whatPercent,
} from './logic';

describe('percentOf', () => {
  it('computes a percentage of a number', () => {
    expect(percentOf(20, 150)).toBe(30);
    expect(percentOf(7.5, 200)).toBe(15);
    expect(percentOf(150, 80)).toBe(120);
    expect(percentOf(0, 99)).toBe(0);
    expect(percentOf(-10, 50)).toBe(-5);
  });

  it('avoids floating-point noise', () => {
    expect(percentOf(10, 0.3)).toBe(0.03);
    expect(percentOf(17.5, 80)).toBe(14);
    expect(tidy(0.1 + 0.2)).toBe(0.3);
  });
});

describe('subtract', () => {
  it('gives the decimal answer where plain subtraction leaves noise', () => {
    expect(1_000_000.001 - 1_000_000).not.toBe(0.001);
    expect(subtract(1_000_000.001, 1_000_000)).toBe(0.001);
    expect(subtract(-0.5000001, -0.5)).toBe(-0.0000001);
    expect(subtract(100, 99.9999999)).toBe(0.0000001);
    expect(subtract(0.3, 0.1)).toBe(0.2);
    expect(subtract(1e-7, 5e-8)).toBe(5e-8);
  });

  it('leaves ordinary differences alone', () => {
    expect(subtract(75, 50)).toBe(25);
    expect(subtract(50, 75)).toBe(-25);
    expect(subtract(5, 5)).toBe(0);
    expect(subtract(19.99, 0.01)).toBe(19.98);
    expect(subtract(1e21, 1)).toBe(1e21);
  });
});

describe('whatPercent', () => {
  it('computes the share', () => {
    expect(whatPercent(30, 150)).toBe(20);
    expect(whatPercent(1, 3)).toBeCloseTo(33.3333333333, 9);
    expect(whatPercent(250, 100)).toBe(250);
    expect(whatPercent(0, 5)).toBe(0);
  });

  it('refuses a zero total', () => {
    expect(() => whatPercent(5, 0)).toThrow(ToolError);
  });
});

describe('percentChange', () => {
  it('computes increases and decreases', () => {
    expect(percentChange(50, 75)).toBe(50);
    expect(percentChange(80, 60)).toBe(-25);
    expect(percentChange(10, 10)).toBe(0);
    expect(percentChange(100, 0)).toBe(-100);
  });

  it('measures against the magnitude of a negative start', () => {
    expect(percentChange(-50, -25)).toBe(50);
    expect(percentChange(-10, 10)).toBe(200);
  });

  it('refuses a zero starting value', () => {
    expect(() => percentChange(0, 10)).toThrow(/starting value cannot be zero/);
  });

  it('stays exact when the two values are nearly equal', () => {
    expect(percentChange(1_000_000, 1_000_000.001)).toBe(0.0000001);
    expect(percentChange(-0.5, -0.5000001)).toBe(-0.00002);
  });
});

describe('adjustBy', () => {
  it('increases and decreases', () => {
    expect(adjustBy(200, 15)).toBe(230);
    expect(adjustBy(200, -15)).toBe(170);
    expect(adjustBy(100, -100)).toBe(0);
    expect(adjustBy(19.99, 20)).toBe(23.988);
  });

  it('shows that a rise and an equal fall do not cancel', () => {
    expect(adjustBy(adjustBy(100, 20), -20)).toBe(96);
  });
});

describe('percentageReadout', () => {
  const headline = (mode: Parameters<typeof percentageReadout>[0], x: number, y: number) => {
    const [first] = percentageReadout(mode, x, y).sections;
    return first?.kind === 'stats' ? first.stats[0] : undefined;
  };

  it('labels each kind of question', () => {
    expect(headline('of', 20, 150)).toEqual({ label: '20% of 150', value: '30' });
    expect(headline('is-what', 30, 150)).toEqual({
      label: '30 as a percentage of 150',
      value: '20%',
    });
    expect(headline('change', 50, 75)).toMatchObject({ value: '+50%', hint: 'A 50% increase' });
    expect(headline('change', 80, 60)).toMatchObject({ value: '-25%', hint: 'A 25% decrease' });
    expect(headline('adjust', 200, -15)).toEqual({ label: '200 decreased by 15%', value: '170' });
  });

  it('includes the filled-in formula', () => {
    const working = percentageReadout('of', 20, 150).sections[1];
    expect(working?.kind === 'rows' && working.rows[0]?.value).toBe('20 ÷ 100 × 150 = 30');
  });

  it('rejects missing numbers', () => {
    expect(() => percentageReadout('of', Number.NaN, 5)).toThrow(/Enter both numbers/);
  });

  const stats = (mode: Parameters<typeof percentageReadout>[0], x: number, y: number) => {
    const [first] = percentageReadout(mode, x, y).sections;
    return first?.kind === 'stats' ? first.stats : [];
  };
  const working = (mode: Parameters<typeof percentageReadout>[0], x: number, y: number) => {
    const section = percentageReadout(mode, x, y).sections[1];
    return section?.kind === 'rows' ? section.rows : [];
  };

  it('shows a small share instead of rounding it to zero', () => {
    expect(stats('is-what', 1, 1_000_000_000)).toEqual([
      { label: '1 as a percentage of 1,000,000,000', value: '0.0000001%' },
    ]);
    expect(working('is-what', 1, 1_000_000_000)[0]?.value).toBe(
      '1 ÷ 1,000,000,000 × 100 = 0.0000001%',
    );
  });

  it('shows a small change, and the inputs that produced it, in full', () => {
    expect(stats('change', 1_000_000, 1_000_000.001)).toEqual([
      {
        label: 'Change from 1,000,000 to 1,000,000.001',
        value: '+0.0000001%',
        hint: 'A 0.0000001% increase',
      },
      { label: 'Difference', value: '+0.001' },
    ]);
    expect(working('change', 1_000_000, 1_000_000.001)[0]?.value).toBe(
      '(1,000,000.001 − 1,000,000) ÷ |1,000,000| × 100 = 0.0000001%',
    );
    expect(stats('change', -0.5, -0.5000001)).toEqual([
      {
        label: 'Change from -0.5 to -0.5000001',
        value: '-0.00002%',
        hint: 'A 0.00002% decrease',
      },
      { label: 'Difference', value: '-0.0000001' },
    ]);
  });

  it('adjusts small numbers and by small percentages', () => {
    expect(stats('adjust', 0.0000001, 50)).toEqual([
      { label: '0.0000001 increased by 50%', value: '0.00000015' },
      { label: 'Amount of change', value: '+0.00000005' },
    ]);
    expect(stats('adjust', 200, 0.0000001)).toEqual([
      { label: '200 increased by 0.0000001%', value: '200.0000002' },
      { label: 'Amount of change', value: '+0.0000002' },
    ]);
  });

  it('signs the amount of change by its own direction', () => {
    expect(stats('adjust', 200, 15)[1]).toEqual({ label: 'Amount of change', value: '+30' });
    expect(stats('adjust', 200, -15)[1]).toEqual({ label: 'Amount of change', value: '-30' });
    expect(stats('adjust', -200, 15)).toEqual([
      { label: '-200 increased by 15%', value: '-230' },
      { label: 'Amount of change', value: '-30' },
    ]);
    expect(stats('adjust', 200, 0)[1]).toEqual({ label: 'Amount of change', value: '0' });
  });

  it('works out the rest without losing it to rounding', () => {
    expect(working('of', 20, 150)[1]).toMatchObject({ value: '120', hint: '80% of 150' });
    expect(working('of', 99.9999999, 150)).toMatchObject([
      { value: '99.9999999 ÷ 100 × 150 = 149.99999985' },
      { value: '0.00000015', hint: '0.0000001% of 150' },
    ]);
    expect(working('of', 150, 80)[1]).toMatchObject({ value: '-40', hint: '-50% of 80' });
  });

  it('keeps twelve significant digits in results and every digit of an input', () => {
    expect(stats('is-what', 1, 3)[0]?.value).toBe('33.3333333333%');
    expect(stats('of', 50, 246_913_578_024)[0]).toEqual({
      label: '50% of 246,913,578,024',
      value: '123,456,789,012',
    });
    expect(stats('of', 12.3456789012345, 100)[0]).toEqual({
      label: '12.3456789012345% of 100',
      value: '12.3456789012',
    });
    expect(stats('of', 10, 0.3)[0]).toEqual({ label: '10% of 0.3', value: '0.03' });
  });

  it('writes the very smallest values in scientific notation', () => {
    expect(stats('is-what', 1, 1e12)[0]?.value).toBe('1e-10%');
    expect(stats('of', 1.5e-10, 100)[0]).toEqual({ label: '1.5e-10% of 100', value: '1.5e-10' });
    expect(stats('is-what', 1, 100_000_000_000)[0]?.value).toBe('0.000000001%');
  });

  it('never shows a negative zero', () => {
    expect(stats('change', 5, 5)).toEqual([
      { label: 'Change from 5 to 5', value: '0%', hint: 'No change' },
      { label: 'Difference', value: '0' },
    ]);
    expect(stats('of', -10, 0)[0]).toEqual({ label: '-10% of 0', value: '0' });
  });
});
