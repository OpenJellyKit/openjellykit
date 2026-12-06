import { formatReal, fromLog10 } from '@/engines/number-display';
import {
  add,
  compare,
  divide,
  fromNumber,
  multiply,
  rational,
  subtract,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutStat } from '@/lib/readout';
import { MAX_TRIALS, type Inputs } from './options';
import { s } from './strings';

const ZERO = rational(0n);
const ONE = rational(1n);
const HUNDRED = rational(100n);

function probability(value: number, name: string): Rational {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new ToolError(s.notProbability(name), { detail: s.notProbabilityDetail });
  }
  return fromNumber(value);
}

const min = (a: Rational, b: Rational) => (compare(a, b) <= 0 ? a : b);
const max = (a: Rational, b: Rational) => (compare(a, b) >= 0 ? a : b);

export type Events = {
  and: Rational;
  or: Rational;
  notA: Rational;
  notB: Rational;
  exactlyOne: Rational;
  neither: Rational;
  /** Undefined when P(B) is 0. */
  aGivenB?: Rational;
  /** Undefined when P(A) is 0. */
  bGivenA?: Rational;
};

/**
 * Combines two events exactly, from the decimals as typed, so 0.1 and 0.2
 * give P(A or B) = 0.28 and not 0.28000000000000003.
 */
export function combineEvents(
  pA: Rational,
  pB: Rational,
  relation: Inputs['relation'],
  pBgivenA: Rational = ZERO,
): Events {
  let and: Rational;
  if (relation === 'independent') and = multiply(pA, pB);
  else if (relation === 'exclusive') {
    const sum = add(pA, pB);
    if (compare(sum, ONE) > 0) throw new ToolError(s.exclusiveTooLarge(toDecimalString(sum, 10)));
    and = ZERO;
  } else {
    and = multiply(pA, pBgivenA);
    const low = max(ZERO, subtract(add(pA, pB), ONE));
    const high = min(pA, pB);
    if (compare(and, low) < 0 || compare(and, high) > 0) {
      throw new ToolError(
        s.dependentImpossible(toDecimalString(low, 10), toDecimalString(high, 10)),
      );
    }
  }
  const or = subtract(add(pA, pB), and);
  return {
    and,
    or,
    notA: subtract(ONE, pA),
    notB: subtract(ONE, pB),
    exactlyOne: subtract(or, and),
    neither: subtract(ONE, or),
    aGivenB: pB.num === 0n ? undefined : divide(and, pB),
    bGivenA: pA.num === 0n ? undefined : divide(and, pA),
  };
}

const TINY = rational(1n, 1_000_000n);

function log10Of(x: bigint): number {
  const t = x.toString();
  return t.length - 1 + Math.log10(Number(`${t[0]}.${t.slice(1, 17)}`));
}

/**
 * A probability to 10 decimal places, or as a power of ten when it is below
 * one in a million: P(A and B) of 0.00001 × 0.000001 is 1 × 10⁻¹¹, not 0.
 */
export function showExact(value: Rational): string {
  if (value.num === 0n || compare(value, TINY) >= 0) return toDecimalString(value, 10);
  return fromLog10(log10Of(value.num) - log10Of(value.den), false, 10);
}

function exactPercent(value: Rational): string | undefined {
  if (value.num !== 0n && compare(value, TINY) < 0) return undefined;
  return s.percent(toDecimalString(multiply(value, HUNDRED), 8));
}

function exactRow(label: string, value: Rational | undefined, mono = true): ReadoutRow {
  if (!value) return { label, value: s.undefinedGiven };
  return {
    label,
    value: showExact(value),
    hint: exactPercent(value),
    mono,
  };
}

function eventsReadout(inputs: Inputs): Readout {
  const pA = probability(inputs.pA, s.pA);
  const pB = probability(inputs.pB, s.pB);
  const given =
    inputs.relation === 'dependent' ? probability(inputs.pBgivenA, s.pBgivenA) : undefined;
  const e = combineEvents(pA, pB, inputs.relation, given);
  const stat = (label: string, value: Rational): ReadoutStat => ({
    label,
    value: showExact(value),
    hint: exactPercent(value),
  });
  const andFormula =
    inputs.relation === 'independent'
      ? s.formulaAndIndependent
      : inputs.relation === 'exclusive'
        ? s.formulaAndExclusive
        : s.formulaAndDependent;
  return {
    summary: {
      tone: 'ok',
      text: s.summaryEvents(showExact(e.and), showExact(e.or)),
    },
    sections: [
      { kind: 'stats', stats: [stat(s.and, e.and), stat(s.or, e.or)] },
      {
        kind: 'rows',
        title: s.eventsTitle,
        rows: [
          exactRow(s.notA, e.notA),
          exactRow(s.notB, e.notB),
          exactRow(s.exactlyOne, e.exactlyOne),
          exactRow(s.neither, e.neither),
          exactRow(s.aGivenB, e.aGivenB),
          exactRow(s.bGivenA, e.bGivenA),
        ],
      },
      {
        kind: 'rows',
        title: s.formulas,
        rows: [
          { label: s.and, value: andFormula },
          { label: s.or, value: s.formulaOr },
          { label: s.notA, value: s.formulaNot },
          { label: s.aGivenB, value: s.formulaGiven },
        ],
      },
    ],
  };
}

/** ln(e^a + e^b + …) over a range of a log array, without overflow. -Infinity when empty. */
function logSum(logs: Float64Array, from: number, to: number): number {
  if (from > to) return -Infinity;
  let top = -Infinity;
  for (let i = from; i <= to; i++) top = Math.max(top, logs[i] ?? -Infinity);
  if (top === -Infinity) return -Infinity;
  let sum = 0;
  for (let i = from; i <= to; i++) sum += Math.exp((logs[i] ?? -Infinity) - top);
  return top + Math.log(sum);
}

export type Binomial = {
  /** Natural logarithms of the probabilities; -Infinity for exactly 0. */
  exactly: number;
  atMost: number;
  fewer: number;
  atLeast: number;
  more: number;
  mean: number;
  variance: number;
};

/**
 * The binomial distribution B(n, p) around k. Every term's logarithm is built
 * by the ratio between neighbours, starting from the most likely count, and
 * the whole is normalised to sum to 1; tails are summed directly, never as
 * 1 minus the other side, so tiny tail probabilities keep their digits.
 */
export function binomial(n: number, p: number, k: number): Binomial {
  const logs = new Float64Array(n + 1);
  if (p === 0 || p === 1) {
    logs.fill(-Infinity);
    logs[p === 0 ? 0 : n] = 0;
  } else {
    const ratio = Math.log(p) - Math.log1p(-p);
    const mode = Math.min(n, Math.floor((n + 1) * p));
    logs[mode] = 0;
    for (let i = mode + 1; i <= n; i++) {
      logs[i] = (logs[i - 1] ?? 0) + Math.log((n - i + 1) / i) + ratio;
    }
    for (let i = mode - 1; i >= 0; i--) {
      logs[i] = (logs[i + 1] ?? 0) + Math.log((i + 1) / (n - i)) - ratio;
    }
    const total = logSum(logs, 0, n);
    for (let i = 0; i <= n; i++) logs[i] = (logs[i] ?? 0) - total;
  }
  return {
    exactly: logs[k] ?? -Infinity,
    atMost: logSum(logs, 0, k),
    fewer: logSum(logs, 0, k - 1),
    atLeast: logSum(logs, k, n),
    more: logSum(logs, k + 1, n),
    mean: n * p,
    variance: n * p * (1 - p),
  };
}

const DIGITS = 10;

/** A probability given by its natural logarithm, in ordinary or scientific notation. */
export function showLogProbability(log: number): string {
  if (log === -Infinity) return '0';
  if (log >= 0) return '1';
  if (log > -690) return formatReal(Math.exp(log), DIGITS);
  return fromLog10(log / Math.LN10, false, DIGITS);
}

function percentHint(log: number): string | undefined {
  if (log === -Infinity || log >= 0 || log < Math.log(1e-6)) return undefined;
  return s.percent(formatReal(Math.exp(log) * 100, 8));
}

function binomialReadout(inputs: Inputs): Readout {
  const max = MAX_TRIALS.toLocaleString('en-US');
  const n = inputs.trials;
  if (!Number.isInteger(n) || n < 1 || n > MAX_TRIALS) throw new ToolError(s.trialsInvalid(max));
  const p = inputs.p;
  if (!Number.isFinite(p) || p < 0 || p > 1) {
    throw new ToolError(s.notProbability(s.p), { detail: s.notProbabilityDetail });
  }
  const k = inputs.k;
  if (!Number.isInteger(k) || k < 0 || k > n) throw new ToolError(s.kInvalid);
  const b = binomial(n, p, k);
  const K = k.toLocaleString('en-US');
  const row = (label: string, log: number): ReadoutRow => ({
    label,
    value: showLogProbability(log),
    hint: percentHint(log),
    mono: true,
  });
  return {
    summary: {
      tone: 'ok',
      text: s.summaryBinomial(K, n.toLocaleString('en-US'), showLogProbability(b.exactly)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: s.exactly(K),
            value: showLogProbability(b.exactly),
            hint: percentHint(b.exactly),
          },
          {
            label: s.atLeast(K),
            value: showLogProbability(b.atLeast),
            hint: percentHint(b.atLeast),
          },
        ],
      },
      {
        kind: 'rows',
        title: s.distribution,
        rows: [
          row(s.fewer(K), b.fewer),
          row(s.atMost(K), b.atMost),
          row(s.more(K), b.more),
          row(s.atLeast(K), b.atLeast),
        ],
      },
      {
        kind: 'rows',
        title: s.momentsTitle,
        rows: [
          { label: s.mean, value: formatReal(b.mean, DIGITS), mono: true },
          { label: s.variance, value: formatReal(b.variance, DIGITS), mono: true },
          { label: s.sd, value: formatReal(Math.sqrt(b.variance), DIGITS), mono: true },
        ],
      },
      { kind: 'note', tone: 'info', text: s.binomialNote },
    ],
  };
}

export function probabilityReadout(inputs: Inputs): Readout {
  return inputs.mode === 'binomial' ? binomialReadout(inputs) : eventsReadout(inputs);
}
