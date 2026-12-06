import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_FLOWS = 600;
const MAX_AMOUNT = 1e13;
/** IRR is searched between these rates per period. */
const MIN_IRR = -0.99;
const MAX_IRR = 100;

const NUMBER = /^\d+(\.\d+)?$|^\.\d+$/;
const GROUPED = /^\d{1,3}(,\d{3})+(\.\d+)?$/;

/** One amount as people write it: `-1,200.50`, `(1200)`, `−300`, `$450`. */
function parseAmount(token: string, position: number): number {
  let text = token.replace(/^[$€£¥]/, '');
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).replace(/^[$€£¥]/, '');
  }
  if (/^[-−]/.test(text)) {
    negative = !negative;
    text = text.slice(1).replace(/^[$€£¥]/, '');
  } else if (text.startsWith('+')) {
    text = text.slice(1);
  }
  if (GROUPED.test(text)) text = text.replace(/,/g, '');
  if (!NUMBER.test(text)) {
    throw new ToolError(s.notAnAmount(token, position), { detail: s.amountHint });
  }
  const value = Number(text);
  if (value > MAX_AMOUNT) throw new ToolError(s.amountTooLarge);
  return negative && value !== 0 ? -value : value;
}

/** The amounts in a list separated by line breaks, spaces, tabs or semicolons. */
export function parseFlows(text: string): number[] {
  const tokens = text.split(/[\s;]+/u).filter((token) => token !== '');
  if (tokens.length === 0) throw new ToolError(s.enterFlows);
  if (tokens.length > MAX_FLOWS) throw new ToolError(s.tooManyFlows(MAX_FLOWS));
  return tokens.map((token, index) => parseAmount(token, index + 1));
}

/** Net present value of flows at periods 0, 1, 2… at `rate` per period (0.1 = 10%). */
export function npv(rate: number, flows: readonly number[]): number {
  let total = 0;
  let factor = 1;
  for (const flow of flows) {
    total += flow / factor;
    factor *= 1 + rate;
  }
  return total;
}

function signChanges(flows: readonly number[]): number {
  let changes = 0;
  let last = 0;
  for (const flow of flows) {
    if (flow === 0) continue;
    if (last !== 0 && Math.sign(flow) !== Math.sign(last)) changes += 1;
    last = flow;
  }
  return changes;
}

/**
 * Every rate between −99% and 10,000% a period at which the NPV is zero, lowest first.
 *
 * The NPV is scanned on a grid even in log(1 + rate), and each bracket where it changes sign is
 * narrowed by bisection, which cannot diverge the way Newton's method can when the curve is flat
 * or has several roots. Bisection to 1e-13 is more than enough for display.
 */
export function irrs(flows: readonly number[]): number[] {
  if (signChanges(flows) === 0) return [];
  // Keep (1 + rate)^n finite for long series: below this the discount factors overflow.
  const lowest = Math.max(Math.log1p(MIN_IRR), -700 / Math.max(1, flows.length - 1));
  // At high rates the factors overflow to ∞ and the later flows to 0, their true limit.
  const highest = Math.log1p(MAX_IRR);
  const steps = 4000;
  const value = (x: number) => npv(Math.expm1(x), flows);
  const roots: number[] = [];
  let previousX = lowest;
  let previous = value(lowest);
  if (previous === 0) roots.push(Math.expm1(lowest));
  for (let step = 1; step <= steps; step += 1) {
    const x = lowest + ((highest - lowest) * step) / steps;
    const current = value(x);
    if (current === 0) {
      roots.push(Math.expm1(x));
    } else if (
      previous !== 0 &&
      // Where a discounted flow overflows the NPV is ±∞ or NaN, which brackets nothing.
      Number.isFinite(previous) &&
      Number.isFinite(current) &&
      Math.sign(current) !== Math.sign(previous)
    ) {
      let low = previousX;
      let high = x;
      let lowValue = previous;
      for (let index = 0; index < 200 && high - low > 1e-15; index += 1) {
        const middle = (low + high) / 2;
        const middleValue = value(middle);
        if (middleValue === 0) {
          low = middle;
          high = middle;
          break;
        }
        if (Math.sign(middleValue) === Math.sign(lowValue)) {
          low = middle;
          lowValue = middleValue;
        } else {
          high = middle;
        }
      }
      roots.push(Math.expm1((low + high) / 2));
    }
    previousX = x;
    previous = current;
  }
  return roots;
}

/**
 * The time, in periods, at which the running total of `flows` first stops being negative,
 * assuming money arrives evenly within a period. Null if it never does.
 */
export function payback(flows: readonly number[]): number | null {
  let running = 0;
  let wasNegative = false;
  for (let index = 0; index < flows.length; index += 1) {
    const flow = flows[index] ?? 0;
    const before = running;
    running += flow;
    if (before < 0 && running >= 0) return index - 1 + -before / flow;
    if (running < 0) wasNegative = true;
  }
  if (running < 0) return null;
  return wasNegative ? null : 0;
}

export type NpvInput = {
  initial: number;
  /** Percent per period. */
  rate: number;
  flows: readonly number[];
};

export type NpvResult = {
  /** Period 0 first: the initial investment as a negative amount. */
  series: number[];
  presentValues: number[];
  npv: number;
  irrs: number[];
  /** True when the flows change sign: an IRR can exist. */
  changesSign: boolean;
  discountedPayback: number | null;
  simplePayback: number | null;
  pvIn: number;
  pvOut: number;
  /** Present value of the later flows over the initial investment. Null without one. */
  profitabilityIndex: number | null;
};

export function analyse(input: NpvInput): NpvResult {
  if (!Number.isFinite(input.rate) || input.rate < -99 || input.rate > 1000) {
    throw new ToolError(s.enterRate);
  }
  if (!Number.isFinite(input.initial) || input.initial < 0) throw new ToolError(s.enterInitial);
  if (input.initial > MAX_AMOUNT) throw new ToolError(s.amountTooLarge);
  if (input.flows.length === 0) throw new ToolError(s.enterFlows);
  const rate = input.rate / 100;
  const series = [input.initial === 0 ? 0 : -input.initial, ...input.flows];
  const presentValues: number[] = [];
  let factor = 1;
  for (const flow of series) {
    presentValues.push(flow / factor);
    factor *= 1 + rate;
  }
  const total = presentValues.reduce((sum, value) => sum + value, 0);
  if (!Number.isFinite(total)) throw new ToolError(s.amountTooLarge);
  const pvIn = presentValues.filter((value) => value > 0).reduce((sum, value) => sum + value, 0);
  const pvOut = -presentValues.filter((value) => value < 0).reduce((sum, value) => sum + value, 0);
  const later = presentValues.slice(1).reduce((sum, value) => sum + value, 0);
  return {
    series,
    presentValues,
    npv: total,
    irrs: irrs(series),
    changesSign: signChanges(series) > 0,
    discountedPayback: payback(presentValues),
    simplePayback: payback(series),
    pvIn,
    pvOut,
    profitabilityIndex: input.initial > 0 ? later / input.initial : null,
  };
}

const money = (value: number) => formatFixed(Math.abs(value) < 0.005 ? 0 : value, 2);
const percent = (fraction: number) => `${formatNumber(fraction * 100, 2)}%`;

export function npvReadout(values: Inputs): Readout {
  const flows = parseFlows(values.flows);
  const result = analyse({ initial: values.initial, rate: values.rate, flows });
  const span = (periods: number | null) =>
    periods === null ? s.never : s.span(periods, formatNumber(periods, 2), values.period);
  const rateText = `${formatNumber(values.rate, 4)}%`;
  const rounded = Math.round(result.npv * 100);

  const [firstIrr] = result.irrs;
  const irrStat =
    result.irrs.length === 1 && firstIrr !== undefined
      ? { label: s.irr, value: percent(firstIrr) }
      : result.irrs.length > 1
        ? {
            label: s.irr,
            value: result.irrs.map(percent).join(' · '),
            hint: s.severalIrr(result.irrs.length),
          }
        : result.changesSign
          ? { label: s.irr, value: s.irrNotFound, hint: s.irrNotFoundHint }
          : { label: s.irr, value: s.noIrr, hint: s.noIrrHint };

  const notes: ReadoutSection[] =
    result.irrs.length > 1 ? [{ kind: 'note', tone: 'warn', text: s.severalIrrNote }] : [];

  let cumulative = 0;
  const rows = result.series.map((flow, index) => {
    const present = result.presentValues[index] ?? 0;
    cumulative += present;
    return [
      String(index),
      money(flow),
      formatFixed(1 / (1 + values.rate / 100) ** index, 6),
      money(present),
      money(cumulative),
    ];
  });

  return {
    summary: {
      tone: rounded > 0 ? 'ok' : rounded < 0 ? 'warn' : 'neutral',
      text:
        rounded > 0 ? s.positive(rateText) : rounded < 0 ? s.negative(rateText) : s.zero(rateText),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.npv, value: money(result.npv) },
          irrStat,
          {
            label: s.discountedPayback,
            value: span(result.discountedPayback),
            hint: result.discountedPayback === null ? s.neverHint : undefined,
          },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.detail,
        rows: [
          { label: s.pvInflows, value: money(result.pvIn), mono: true },
          { label: s.pvOutflows, value: money(result.pvOut), mono: true },
          ...(result.profitabilityIndex === null
            ? []
            : [
                {
                  label: s.profitabilityIndex,
                  value: formatFixed(result.profitabilityIndex, 3),
                  mono: true,
                },
              ]),
          { label: s.simplePayback, value: span(result.simplePayback), mono: true },
          {
            label: s.undiscountedTotal,
            value: money(result.series.reduce((sum, flow) => sum + flow, 0)),
            mono: true,
          },
        ],
      },
      {
        kind: 'table',
        title: s.timeline,
        columns: [s.periodColumn, s.cashFlow, s.discountFactor, s.presentValue, s.cumulative],
        rows,
        numeric: [0, 1, 2, 3, 4],
      },
      { kind: 'note', tone: 'neutral', text: s.timingNote },
    ],
  };
}
