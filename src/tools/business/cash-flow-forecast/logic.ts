import type { CurrencyCode, ExportFormat } from './options';
import { s } from './strings';

export type LineKind = 'inflow' | 'outflow';
export type LineFrequency = 'monthly' | 'quarterly' | 'once';
export type ScenarioPresetId = 'saas' | 'agency' | 'retail';

export interface CashFlowLine {
  id: string;
  name: string;
  kind: LineKind;
  amount: number;
  frequency: LineFrequency;
  /** 1-indexed month in which this item begins (or occurs if frequency is 'once'). */
  startMonth: number;
  /** Monthly compounding growth percentage (applied to monthly/quarterly recurrences). */
  growthRatePct: number;
}

export interface ForecastMonth {
  month: number; // 1..N
  label: string;
  shortLabel: string;
  inflow: number;
  outflow: number;
  net: number;
  endingBalance: number;
}

export interface ForecastSummary {
  months: ForecastMonth[];
  startingCash: number;
  endingCash: number;
  netChange: number;
  totalInflow: number;
  totalOutflow: number;
  averageMonthlyNet: number;
  lowestBalance: number;
  lowestBalanceMonth: number;
  /** First 1-indexed month where endingBalance <= 0, or null if positive throughout horizon. */
  zeroCrossingMonth: number | null;
  /** Estimated total months of runway when burning cash past horizon, or null if cash-flow positive. */
  estimatedRunwayMonths: number | null;
}

export interface ScenarioPreset {
  id: ScenarioPresetId;
  startingCash: number;
  horizon: '6' | '12' | '18' | '24';
  lines: CashFlowLine[];
}

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'CA$',
  AUD: 'A$',
  JPY: '¥',
  INR: '₹',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Calculate a single line item's contribution in a given 1-indexed month. */
export function lineAmountForMonth(line: CashFlowLine, month: number): number {
  const base = Number.isFinite(line.amount) ? Math.max(0, line.amount) : 0;
  const start = Math.max(1, Math.floor(Number.isFinite(line.startMonth) ? line.startMonth : 1));
  if (month < start || base === 0) return 0;

  if (line.frequency === 'once') {
    return month === start ? round2(base) : 0;
  }

  const elapsed = month - start;
  if (line.frequency === 'quarterly' && elapsed % 3 !== 0) {
    return 0;
  }

  const growth = Number.isFinite(line.growthRatePct)
    ? Math.max(-50, Math.min(200, line.growthRatePct))
    : 0;
  if (growth === 0 || elapsed === 0) {
    return round2(base);
  }
  const factor = Math.pow(1 + growth / 100, elapsed);
  return round2(base * factor);
}

/** Run a full month-by-month cash flow projection. */
export function computeForecast(
  startingCash: number,
  horizonMonths: number,
  lines: readonly CashFlowLine[],
): ForecastSummary {
  const safeStart = Number.isFinite(startingCash) ? startingCash : 0;
  const count = Math.max(1, Math.min(36, Math.floor(horizonMonths)));

  const months: ForecastMonth[] = [];
  let balance = safeStart;
  let totalInflow = 0;
  let totalOutflow = 0;
  let lowestBalance = safeStart;
  let lowestBalanceMonth = 1;
  let zeroCrossingMonth: number | null = null;

  for (let m = 1; m <= count; m++) {
    let inflow = 0;
    let outflow = 0;
    for (const line of lines) {
      const value = lineAmountForMonth(line, m);
      if (line.kind === 'inflow') inflow += value;
      else outflow += value;
    }
    inflow = round2(inflow);
    outflow = round2(outflow);
    const net = round2(inflow - outflow);
    balance = round2(balance + net);

    totalInflow = round2(totalInflow + inflow);
    totalOutflow = round2(totalOutflow + outflow);

    if (m === 1 || balance < lowestBalance) {
      lowestBalance = balance;
      lowestBalanceMonth = m;
    }
    if (zeroCrossingMonth === null && balance <= 0) {
      zeroCrossingMonth = m;
    }

    months.push({
      month: m,
      label: s.monthPrefix(m),
      shortLabel: s.monthShort(m),
      inflow,
      outflow,
      net,
      endingBalance: balance,
    });
  }

  const netChange = round2(balance - safeStart);
  const averageMonthlyNet = round2(netChange / count);

  let estimatedRunwayMonths: number | null = null;
  if (zeroCrossingMonth !== null) {
    estimatedRunwayMonths = zeroCrossingMonth;
  } else if (averageMonthlyNet < 0 && balance > 0) {
    // Estimate additional months beyond horizon based on average monthly net burn
    const extraMonths = balance / Math.abs(averageMonthlyNet);
    estimatedRunwayMonths = round2(count + extraMonths);
  }

  return {
    months,
    startingCash: round2(safeStart),
    endingCash: balance,
    netChange,
    totalInflow,
    totalOutflow,
    averageMonthlyNet,
    lowestBalance,
    lowestBalanceMonth,
    zeroCrossingMonth,
    estimatedRunwayMonths,
  };
}

/** Format money compactly or precisely with sign and selected currency symbol. */
export function formatMoney(
  amount: number,
  currency: CurrencyCode,
  options?: { signed?: boolean; compact?: boolean },
): string {
  const sym = CURRENCY_SYMBOLS[currency];
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '−' : options?.signed && amount > 0 ? '+' : '';

  if (options?.compact && abs >= 1_000_000) {
    return `${sign}${sym}${(abs / 1_000_000).toFixed(1)}M`;
  }
  if (options?.compact && abs >= 10_000) {
    return `${sign}${sym}${(abs / 1_000).toFixed(1)}k`;
  }
  const rounded = Math.round(abs).toLocaleString('en-US');
  return `${sign}${sym}${rounded}`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Export the monthly projection as RFC 4180 CSV or formatted JSON. */
export function exportForecast(
  summary: ForecastSummary,
  currency: CurrencyCode,
  format: ExportFormat,
): string {
  if (format === 'json') {
    return JSON.stringify(
      {
        currency,
        startingCash: summary.startingCash,
        endingCash: summary.endingCash,
        netChange: summary.netChange,
        averageMonthlyNet: summary.averageMonthlyNet,
        lowestBalance: summary.lowestBalance,
        lowestBalanceMonth: summary.lowestBalanceMonth,
        zeroCrossingMonth: summary.zeroCrossingMonth,
        estimatedRunwayMonths: summary.estimatedRunwayMonths,
        months: summary.months,
      },
      null,
      2,
    );
  }

  const header = ['month', 'label', 'inflow', 'outflow', 'net', 'ending_balance'].join(',');
  const rows = summary.months.map((m) =>
    [m.month, csvCell(m.label), m.inflow, m.outflow, m.net, m.endingBalance].join(','),
  );
  return [header, ...rows].join('\r\n');
}

/** Realistic starting presets covering SaaS, client services, and seasonal retail. */
export function getScenarioPreset(id: ScenarioPresetId): ScenarioPreset {
  if (id === 'agency') {
    return {
      id: 'agency',
      startingCash: 65000,
      horizon: '12',
      lines: [
        {
          id: 'ag-1',
          name: s.lineAgencyRetainer,
          kind: 'inflow',
          amount: 24000,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 2,
        },
        {
          id: 'ag-2',
          name: s.lineAgencyProjects,
          kind: 'inflow',
          amount: 14000,
          frequency: 'quarterly',
          startMonth: 2,
          growthRatePct: 0,
        },
        {
          id: 'ag-3',
          name: s.lineAgencyTeam,
          kind: 'outflow',
          amount: 19500,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 0,
        },
        {
          id: 'ag-4',
          name: s.lineAgencyStudio,
          kind: 'outflow',
          amount: 4200,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 0,
        },
        {
          id: 'ag-5',
          name: s.lineAgencyTaxes,
          kind: 'outflow',
          amount: 7500,
          frequency: 'quarterly',
          startMonth: 3,
          growthRatePct: 0,
        },
      ],
    };
  }

  if (id === 'retail') {
    return {
      id: 'retail',
      startingCash: 48000,
      horizon: '12',
      lines: [
        {
          id: 'rt-1',
          name: s.lineRetailSales,
          kind: 'inflow',
          amount: 28000,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 1.5,
        },
        {
          id: 'rt-2',
          name: s.lineRetailHoliday,
          kind: 'inflow',
          amount: 32000,
          frequency: 'once',
          startMonth: 11,
          growthRatePct: 0,
        },
        {
          id: 'rt-3',
          name: s.lineRetailInventory,
          kind: 'outflow',
          amount: 18500,
          frequency: 'quarterly',
          startMonth: 1,
          growthRatePct: 0,
        },
        {
          id: 'rt-4',
          name: s.lineRetailRent,
          kind: 'outflow',
          amount: 7800,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 0,
        },
        {
          id: 'rt-5',
          name: s.lineRetailStaff,
          kind: 'outflow',
          amount: 14500,
          frequency: 'monthly',
          startMonth: 1,
          growthRatePct: 0,
        },
      ],
    };
  }

  return {
    id: 'saas',
    startingCash: 150000,
    horizon: '12',
    lines: [
      {
        id: 'saas-1',
        name: s.lineSaasMrr,
        kind: 'inflow',
        amount: 18000,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 7,
      },
      {
        id: 'saas-2',
        name: s.lineSaasSetup,
        kind: 'inflow',
        amount: 9000,
        frequency: 'quarterly',
        startMonth: 2,
        growthRatePct: 0,
      },
      {
        id: 'saas-3',
        name: s.lineSaasPayroll,
        kind: 'outflow',
        amount: 28000,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
      {
        id: 'saas-4',
        name: s.lineSaasInfra,
        kind: 'outflow',
        amount: 3800,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 3,
      },
      {
        id: 'saas-5',
        name: s.lineSaasMarketing,
        kind: 'outflow',
        amount: 5500,
        frequency: 'monthly',
        startMonth: 1,
        growthRatePct: 0,
      },
      {
        id: 'saas-6',
        name: s.lineSaasAnnual,
        kind: 'outflow',
        amount: 12000,
        frequency: 'once',
        startMonth: 5,
        growthRatePct: 0,
      },
    ],
  };
}
