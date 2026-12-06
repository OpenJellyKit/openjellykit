import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import {
  parseCashFlows,
  payback,
  paybackPoint,
  paybackReadout,
  periodRate,
  yearsAndMonths,
} from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);
const varied = (flows: string, extra: Partial<Inputs> = {}): Inputs => ({
  ...base,
  pattern: 'varied',
  flows,
  ...extra,
});

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('parseCashFlows', () => {
  it('reads one amount per line, with thousands commas, signs and currency', () => {
    expect(parseCashFlows('20000\n30,000\n-5,000.50\n$1 200\n€ 7\n−3\n.5')).toEqual([
      20000, 30000, -5000.5, 1200, 7, -3, 0.5,
    ]);
  });

  it('accepts semicolons and tabs, and skips blank lines and Windows line ends', () => {
    expect(parseCashFlows('1;2\t3\r\n\r\n  4  \n')).toEqual([1, 2, 3, 4]);
  });

  it('names the line of an amount it cannot read', () => {
    expect(message(() => parseCashFlows('100\n\n1,5'))).toBe('“1,5” on line 3 is not an amount.');
    expect(message(() => parseCashFlows('10, 20'))).toBe('“10, 20” on line 1 is not an amount.');
    expect(message(() => parseCashFlows('1e5'))).toBe('“1e5” on line 1 is not an amount.');
    expect(message(() => parseCashFlows('cinq'))).toBe('“cinq” on line 1 is not an amount.');
    expect(message(() => parseCashFlows('٣٠'))).toBe('“٣٠” on line 1 is not an amount.');
  });

  it('refuses empty input, too many amounts and huge amounts', () => {
    expect(message(() => parseCashFlows('  \n\n'))).toBe(
      'Enter at least one cash flow, one amount per line.',
    );
    expect(message(() => parseCashFlows('1\n'.repeat(1201)))).toBe(
      'Enter at most 1200 cash flows.',
    );
    expect(message(() => parseCashFlows('9'.repeat(400)))).toBe(
      'Those amounts are too large to calculate.',
    );
  });

  it('reads 1,200 amounts quickly', () => {
    expect(parseCashFlows('12,345.67\n'.repeat(1200))).toHaveLength(1200);
  });
});

describe('paybackPoint', () => {
  it('interpolates inside the period where the running total crosses zero', () => {
    // -100000 → -82000 → -56000 → -24000 → +11000: 3 + 24000 / 35000.
    expect(paybackPoint(100000, [18000, 26000, 32000, 35000]).periods).toBeCloseTo(
      3 + 24000 / 35000,
      12,
    );
  });

  it('lands exactly on a period end', () => {
    expect(paybackPoint(100000, [25000, 25000, 25000, 25000, 25000]).periods).toBe(4);
    expect(paybackPoint(0.3, [0.1, 0.1, 0.1]).periods).toBe(3);
  });

  it('reports never when the flows fall short, and zero when nothing was invested', () => {
    expect(paybackPoint(100, [10, 20, 30])).toEqual({ periods: null, fallsBackAt: null });
    expect(paybackPoint(0, [10]).periods).toBe(0);
  });

  it('notices when the running total turns negative again', () => {
    expect(paybackPoint(100, [60, 60, -50, 10])).toEqual({ periods: 1 + 40 / 60, fallsBackAt: 3 });
  });

  it('works past negative early flows', () => {
    expect(paybackPoint(100, [-50, 100, 100]).periods).toBeCloseTo(2.5, 12);
  });
});

describe('periodRate', () => {
  it('turns a yearly rate into the equivalent rate per period', () => {
    expect(periodRate(8, 'years')).toBeCloseTo(0.08, 15);
    expect(periodRate((1.01 ** 12 - 1) * 100, 'months')).toBeCloseTo(0.01, 12);
    expect(periodRate((1.02 ** 4 - 1) * 100, 'quarters')).toBeCloseTo(0.02, 12);
    expect(periodRate(0, 'months')).toBe(0);
  });
});

describe('payback', () => {
  it('computes simple and discounted payback against hand-worked figures', () => {
    const result = payback(varied('18000\n26000\n32000\n35000\n35000\n30000', { discountRate: 8 }));
    expect(result.simple.periods).toBeCloseTo(3.685714285714, 9);
    const present = [18000, 26000, 32000, 35000, 35000].map(
      (flow, index) => flow / 1.08 ** (index + 1),
    );
    const beforeLast = -100000 + present.slice(0, 4).reduce((sum, value) => sum + value, 0);
    expect(result.discounted.periods).toBeCloseTo(4 + -beforeLast / (present[4] ?? 1), 9);
    expect(result.netCash).toBe(76000);
    expect(result.npv).toBeCloseTo(
      -100000 +
        [18000, 26000, 32000, 35000, 35000, 30000].reduce(
          (sum, flow, index) => sum + flow / 1.08 ** (index + 1),
          0,
        ),
      6,
    );
    expect(result.rows).toHaveLength(6);
    expect(result.rows[3]?.cumulative).toBe(11000);
  });

  it('builds even cash flows from the amount and the number of periods', () => {
    const result = payback({
      ...base,
      pattern: 'even',
      perPeriod: 25000,
      periods: 6,
      discountRate: 0,
    });
    expect(result.flows).toEqual([25000, 25000, 25000, 25000, 25000, 25000]);
    expect(result.simple.periods).toBe(4);
    expect(result.discounted.periods).toBe(4);
  });

  it('discounts monthly flows at the monthly equivalent of the yearly rate', () => {
    const yearly = (1.01 ** 12 - 1) * 100;
    const result = payback({
      ...base,
      pattern: 'even',
      perPeriod: 1000,
      periods: 24,
      period: 'months',
      investment: 1000,
      discountRate: yearly,
    });
    expect(result.discounted.periods).toBeCloseTo(1 + (1000 - 1000 / 1.01) / (1000 / 1.01 ** 2), 9);
  });

  it('rejects impossible inputs with a message', () => {
    expect(message(() => payback({ ...base, investment: -1 }))).toBe(
      'Enter an initial investment of zero or more.',
    );
    expect(message(() => payback({ ...base, investment: Number.NaN }))).toBe(
      'Enter an initial investment of zero or more.',
    );
    expect(message(() => payback({ ...base, discountRate: 101 }))).toBe(
      'Enter a discount rate from 0 to 100 percent.',
    );
    expect(message(() => payback({ ...base, pattern: 'even', periods: 2.5 }))).toBe(
      'Enter a whole number of periods from 1 to 1200.',
    );
    expect(message(() => payback({ ...base, pattern: 'even', periods: 0 }))).toBe(
      'Enter a whole number of periods from 1 to 1200.',
    );
    expect(message(() => payback({ ...base, pattern: 'even', perPeriod: Number.NaN }))).toBe(
      'Enter a cash flow per period.',
    );
    expect(message(() => payback({ ...base, investment: 1e16 }))).toBe(
      'Those amounts are too large to calculate.',
    );
  });
});

describe('yearsAndMonths', () => {
  it('splits years and carries twelve months', () => {
    expect(yearsAndMonths(3.6857)).toEqual({ years: 3, months: 8 });
    expect(yearsAndMonths(1.99)).toEqual({ years: 2, months: 0 });
    expect(yearsAndMonths(0.5)).toEqual({ years: 0, months: 6 });
  });
});

describe('paybackReadout', () => {
  it('leads with both paybacks for the sample', () => {
    const readout = paybackReadout(base);
    expect(readout.summary?.text).toBe(
      'The investment pays for itself in 3.69 years, or 4.42 years once its cash flows are discounted.',
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Payback period',
      value: '3.69 years',
      hint: 'About 3 years and 8 months',
    });
  });

  it('says when the investment is never recovered', () => {
    const readout = paybackReadout(varied('10\n10', { investment: 1000 }));
    expect(readout.summary).toEqual({
      tone: 'warn',
      text: 'The cash flows entered do not recover the investment within 2 years.',
    });
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe('Not reached');
  });

  it('says when only the undiscounted flows pay it back', () => {
    const readout = paybackReadout(varied('50\n50', { investment: 100, discountRate: 10 }));
    expect(readout.summary?.text).toBe(
      'The investment pays for itself in 2 years, but not within the periods entered once its cash flows are discounted.',
    );
  });

  it('warns when the total falls back below zero, and explains the monthly rate', () => {
    const readout = paybackReadout(
      varied('60\n60\n-50', { investment: 100, period: 'months', discountRate: 12 }),
    );
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes.map((note) => note.kind === 'note' && note.text)).toEqual([
      'The running total drops below zero again in period 3, so the investment is not recovered for good at the payback point. Check the later cash flows.',
      'Each period is discounted at 0.9489%, the equivalent of the yearly rate.',
    ]);
  });

  it('says one period in the singular', () => {
    const readout = paybackReadout(varied('100', { investment: 100, discountRate: 0 }));
    expect(readout.summary?.text).toBe(
      'The investment pays for itself in 1 year, or 1 year once its cash flows are discounted.',
    );
    const monthly = paybackReadout(
      varied('100', { investment: 100, discountRate: 0, period: 'months' }),
    );
    const [stats] = monthly.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('1 month');
    const quarterly = paybackReadout(
      varied('100', { investment: 100, discountRate: 0, period: 'quarters' }),
    );
    const [quarterStats] = quarterly.sections;
    expect(quarterStats?.kind === 'stats' && quarterStats.stats[0]?.value).toBe('1 quarter');
  });

  it('handles a zero investment and quarters', () => {
    expect(paybackReadout(varied('5', { investment: 0 })).summary?.text).toBe(
      'There is nothing to pay back: the initial investment is zero.',
    );
    const quarters = paybackReadout(
      varied('50\n50\n50', { investment: 100, period: 'quarters', discountRate: 0 }),
    );
    const [stats] = quarters.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Payback period',
      value: '2 quarters',
      hint: 'About 0.5 years',
    });
  });

  it('says a quarterly payback of exactly one year in the singular', () => {
    const readout = paybackReadout(
      varied('25\n25\n25\n25', { investment: 100, period: 'quarters', discountRate: 0 }),
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Payback period',
      value: '4 quarters',
      hint: 'About 1 year',
    });
  });

  it('says a quarterly payback of one and a half years in the plural', () => {
    const readout = paybackReadout(
      varied('20\n20\n20\n20\n10\n10', { investment: 100, period: 'quarters', discountRate: 0 }),
    );
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: 'Payback period',
      value: '6 quarters',
      hint: 'About 1.5 years',
    });
  });
});
