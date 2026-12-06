import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import { analyse, irrs, MAX_FLOWS, npv, npvReadout, parseFlows, payback } from './logic';
import { fields } from './options';

describe('parseFlows', () => {
  it('reads lines, spaces, semicolons, signs, brackets and thousands separators', () => {
    expect(parseFlows('3000\n4,200.50; -1,000  (250)\t−75 +5 $1,000 .5')).toEqual([
      3000, 4200.5, -1000, -250, -75, 5, 1000, 0.5,
    ]);
    expect(parseFlows('-$300 ($40) 0 -0')).toEqual([-300, -40, 0, 0]);
  });

  it('rejects text, ambiguous commas and empty input', () => {
    expect(() => parseFlows('100 abc')).toThrow('“abc” (cash flow 2) is not an amount.');
    expect(() => parseFlows('1,5')).toThrow(ToolError);
    expect(() => parseFlows('١٠٠')).toThrow(ToolError);
    expect(() => parseFlows('100 🙂')).toThrow(ToolError);
    expect(() => parseFlows('  \n ')).toThrow(new ToolError('Enter at least one cash flow.'));
    expect(() => parseFlows('1e5')).toThrow(ToolError);
    expect(() => parseFlows('99999999999999')).toThrow(
      new ToolError('Those amounts are too large to calculate.'),
    );
  });

  it('caps the number of flows', () => {
    expect(parseFlows(Array.from({ length: MAX_FLOWS }, () => '1').join('\n'))).toHaveLength(
      MAX_FLOWS,
    );
    expect(() => parseFlows(Array.from({ length: MAX_FLOWS + 1 }, () => '1').join(' '))).toThrow(
      new ToolError(`Enter at most ${MAX_FLOWS} cash flows.`),
    );
  });
});

describe('npv', () => {
  it('matches a spreadsheet NPV with the initial investment added outside', () => {
    // NPV(10%, 3000, 4200, 6800) - 10000 = 1307.29; NPV(10%, -10000, 3000, 4200, 6800) = 1188.44
    expect(npv(0.1, [-10_000, 3000, 4200, 6800])).toBeCloseTo(1307.29, 2);
    expect(npv(0.1, [-10_000, 3000, 4200, 6800]) / 1.1).toBeCloseTo(1188.44, 2);
  });

  it('is the plain sum at 0%', () => {
    expect(npv(0, [-5, 2, 2, 2])).toBe(1);
  });
});

describe('irrs', () => {
  it('matches the spreadsheet IRR examples', () => {
    // IRR(-70000, 12000, 15000, 18000, 21000, 26000) = 8.66%; without the last year -2.12%
    const [full] = irrs([-70_000, 12_000, 15_000, 18_000, 21_000, 26_000]);
    expect(full).toBeCloseTo(0.086631, 5);
    const [short] = irrs([-70_000, 12_000, 15_000, 18_000, 21_000]);
    expect(short).toBeCloseTo(-0.021245, 5);
  });

  it('finds simple and exact roots', () => {
    expect(irrs([-100, 110])[0]).toBeCloseTo(0.1, 10);
    expect(irrs([-100, 100])[0]).toBeCloseTo(0, 10);
  });

  it('finds every root when the flows change sign twice', () => {
    const roots = irrs([-100, 230, -132]);
    expect(roots).toHaveLength(2);
    expect(roots[0]).toBeCloseTo(0.1, 8);
    expect(roots[1]).toBeCloseTo(0.2, 8);
  });

  it('returns nothing without a sign change or a root in range', () => {
    expect(irrs([100, 200])).toEqual([]);
    expect(irrs([-100, -5])).toEqual([]);
    expect(irrs([-100, 0, 0, 0])).toEqual([]);
    // A loss of 99.99% has its root below -99%.
    expect(irrs([-10_000, 1])).toEqual([]);
  });

  it('handles a long monthly series without overflowing', () => {
    const flows = [-100_000, ...Array.from({ length: MAX_FLOWS }, () => 1000)];
    const [root] = irrs(flows);
    expect(root).toBeDefined();
    expect(npv(root ?? 0, flows)).toBeCloseTo(0, 4);
  });

  it('reports no root where the NPV overflows to an undefined value', () => {
    // At the lowest rates the last two discounted flows overflow to +∞ and −∞, whose sum is NaN.
    const flows = [-1_000_000, ...Array.from({ length: 598 }, () => 0), 1_000_000, -1_000_000];
    for (const root of irrs(flows)) expect(Number.isFinite(npv(root, flows))).toBe(true);
    expect(irrs(flows)).toEqual([]);
  });

  it('finds a high rate in a long series', () => {
    const flows = [-1, 5, ...Array.from({ length: 598 }, () => 0)];
    const roots = irrs(flows);
    expect(roots).toHaveLength(1);
    expect(roots[0]).toBeCloseTo(4, 8);
  });
});

describe('payback', () => {
  it('interpolates within the period of recovery', () => {
    expect(payback([-1000, 400, 400, 400])).toBeCloseTo(2.5, 10);
    expect(payback([-1000, 1000])).toBe(1);
  });

  it('is zero without an outlay and null when never recovered', () => {
    expect(payback([0, 100])).toBe(0);
    expect(payback([-1000, 100, 100])).toBeNull();
  });

  it('counts an outlay that comes later', () => {
    expect(payback([0, -100, 200])).toBeCloseTo(1.5, 10);
  });
});

describe('analyse', () => {
  it('summarises a project', () => {
    const result = analyse({ initial: 10_000, rate: 10, flows: [3000, 4200, 6800] });
    expect(result.npv).toBeCloseTo(1307.29, 2);
    expect(result.profitabilityIndex).toBeCloseTo(11_307.29 / 10_000, 5);
    expect(result.simplePayback).toBeCloseTo(2 + 2800 / 6800, 10);
    expect(result.discountedPayback).toBeGreaterThan(result.simplePayback ?? 0);
    expect(result.pvIn - result.pvOut).toBeCloseTo(result.npv, 8);
  });

  it.each([
    [{ rate: -100 }, 'Enter a discount rate between −99% and 1,000%.'],
    [{ rate: 1001 }, 'Enter a discount rate between −99% and 1,000%.'],
    [{ rate: Number.NaN }, 'Enter a discount rate between −99% and 1,000%.'],
    [{ initial: -1 }, 'The initial investment cannot be negative. Enter it as a positive amount.'],
    [{ initial: 1e14 }, 'Those amounts are too large to calculate.'],
    [{ flows: [] }, 'Enter at least one cash flow.'],
  ])('rejects %o', (input, message) => {
    expect(() => analyse({ initial: 100, rate: 10, flows: [50, 60], ...input })).toThrow(
      new ToolError(message),
    );
  });
});

describe('npvReadout', () => {
  it('reads the default example', () => {
    const readout = npvReadout(defaultValues(fields));
    expect(readout.summary?.tone).toBe('ok');
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.label)).toEqual([
      'Net present value',
      'Internal rate of return',
      'Discounted payback',
    ]);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toHaveLength(5);
  });

  it('warns about several rates and says when there is none', () => {
    const several = npvReadout({ ...defaultValues(fields), initial: 100, flows: '230 -132' });
    expect(
      several.sections.some((section) => section.kind === 'note' && section.tone === 'warn'),
    ).toBe(true);
    const none = npvReadout({ ...defaultValues(fields), initial: 0, flows: '100 200' });
    const [stats] = none.sections;
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe('None');
    expect(stats?.kind === 'stats' && stats.stats[2]?.value).toBe('0 years');
  });
});
