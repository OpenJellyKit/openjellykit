import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { MAX_PERIODS, type Inputs } from './options';
import { s, type PeriodUnit } from './strings';

const MAX_AMOUNT = 1e15;
const PERIODS_PER_YEAR: Record<PeriodUnit, number> = { years: 1, quarters: 4, months: 12 };
// A typed amount: optional sign, digits with or without commas between thousands, optional decimals.
const AMOUNT = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$|^[-+]?\.\d+$/;
// Currency signs and the spaces people put between thousands; neither changes the value.
const IGNORED = /[\s   $€£¥₹]/g;

/** Amounts typed one per line (or separated by semicolons), in order. Blank lines are skipped. */
export function parseCashFlows(text: string): number[] {
  const flows: number[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  for (const [index, line] of lines.entries()) {
    for (const piece of line.split(/[;\t]/)) {
      const raw = piece.trim();
      if (raw === '') continue;
      const cleaned = raw.replace(IGNORED, '').replace(/^[−–]/, '-');
      if (!AMOUNT.test(cleaned)) throw new ToolError(s.badFlow(raw, index + 1));
      const value = Number(cleaned.replace(/,/g, ''));
      if (!Number.isFinite(value) || Math.abs(value) > MAX_AMOUNT) throw new ToolError(s.tooLarge);
      flows.push(value);
      if (flows.length > MAX_PERIODS) throw new ToolError(s.tooManyFlows(MAX_PERIODS));
    }
  }
  if (flows.length === 0) throw new ToolError(s.noFlows);
  return flows;
}

/** The yearly rate (in percent) expressed per period, as a fraction. */
export function periodRate(yearlyPercent: number, unit: PeriodUnit): number {
  return (1 + yearlyPercent / 100) ** (1 / PERIODS_PER_YEAR[unit]) - 1;
}

export type PaybackPoint = {
  /** Periods until the running total first reaches zero, interpolated within the period; null if never. */
  periods: number | null;
  /** The first period after the payback point whose running total is below zero again, if any. */
  fallsBackAt: number | null;
};

/**
 * Cash flows arrive evenly through each period, so the payback point inside a period is where the
 * running total crosses zero on a straight line.
 */
export function paybackPoint(investment: number, flows: readonly number[]): PaybackPoint {
  const tolerance = 1e-9 * Math.max(1, investment);
  if (investment <= tolerance)
    return { periods: 0, fallsBackAt: firstDrop(0, flows, 0, tolerance) };
  let running = -investment;
  for (const [index, flow] of flows.entries()) {
    const next = running + flow;
    if (next >= -tolerance) {
      const periods = index + Math.min(1, -running / flow);
      return { periods, fallsBackAt: firstDrop(next, flows, index + 1, tolerance) };
    }
    running = next;
  }
  return { periods: null, fallsBackAt: null };
}

function firstDrop(
  start: number,
  flows: readonly number[],
  from: number,
  tolerance: number,
): number | null {
  let running = start;
  for (let index = from; index < flows.length; index += 1) {
    running += flows[index] ?? 0;
    if (running < -tolerance) return index + 1;
  }
  return null;
}

export type PaybackRow = {
  period: number;
  flow: number;
  cumulative: number;
  present: number;
  cumulativePresent: number;
};

export type PaybackResult = {
  flows: number[];
  rate: number;
  simple: PaybackPoint;
  discounted: PaybackPoint;
  netCash: number;
  npv: number;
  rows: PaybackRow[];
};

function cashFlowsOf(inputs: Inputs): number[] {
  if (inputs.pattern === 'varied') return parseCashFlows(inputs.flows);
  if (!Number.isFinite(inputs.perPeriod)) throw new ToolError(s.enterPerPeriod);
  if (Math.abs(inputs.perPeriod) > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  const count = inputs.periods;
  if (!Number.isInteger(count) || count < 1 || count > MAX_PERIODS) {
    throw new ToolError(s.enterPeriods(MAX_PERIODS));
  }
  return Array.from({ length: count }, () => inputs.perPeriod);
}

export function payback(inputs: Inputs): PaybackResult {
  if (!(inputs.investment >= 0)) throw new ToolError(s.enterInvestment);
  if (inputs.investment > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(inputs.discountRate >= 0 && inputs.discountRate <= 100)) throw new ToolError(s.enterRate);
  const flows = cashFlowsOf(inputs);
  const rate = periodRate(inputs.discountRate, inputs.period);
  const present = flows.map((flow, index) => flow / (1 + rate) ** (index + 1));

  const rows: PaybackRow[] = [];
  let cumulative = -inputs.investment;
  let cumulativePresent = -inputs.investment;
  for (const [index, flow] of flows.entries()) {
    cumulative += flow;
    cumulativePresent += present[index] ?? 0;
    rows.push({
      period: index + 1,
      flow,
      cumulative,
      present: present[index] ?? 0,
      cumulativePresent,
    });
  }
  return {
    flows,
    rate,
    simple: paybackPoint(inputs.investment, flows),
    discounted: paybackPoint(inputs.investment, present),
    netCash: cumulative,
    npv: cumulativePresent,
    rows,
  };
}

// Adding zero turns -0 into 0, so nothing prints as "-0.00".
const money = (value: number) => formatFixed(Math.round(value * 100) / 100 + 0, 2);

/** Whole years and months in a number of years, with 12 months carried into a year. */
export function yearsAndMonths(years: number): { years: number; months: number } {
  let whole = Math.floor(years);
  let months = Math.round((years - whole) * 12);
  if (months === 12) {
    whole += 1;
    months = 0;
  }
  return { years: whole, months };
}

function durationText(periods: number, unit: PeriodUnit): string {
  return s.duration(formatNumber(periods, 2), unit);
}

function durationHint(periods: number, unit: PeriodUnit): string | undefined {
  if (periods === 0) return undefined;
  const years = periods / PERIODS_PER_YEAR[unit];
  if (unit === 'years' || unit === 'months') {
    const split = yearsAndMonths(years);
    if (unit === 'months' && split.years === 0) return undefined;
    return s.yearsMonths(split.years, split.months);
  }
  return s.yearsHint(formatNumber(years, 2));
}

export function paybackReadout(inputs: Inputs): Readout {
  const result = payback(inputs);
  const unit = inputs.period;
  const { simple, discounted } = result;

  let summary: string;
  let tone: 'info' | 'warn' = 'info';
  if (inputs.investment === 0) summary = s.summaryFree;
  else if (simple.periods === null) {
    summary = s.summaryNever(result.flows.length, unit);
    tone = 'warn';
  } else if (discounted.periods === null) {
    summary = s.summarySimpleOnly(durationText(simple.periods, unit));
  } else {
    summary = s.summaryBoth(
      durationText(simple.periods, unit),
      durationText(discounted.periods, unit),
    );
  }

  const stat = (label: string, point: PaybackPoint) =>
    point.periods === null
      ? { label, value: s.never, hint: s.neverHint }
      : {
          label,
          value: durationText(point.periods, unit),
          hint: durationHint(point.periods, unit),
        };

  const notes: Readout['sections'] = [];
  if (simple.fallsBackAt !== null && inputs.investment > 0) {
    notes.push({ kind: 'note', tone: 'warn', text: s.fallsBack(simple.fallsBackAt) });
  }
  if (unit !== 'years' && inputs.discountRate > 0) {
    notes.push({
      kind: 'note',
      tone: 'neutral',
      text: s.perPeriodRate(formatNumber(result.rate * 100, 4)),
    });
  }

  return {
    summary: { tone, text: summary },
    sections: [
      {
        kind: 'stats',
        stats: [
          stat(s.paybackLabel, simple),
          stat(s.discountedLabel, discounted),
          { label: s.netCash, value: money(result.netCash) },
          { label: s.npv, value: money(result.npv) },
        ],
      },
      ...notes,
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [
          s.colPeriod,
          s.colFlow,
          s.colCumulative,
          s.colDiscounted,
          s.colCumulativeDiscounted,
        ],
        rows: [
          [
            s.start,
            money(-inputs.investment),
            money(-inputs.investment),
            money(-inputs.investment),
            money(-inputs.investment),
          ],
          ...result.rows.map((row) => [
            String(row.period),
            money(row.flow),
            money(row.cumulative),
            money(row.present),
            money(row.cumulativePresent),
          ]),
        ],
        numeric: [1, 2, 3, 4],
      },
    ],
  };
}
