import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { bars, netWorth, netWorthReadout } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

const defaults = Object.fromEntries(
  Object.entries(fields).map(([key, f]) => [key, f.default]),
) as Inputs;

const zero: Inputs = {
  cash: 0,
  investments: 0,
  retirement: 0,
  property: 0,
  vehicles: 0,
  otherAssets: 0,
  mortgage: 0,
  vehicleLoans: 0,
  studentLoans: 0,
  creditCards: 0,
  otherDebts: 0,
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

describe('netWorth', () => {
  it('totals the default household by hand', () => {
    const r = netWorth(defaults);
    // 12,000 + 35,000 + 80,000 + 320,000 + 15,000 + 0
    expect(r.totalAssets).toBe(462_000);
    // 210,000 + 8,000 + 14,000 + 2,500 + 0
    expect(r.totalLiabilities).toBe(234_500);
    expect(r.netWorth).toBe(227_500);
    expect(r.debtToAsset).toBeCloseTo(234_500 / 462_000, 12);
    expect(r.liquid).toBe(47_000);
    expect(r.propertyEquity).toBe(110_000);
    expect(r.nonMortgageDebt).toBe(24_500);
  });

  it('gives shares within each group that sum to one', () => {
    const r = netWorth(defaults);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    expect(sum(r.assets.map((i) => i.share))).toBeCloseTo(1, 12);
    expect(sum(r.liabilities.map((i) => i.share))).toBeCloseTo(1, 12);
    expect(r.assets.find((i) => i.key === 'property')?.share).toBeCloseTo(320 / 462, 12);
  });

  it('adds cents exactly', () => {
    const r = netWorth({ ...zero, cash: 0.1, investments: 0.2, creditCards: 0.3 });
    expect(r.totalAssets).toBe(0.3);
    expect(r.netWorth).toBe(0);
  });

  it('goes negative when debts exceed assets', () => {
    const r = netWorth({ ...zero, cash: 1_000, studentLoans: 25_000.5 });
    expect(r.netWorth).toBe(-24_000.5);
    expect(r.debtToAsset).toBeCloseTo(25.0005, 10);
  });

  it('has no debt-to-asset ratio without assets', () => {
    const r = netWorth({ ...zero, creditCards: 500 });
    expect(r.debtToAsset).toBeNull();
    expect(r.assets.every((i) => i.share === 0)).toBe(true);
  });

  it('handles all zeros', () => {
    const r = netWorth(zero);
    expect(r.netWorth).toBe(0);
    expect(r.debtToAsset).toBeNull();
  });

  it('stays exact to the cent at the largest amount allowed', () => {
    const r = netWorth({ ...zero, cash: 1e13, property: 1e13, mortgage: 0.01 });
    expect(r.totalAssets).toBe(2e13);
    expect(r.netWorth).toBe(19_999_999_999_999.99);
  });

  it('rejects negative, missing and huge amounts, naming the field', () => {
    expect(message(() => netWorth({ ...zero, vehicles: -1 }))).toBe(s.enterAmount(s.vehicles));
    expect(message(() => netWorth({ ...zero, mortgage: Number.NaN }))).toBe(
      s.enterAmount(s.mortgage),
    );
    expect(message(() => netWorth({ ...zero, otherDebts: 1e14 }))).toBe(s.tooLarge(s.otherDebts));
    expect(message(() => netWorth({ ...zero, cash: Infinity }))).toBe(s.tooLarge(s.cash));
  });
});

describe('netWorthReadout', () => {
  it('leads with net worth and a positive summary', () => {
    const readout = netWorthReadout(defaults);
    const [first] = readout.sections;
    expect(first?.kind === 'stats' && first.stats[0]?.value).toBe('227,500.00');
    expect(first?.kind === 'stats' && first.stats[3]?.value).toBe('50.8%');
    expect(readout.summary).toEqual({ tone: 'ok', text: s.positive('227,500.00') });
  });

  it('warns when net worth is negative, with the shortfall as a positive amount', () => {
    const readout = netWorthReadout({ ...zero, cash: 100, creditCards: 350 });
    expect(readout.summary).toEqual({ tone: 'warn', text: s.negative('250.00') });
  });

  it('says what to do when nothing is entered, and never prints -0.00', () => {
    const readout = netWorthReadout(zero);
    expect(readout.summary?.text).toBe(s.empty);
    const [first] = readout.sections;
    expect(first?.kind === 'stats' && first.stats[3]?.value).toBe(s.noAssets);
    expect(JSON.stringify(readout)).not.toContain('-0.00');
    const balanced = netWorthReadout({ ...zero, cash: 5, otherDebts: 5 });
    expect(balanced.summary?.text).toBe(s.zero);
  });

  it('lists only entered items in the breakdown tables', () => {
    const readout = netWorthReadout({ ...zero, cash: 10, investments: 30 });
    const tables = readout.sections.filter((x) => x.kind === 'table');
    expect(tables).toHaveLength(1);
    const assets = tables[0];
    expect(assets?.kind === 'table' && assets.rows).toEqual([
      [s.cash, '10.00', '25%'],
      [s.investments, '30.00', '75%'],
    ]);
  });
});

describe('bars', () => {
  it('draws both groups to the scale of the larger total', () => {
    const { assets, liabilities } = bars(netWorth({ ...zero, cash: 200, creditCards: 50 }));
    expect(assets).toEqual([
      { key: 'cash', label: s.barLabel(s.cash, '200.00', '100%'), width: 1 },
    ]);
    expect(liabilities[0]?.width).toBe(0.25);
  });

  it('draws nothing when nothing is entered', () => {
    expect(bars(netWorth(zero))).toEqual({ assets: [], liabilities: [] });
  });
});
