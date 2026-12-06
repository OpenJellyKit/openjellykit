import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** Whether each regular deposit is made at the start or the end of its period. */
export type Timing = 'start' | 'end';

export type GrowthPlan = {
  /** The amount invested at the outset. */
  principal: number;
  /** Nominal annual interest rate, in percent. */
  annualRate: number;
  /** How many times a year interest is compounded (1, 2, 4, 12, 365…). */
  compoundsPerYear: number;
  /** The regular deposit, made once per period. */
  contribution: number;
  /** How many deposits a year (12 for monthly, 1 for yearly). This also sets the period. */
  contributionsPerYear: number;
  timing: Timing;
};

export type GrowthYear = {
  /** 1-based year number. The last row may cover a part year. */
  year: number;
  /** How many periods have passed by the end of this row. */
  periods: number;
  /** Principal plus every deposit made so far. */
  deposited: number;
  /** Interest earned within this row's year. */
  interest: number;
  /** Interest earned since the start. */
  totalInterest: number;
  balance: number;
};

export type GrowthResult = {
  periods: number;
  /** The rate per deposit period that is equivalent to the stated compounding. */
  ratePerPeriod: number;
  /** The rate a year once compounding is taken into account (APY / AER), as a fraction. */
  effectiveAnnualRate: number;
  balance: number;
  deposited: number;
  interest: number;
  years: GrowthYear[];
};

function check(plan: GrowthPlan): void {
  const values = [
    plan.principal,
    plan.annualRate,
    plan.compoundsPerYear,
    plan.contribution,
    plan.contributionsPerYear,
  ];
  if (!values.every(Number.isFinite)) throw new ToolError(s.notANumber);
  if (values.some((value) => value < 0)) throw new ToolError(s.negative);
  if (plan.compoundsPerYear < 1 || plan.contributionsPerYear < 1) {
    throw new ToolError(s.badFrequency);
  }
}

/**
 * The rate per period of `periodsPerYear` that grows money exactly as `annualRate` compounded
 * `compoundsPerYear` times a year does: (1 + r/n)^(n/m) − 1. Worked with log1p and expm1 so tiny
 * rates keep their precision.
 */
export function ratePerPeriod(
  annualRate: number,
  compoundsPerYear: number,
  periodsPerYear: number,
): number {
  const nominal = annualRate / 100;
  return Math.expm1((compoundsPerYear / periodsPerYear) * Math.log1p(nominal / compoundsPerYear));
}

/** The balance after `periods` deposit periods, in closed form so no rounding error builds up. */
export function balanceAfter(plan: GrowthPlan, periods: number): number {
  const rate = ratePerPeriod(plan.annualRate, plan.compoundsPerYear, plan.contributionsPerYear);
  if (rate === 0) return plan.principal + plan.contribution * periods;
  const log = Math.log1p(rate);
  const growth = Math.exp(periods * log);
  const due = plan.timing === 'start' ? 1 + rate : 1;
  return plan.principal * growth + plan.contribution * due * (Math.expm1(periods * log) / rate);
}

/** Projects the plan over `years` (fractions allowed; rounded to whole deposit periods). */
export function projectGrowth(plan: GrowthPlan, years: number): GrowthResult {
  check(plan);
  if (!Number.isFinite(years)) throw new ToolError(s.notANumber);
  if (years < 0) throw new ToolError(s.negative);
  const perYear = plan.contributionsPerYear;
  const periods = Math.round(years * perYear);
  const rate = ratePerPeriod(plan.annualRate, plan.compoundsPerYear, perYear);
  const rows: GrowthYear[] = [];
  let before = plan.principal;
  for (let year = 1; (year - 1) * perYear < periods; year += 1) {
    const end = Math.min(year * perYear, periods);
    const balance = balanceAfter(plan, end);
    const deposited = plan.principal + plan.contribution * end;
    const added = plan.contribution * (end - (year - 1) * perYear);
    rows.push({
      year,
      periods: end,
      deposited,
      interest: balance - before - added,
      totalInterest: balance - deposited,
      balance,
    });
    before = balance;
  }
  const balance = balanceAfter(plan, periods);
  const deposited = plan.principal + plan.contribution * periods;
  const effectiveAnnualRate = Math.expm1(perYear * Math.log1p(rate));
  if (![balance, deposited, effectiveAnnualRate].every(Number.isFinite)) {
    throw new ToolError(s.tooLarge);
  }
  return {
    periods,
    ratePerPeriod: rate,
    effectiveAnnualRate,
    balance,
    deposited,
    interest: balance - deposited,
    years: rows,
  };
}

/**
 * The fewest whole deposit periods after which the balance reaches `target`. Zero when the
 * principal already does; `Infinity` when it never will (no growth and no deposits).
 */
export function periodsToReach(plan: GrowthPlan, target: number): number {
  check(plan);
  if (!Number.isFinite(target)) throw new ToolError(s.notANumber);
  if (plan.principal >= target) return 0;
  const rate = ratePerPeriod(plan.annualRate, plan.compoundsPerYear, plan.contributionsPerYear);
  const due = plan.timing === 'start' ? 1 + rate : 1;
  let estimate: number;
  if (rate === 0) {
    if (plan.contribution === 0) return Infinity;
    estimate = (target - plan.principal) / plan.contribution;
  } else {
    // Solve P·g^k + C'·(g^k − 1)/r = T for k, where C' is the deposit carried to the period end.
    const annuity = (plan.contribution * due) / rate;
    if (plan.principal + annuity <= 0) return Infinity;
    estimate = Math.log((target + annuity) / (plan.principal + annuity)) / Math.log1p(rate);
  }
  if (!Number.isFinite(estimate)) return Infinity;
  // Past this, stepping one period at a time stops changing a double; no caller needs the exact count.
  if (estimate > 1e9) return Math.ceil(estimate);
  // The logarithm can land a hair either side of a whole number; settle it on the balance itself.
  let periods = Math.max(1, Math.ceil(estimate - 1e-9));
  if (periods > 1 && balanceAfter(plan, periods - 1) >= target) periods -= 1;
  while (balanceAfter(plan, periods) < target) periods += 1;
  return periods;
}

/**
 * The deposit per period that brings the balance to `target` after `periods` periods. Zero when
 * the principal alone gets there.
 */
export function contributionToReach(
  plan: Omit<GrowthPlan, 'contribution'>,
  target: number,
  periods: number,
): number {
  const full = { ...plan, contribution: 0 };
  check(full);
  if (!Number.isFinite(target) || !Number.isFinite(periods)) throw new ToolError(s.notANumber);
  if (periods <= 0) throw new ToolError(s.negative);
  const shortfall = target - balanceAfter(full, periods);
  if (shortfall <= 0) return 0;
  const rate = ratePerPeriod(plan.annualRate, plan.compoundsPerYear, plan.contributionsPerYear);
  if (rate === 0) return shortfall / periods;
  const log = Math.log1p(rate);
  const due = plan.timing === 'start' ? 1 + rate : 1;
  const result = (shortfall * rate) / (due * Math.expm1(periods * log));
  if (!Number.isFinite(result)) throw new ToolError(s.tooLarge);
  return result;
}

/**
 * Exact years for money to double at `annualRate` percent, compounded `compoundsPerYear` times a
 * year, or continuously. `Infinity` at a rate of zero.
 */
export function doublingYears(annualRate: number, compoundsPerYear: number | 'continuous'): number {
  if (!Number.isFinite(annualRate)) throw new ToolError(s.notANumber);
  if (annualRate < 0) throw new ToolError(s.negative);
  if (annualRate === 0) return Infinity;
  const nominal = annualRate / 100;
  if (compoundsPerYear === 'continuous') return Math.LN2 / nominal;
  if (!(compoundsPerYear >= 1)) throw new ToolError(s.badFrequency);
  return Math.LN2 / (compoundsPerYear * Math.log1p(nominal / compoundsPerYear));
}
