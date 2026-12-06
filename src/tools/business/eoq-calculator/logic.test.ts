import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { eoqPlan, eoqReadout, Z_SCORES } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

const base: Inputs = {
  annualDemand: 1000,
  orderCost: 10,
  holdingCost: 0.5,
  daysPerYear: 365,
  leadTime: 0,
  demandSd: 0,
  serviceLevel: '95',
};

const message = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
};

describe('eoqPlan', () => {
  it('finds the textbook EOQ: sqrt(2DS/H)', () => {
    const r = eoqPlan(base);
    expect(r.eoq).toBe(200);
    expect(r.quantity).toBe(200);
    expect(r.ordersPerYear).toBe(5);
    expect(r.daysBetweenOrders).toBe(73);
    // At the EOQ ordering and holding cost are equal: 5 × 10 and 100 × 0.5.
    expect(r.annualOrdering).toBe(50);
    expect(r.annualHolding).toBe(50);
    expect(r.totalCost).toBe(100);
  });

  it('matches a second known answer: D 1200, S 100, H 6 gives 200', () => {
    const r = eoqPlan({ ...base, annualDemand: 1200, orderCost: 100, holdingCost: 6 });
    expect(r.eoq).toBeCloseTo(200, 10);
    expect(r.quantity).toBe(200);
    expect(r.totalCost).toBeCloseTo(1200, 9);
  });

  it('picks the cheaper whole neighbour of a fractional EOQ', () => {
    const r = eoqPlan({ ...base, annualDemand: 12_000, orderCost: 50, holdingCost: 2.5 });
    expect(r.eoq).toBeCloseTo(Math.sqrt(480_000), 10);
    expect(r.eoq).toBeCloseTo(692.8203, 4);
    const cost = (q: number) => (12_000 / q) * 50 + (q / 2) * 2.5;
    expect(r.quantity).toBe(cost(692) <= cost(693) ? 692 : 693);
    expect(r.totalCost).toBeCloseTo(Math.min(cost(692), cost(693)), 9);
  });

  it('computes safety stock and the reorder point for the default inputs', () => {
    const defaults = Object.fromEntries(
      Object.entries(fields).map(([key, f]) => [key, f.default]),
    ) as Inputs;
    const r = eoqPlan(defaults);
    expect(r.dailyDemand).toBeCloseTo(12_000 / 365, 10);
    expect(r.leadTimeDemand).toBeCloseTo((12_000 / 365) * 7, 10);
    expect(r.safetyStockExact).toBeCloseTo(1.6449 * 10 * Math.sqrt(7), 10);
    expect(r.safetyStockExact).toBeCloseTo(43.52, 2);
    expect(r.safetyStock).toBe(44);
    // 230.137 + 43.520 = 273.657, rounded up.
    expect(r.reorderPoint).toBe(274);
    expect(r.safetyHolding).toBeCloseTo(44 * 2.5, 10);
    expect(r.averageStock).toBeCloseTo(r.quantity / 2 + 44, 10);
  });

  it('uses the z-score of every service level', () => {
    for (const [level, z] of Object.entries(Z_SCORES)) {
      const r = eoqPlan({
        ...base,
        leadTime: 4,
        demandSd: 5,
        serviceLevel: level as Inputs['serviceLevel'],
      });
      expect(r.z).toBe(z);
      expect(r.safetyStockExact).toBeCloseTo(z * 5 * 2, 10);
    }
    expect(Z_SCORES['97.5']).toBe(1.96);
    expect(Z_SCORES['99']).toBe(2.3263);
  });

  it('does not round a whole reorder point up because of float error', () => {
    const r = eoqPlan({ ...base, annualDemand: 3650, leadTime: 10 });
    expect(r.leadTimeDemand).toBeCloseTo(100, 10);
    expect(r.reorderPoint).toBe(100);
    expect(r.safetyStock).toBe(0);
  });

  it('holds no safety stock with a zero lead time', () => {
    const r = eoqPlan({ ...base, demandSd: 50, leadTime: 0 });
    expect(r.safetyStock).toBe(0);
    expect(r.reorderPoint).toBe(0);
  });

  it('never orders less than one unit', () => {
    const r = eoqPlan({ ...base, annualDemand: 1, orderCost: 0.01, holdingCost: 100 });
    expect(r.eoq).toBeLessThan(1);
    expect(r.quantity).toBe(1);
    expect(r.table.every((row) => row.quantity >= 1)).toBe(true);
  });

  it('builds a comparison table whose cheapest row is the EOQ', () => {
    const r = eoqPlan(base);
    expect(r.table.map((row) => row.quantity)).toEqual([100, 150, 200, 250, 300, 400]);
    const totals = r.table.map((row) => row.total);
    expect(Math.min(...totals)).toBe(100);
    expect(r.table[0]?.total).toBe(125);
  });

  it('handles very large inputs without overflow', () => {
    const r = eoqPlan({ ...base, annualDemand: 1e12, orderCost: 1e12, holdingCost: 1e-6 });
    expect(Number.isFinite(r.eoq)).toBe(true);
    expect(r.eoq).toBeCloseTo(Math.sqrt(2e30), -3);
  });

  it('refuses inputs whose EOQ overflows instead of showing infinite results', () => {
    expect(
      message(() => eoqPlan({ ...base, annualDemand: 1e12, orderCost: 1e12, holdingCost: 1e-300 })),
    ).toBe(s.tooLarge);
    expect(message(() => eoqReadout({ ...base, holdingCost: Number.MIN_VALUE }))).toBe(s.tooLarge);
  });

  it('rejects impossible inputs with a message for each', () => {
    expect(message(() => eoqPlan({ ...base, annualDemand: 0 }))).toBe(s.enterDemand);
    expect(message(() => eoqPlan({ ...base, annualDemand: Number.NaN }))).toBe(s.enterDemand);
    expect(message(() => eoqPlan({ ...base, orderCost: 0 }))).toBe(s.enterOrderCost);
    expect(message(() => eoqPlan({ ...base, holdingCost: -1 }))).toBe(s.enterHoldingCost);
    expect(message(() => eoqPlan({ ...base, daysPerYear: 0 }))).toBe(s.enterDays);
    expect(message(() => eoqPlan({ ...base, daysPerYear: 400 }))).toBe(s.enterDays);
    expect(message(() => eoqPlan({ ...base, leadTime: -1 }))).toBe(s.enterLeadTime);
    expect(message(() => eoqPlan({ ...base, leadTime: 5000 }))).toBe(s.enterLeadTime);
    expect(message(() => eoqPlan({ ...base, demandSd: -2 }))).toBe(s.enterSd);
    expect(message(() => eoqPlan({ ...base, annualDemand: Infinity }))).toBe(s.tooLarge);
    expect(message(() => eoqPlan({ ...base, orderCost: 1e13 }))).toBe(s.tooLarge);
  });
});

describe('eoqReadout', () => {
  it('leads with the order quantity and states the plan', () => {
    const readout = eoqReadout(base);
    const [first] = readout.sections;
    expect(first?.kind === 'stats' && first.stats[0]?.value).toBe('200');
    expect(first?.kind === 'stats' && first.stats[0]?.hint).toBeUndefined();
    expect(readout.summary?.text).toBe(s.summary('200', '0'));
  });

  it('shows the exact EOQ when it is fractional, and never prints -0.00', () => {
    const readout = eoqReadout({ ...base, annualDemand: 12_000, orderCost: 50, holdingCost: 2.5 });
    const [first] = readout.sections;
    expect(first?.kind === 'stats' && first.stats[0]?.hint).toBe(s.eoqHint('692.82'));
    const table = readout.sections.find((section) => section.kind === 'table');
    const cells = table?.kind === 'table' ? table.rows.flat() : [];
    expect(cells.some((cell) => cell.startsWith('-'))).toBe(false);
  });

  it('notes when no safety stock is held', () => {
    const notes = eoqReadout({ ...base, leadTime: 5 }).sections.filter((x) => x.kind === 'note');
    expect(notes).toHaveLength(1);
    const none = eoqReadout({ ...base, leadTime: 5, demandSd: 3 }).sections;
    expect(none.some((x) => x.kind === 'note')).toBe(false);
  });
});
