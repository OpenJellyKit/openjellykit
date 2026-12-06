import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { saasMetrics, saasReadout } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('saasMetrics', () => {
  it('matches hand-worked figures for the default month', () => {
    const m = saasMetrics(base);
    expect(m.endMrr).toBe(56000);
    expect(m.arr).toBe(672000);
    expect(m.netNewMrr).toBe(6000);
    expect(m.growth).toBeCloseTo(0.12, 12);
    expect(m.endCustomers).toBe(545);
    expect(m.arpa).toBeCloseTo(56000 / 545, 10);
    expect(m.customerChurn).toBeCloseTo(0.03, 12);
    expect(m.revenueChurn).toBeCloseTo(0.04, 12);
    expect(m.netRetention).toBeCloseTo(1, 12);
    expect(m.quickRatio).toBe(4);
    expect(m.lifetimeMonths).toBeCloseTo(100 / 3, 10);
    expect(m.ltv).toBeCloseTo(((56000 / 545) * 0.8) / 0.03, 8);
    expect(m.cac).toBe(750);
    expect(m.ltvToCac).toBeCloseTo(((56000 / 545) * 0.8) / 0.03 / 750, 10);
    expect(m.cacPaybackMonths).toBeCloseTo(750 / ((56000 / 545) * 0.8), 10);
  });

  it('textbook case: $100 ARPA, 80% margin, 2% churn, $1,000 CAC gives LTV $4,000 and 4 : 1', () => {
    const m = saasMetrics({
      ...base,
      startMrr: 10000,
      newMrr: 200,
      expansionMrr: 0,
      contractionMrr: 0,
      churnedMrr: 200,
      startCustomers: 100,
      newCustomers: 2,
      lostCustomers: 2,
      grossMargin: 80,
      salesMarketing: 2000,
    });
    expect(m.arpa).toBe(100);
    expect(m.ltv).toBeCloseTo(4000, 9);
    expect(m.cac).toBe(1000);
    expect(m.ltvToCac).toBeCloseTo(4, 12);
    expect(m.cacPaybackMonths).toBeCloseTo(12.5, 12);
    expect(m.netRetention).toBeCloseTo(0.98, 12);
  });

  it('leaves out what cannot be worked out instead of dividing by zero', () => {
    const none = saasMetrics({
      ...base,
      startMrr: 0,
      newMrr: 0,
      expansionMrr: 0,
      contractionMrr: 0,
      churnedMrr: 0,
      startCustomers: 0,
      newCustomers: 0,
      lostCustomers: 0,
      salesMarketing: 0,
    });
    expect(none).toMatchObject({
      endMrr: 0,
      arpa: null,
      growth: null,
      customerChurn: null,
      revenueChurn: null,
      netRetention: null,
      quickRatio: null,
      ltv: null,
      cac: null,
      ltvToCac: null,
      cacPaybackMonths: null,
      lifetimeMonths: null,
    });
    const noChurn = saasMetrics({ ...base, lostCustomers: 0 });
    expect(noChurn.customerChurn).toBe(0);
    expect(noChurn.ltv).toBeNull();
    expect(noChurn.cacPaybackMonths).not.toBeNull();
  });

  it('allows losing exactly everything, with decimal slack', () => {
    const m = saasMetrics({ ...base, startMrr: 0.3, contractionMrr: 0.1, churnedMrr: 0.2 });
    expect(m.revenueChurn).toBeCloseTo(1, 12);
    expect(saasMetrics({ ...base, startCustomers: 15, lostCustomers: 15 }).customerChurn).toBe(1);
  });

  it('rejects impossible inputs with a message', () => {
    expect(message(() => saasMetrics({ ...base, newMrr: -1 }))).toBe(
      'Enter revenue amounts of zero or more.',
    );
    expect(message(() => saasMetrics({ ...base, startMrr: Number.NaN }))).toBe(
      'Enter revenue amounts of zero or more.',
    );
    expect(message(() => saasMetrics({ ...base, newCustomers: 1.5 }))).toBe(
      'Enter customer counts as whole numbers of zero or more.',
    );
    expect(message(() => saasMetrics({ ...base, grossMargin: 120 }))).toBe(
      'Enter a gross margin from 0 to 100 percent.',
    );
    expect(message(() => saasMetrics({ ...base, salesMarketing: -5 }))).toBe(
      'Enter a sales and marketing spend of zero or more.',
    );
    expect(message(() => saasMetrics({ ...base, startMrr: 1e14 }))).toBe(
      'Those amounts are too large to calculate.',
    );
    expect(message(() => saasMetrics({ ...base, churnedMrr: 49_600 }))).toBe(
      'Contraction and churned MRR together cannot be more than the MRR you started with.',
    );
    expect(message(() => saasMetrics({ ...base, lostCustomers: 501 }))).toBe(
      'More customers cancelled than you had at the start of the month.',
    );
  });
});

describe('saasReadout', () => {
  it('judges the default month healthy and leads with MRR', () => {
    const readout = saasReadout(base);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'LTV:CAC is 3.65 : 1. Each new customer is expected to bring in at least three times what it cost to win.',
    });
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.slice(0, 3)).toEqual([
      { label: 'MRR at month end', value: '56,000.00' },
      { label: 'ARR', value: '672,000.00', hint: 'Month-end MRR × 12' },
      { label: 'Net new MRR', value: '6,000.00', hint: '12% on the month' },
    ]);
  });

  it('warns on a thin ratio and flags a losing one', () => {
    expect(saasReadout({ ...base, salesMarketing: 90_000 }).summary?.tone).toBe('warn');
    expect(saasReadout({ ...base, salesMarketing: 300_000 }).summary?.tone).toBe('danger');
  });

  it('explains missing figures', () => {
    const readout = saasReadout({ ...base, lostCustomers: 0, newCustomers: 0 });
    expect(readout.summary?.text).toBe('MRR at month end is 56,000.00, or 672,000.00 a year.');
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toEqual([
      'No customers cancelled this month, so churn is zero and lifetime value cannot be estimated from one month. Enter a typical month to see it.',
      'No new customers this month, so acquisition cost and the ratios that use it cannot be worked out.',
    ]);
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[6]).toEqual({
      label: 'LTV:CAC',
      value: 'Not available',
    });
  });
});
