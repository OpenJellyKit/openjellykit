import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Method = 'straight' | 'declining' | 'syd';

export type DepreciationInput = {
  cost: number;
  salvage: number;
  /** Useful life in whole years. */
  life: number;
  method: Method;
  /** Declining-balance multiple of the straight-line rate: 2 is double declining. */
  factor: number;
  /** Declining balance only: take the straight-line amount once it is larger. */
  switchToStraight: boolean;
  /** Months the asset is in use in the first financial year, 1 to 12. */
  firstYearMonths: number;
};

export type DepreciationYear = {
  year: number;
  depreciation: number;
  accumulated: number;
  bookValue: number;
};

export type DepreciationResult = {
  years: DepreciationYear[];
  total: number;
  finalBookValue: number;
  /** What declining balance without the switch leaves above salvage. Zero otherwise. */
  shortfall: number;
};

const MAX_COST = 1e12;

const cents = (value: number) => Math.round(value * 100) / 100;

function validate(input: DepreciationInput): void {
  if (!Number.isFinite(input.cost) || input.cost <= 0) throw new ToolError(s.enterCost);
  if (input.cost > MAX_COST) throw new ToolError(s.costTooLarge);
  if (!Number.isFinite(input.salvage) || input.salvage < 0) throw new ToolError(s.enterSalvage);
  if (input.salvage > input.cost) throw new ToolError(s.salvageAboveCost);
  if (!Number.isInteger(input.life) || input.life < 1 || input.life > 100) {
    throw new ToolError(s.enterLife);
  }
  if (
    !Number.isInteger(input.firstYearMonths) ||
    input.firstYearMonths < 1 ||
    input.firstYearMonths > 12
  ) {
    throw new ToolError(s.enterMonths);
  }
}

/** Depreciation for each full year of the asset's life, before rounding. */
export function lifeYearAmounts(input: DepreciationInput): number[] {
  const { cost, salvage, life } = input;
  const base = cost - salvage;
  if (input.method === 'straight') return Array.from({ length: life }, () => base / life);
  if (input.method === 'syd') {
    const digits = (life * (life + 1)) / 2;
    return Array.from({ length: life }, (_, index) => (base * (life - index)) / digits);
  }
  const rate = input.factor / life;
  const amounts: number[] = [];
  let book = cost;
  for (let year = 1; year <= life; year += 1) {
    const room = Math.max(0, book - salvage);
    let amount = book * rate;
    if (input.switchToStraight) amount = Math.max(amount, room / (life - year + 1));
    amount = Math.min(amount, room);
    amounts.push(amount);
    book -= amount;
  }
  return amounts;
}

export function depreciationSchedule(input: DepreciationInput): DepreciationResult {
  validate(input);
  const life = lifeYearAmounts(input);
  const share = input.firstYearMonths / 12;
  // A partial first year spreads every year of life over two financial years.
  const fiscal =
    share === 1
      ? life
      : [...life, 0].map((amount, index) => share * amount + (1 - share) * (life[index - 1] ?? 0));
  // Rounding the running total, not each year, keeps the years summing to the total exactly.
  const years: DepreciationYear[] = [];
  let running = 0;
  let previous = 0;
  fiscal.forEach((amount, index) => {
    running += amount;
    const accumulated = cents(running);
    years.push({
      year: index + 1,
      depreciation: cents(accumulated - previous),
      accumulated,
      bookValue: cents(input.cost - accumulated),
    });
    previous = accumulated;
  });
  const total = previous;
  const finalBookValue = cents(input.cost - total);
  return {
    years,
    total,
    finalBookValue,
    shortfall: cents(Math.max(0, finalBookValue - input.salvage)),
  };
}

const money = (value: number) => formatFixed(value, 2);

export function depreciationReadout(values: Inputs): Readout {
  const input: DepreciationInput = {
    cost: values.cost,
    salvage: values.salvage,
    life: values.life,
    method: values.method,
    factor: Number(values.factor),
    switchToStraight: values.switchToStraight,
    firstYearMonths: values.firstYearMonths,
  };
  const result = depreciationSchedule(input);
  const base = input.cost - input.salvage;
  const rate =
    input.method === 'straight'
      ? 100 / input.life
      : input.method === 'declining'
        ? (input.factor * 100) / input.life
        : null;
  const notes: ReadoutSection[] = [];
  if (input.method === 'declining' && result.shortfall > 0) {
    notes.push({ kind: 'note', tone: 'warn', text: s.aboveSalvage(money(result.shortfall)) });
  }
  if (input.firstYearMonths < 12) {
    notes.push({ kind: 'note', tone: 'info', text: s.partialNote(input.firstYearMonths) });
  }
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.firstYear, value: money(result.years[0]?.depreciation ?? 0) },
          {
            label: s.totalDepreciation,
            value: money(result.total),
            hint: s.overYears(result.years.length),
          },
          { label: s.finalBookValue, value: money(result.finalBookValue) },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.rates,
        rows: [
          { label: s.depreciableBase, value: money(base), mono: true },
          { label: s.straightLineAmount, value: money(base / input.life), mono: true },
          ...(rate === null
            ? []
            : [{ label: s.annualRate, value: `${formatNumber(rate, 4)}%`, mono: true }]),
        ],
      },
      {
        kind: 'table',
        columns: [s.year, s.depreciation, s.accumulated, s.bookValue],
        rows: result.years.map((year) => [
          String(year.year),
          money(year.depreciation),
          money(year.accumulated),
          money(year.bookValue),
        ]),
        numeric: [0, 1, 2, 3],
      },
      { kind: 'note', tone: 'neutral', text: s.taxNote },
    ],
  };
}
