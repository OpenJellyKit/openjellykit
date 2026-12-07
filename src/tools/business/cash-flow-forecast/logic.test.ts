import { describe, expect, it } from 'vitest';
import {
  computeForecast,
  exportForecast,
  formatMoney,
  getScenarioPreset,
  lineAmountForMonth,
  type CashFlowLine,
} from './logic';

describe('business/cash-flow-forecast logic', () => {
  it('calculates monthly compounding, quarterly cadence, and one-time items accurately', () => {
    const monthly: CashFlowLine = {
      id: 'm1',
      name: 'MRR',
      kind: 'inflow',
      amount: 1000,
      frequency: 'monthly',
      startMonth: 2,
      growthRatePct: 10,
    };
    expect(lineAmountForMonth(monthly, 1)).toBe(0);
    expect(lineAmountForMonth(monthly, 2)).toBe(1000);
    expect(lineAmountForMonth(monthly, 3)).toBe(1100);
    expect(lineAmountForMonth(monthly, 4)).toBe(1210);

    const quarterly: CashFlowLine = {
      id: 'q1',
      name: 'Tax',
      kind: 'outflow',
      amount: 3000,
      frequency: 'quarterly',
      startMonth: 3,
      growthRatePct: 0,
    };
    expect(lineAmountForMonth(quarterly, 2)).toBe(0);
    expect(lineAmountForMonth(quarterly, 3)).toBe(3000);
    expect(lineAmountForMonth(quarterly, 4)).toBe(0);
    expect(lineAmountForMonth(quarterly, 6)).toBe(3000);

    const once: CashFlowLine = {
      id: 'o1',
      name: 'Grant',
      kind: 'inflow',
      amount: 15000,
      frequency: 'once',
      startMonth: 4,
      growthRatePct: 50,
    };
    expect(lineAmountForMonth(once, 3)).toBe(0);
    expect(lineAmountForMonth(once, 4)).toBe(15000);
    expect(lineAmountForMonth(once, 5)).toBe(0);
  });

  it('detects zero-crossing cash runway month accurately when cash depletes', () => {
    const summary = computeForecast(25000, 6, [
      {
        id: 'in',
        name: 'Sales',
        kind: 'inflow',
        amount: 5000,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
      {
        id: 'out',
        name: 'Burn',
        kind: 'outflow',
        amount: 15000,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
    ]);
    // Ending balances: M1 15k, M2 5k, M3 -5k
    expect(summary.zeroCrossingMonth).toBe(3);
    expect(summary.estimatedRunwayMonths).toBe(3);
    expect(summary.endingCash).toBe(-35000);
    expect(summary.lowestBalance).toBe(-35000);
    expect(summary.lowestBalanceMonth).toBe(6);
  });

  it('extrapolates runway past the horizon when burning cash slowly', () => {
    const summary = computeForecast(100000, 6, [
      {
        id: 'out',
        name: 'Burn',
        kind: 'outflow',
        amount: 10000,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
    ]);
    expect(summary.zeroCrossingMonth).toBeNull();
    expect(summary.endingCash).toBe(40000);
    expect(summary.estimatedRunwayMonths).toBe(10);
  });

  it('reports null runway (cash-flow positive) when net change is positive', () => {
    const preset = getScenarioPreset('agency');
    const summary = computeForecast(preset.startingCash, 12, preset.lines);
    expect(summary.zeroCrossingMonth).toBeNull();
    expect(summary.estimatedRunwayMonths).toBeNull();
    expect(summary.endingCash).toBeGreaterThan(preset.startingCash);
  });

  it('exports valid RFC 4180 CSV and structured JSON and formats money cleanly', () => {
    const preset = getScenarioPreset('saas');
    const summary = computeForecast(preset.startingCash, 6, preset.lines);

    const csv = exportForecast(summary, 'USD', 'csv');
    const lines = csv.split('\r\n');
    expect(lines.length).toBe(7);
    expect(lines[0]).toBe('month,label,inflow,outflow,net,ending_balance');

    const json = JSON.parse(exportForecast(summary, 'EUR', 'json')) as {
      currency: string;
      months: unknown[];
    };
    expect(json.currency).toBe('EUR');
    expect(json.months.length).toBe(6);

    expect(formatMoney(125000, 'USD', { compact: true })).toBe('$125.0k');
    expect(formatMoney(-4200, 'EUR', { signed: true })).toBe('−€4,200');
  });
});
