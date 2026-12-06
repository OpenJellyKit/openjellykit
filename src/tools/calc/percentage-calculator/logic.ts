import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

export type PercentMode = 'of' | 'is-what' | 'change' | 'adjust';

export const MODE_LABELS: Record<PercentMode, string> = {
  of: s.whatIsXOfY,
  'is-what': s.xIsWhatPercentOf,
  change: s.percentageChangeFromXTo,
  adjust: s.increaseOrDecreaseXBy,
};

/** Significant digits kept in a result: all that survive a few floating-point steps. */
const PRECISION = 12;

/** Removes binary floating-point noise: 0.1 + 0.2 -> 0.3. */
export function tidy(value: number): number {
  return Number.isFinite(value) ? Number(value.toPrecision(PRECISION)) : value;
}

/** The shortest decimal that reads back as `value`: how many digits, how many after the point. */
function shortest(value: number): { digits: number; decimals: number } {
  const [mantissa = '', exponent = '0'] = value.toExponential().split('e');
  const digits = mantissa.replace(/[-.]/g, '').length;
  return { digits, decimals: Math.max(0, digits - 1 - Number(exponent)) };
}

/**
 * a − b for numbers entered as decimals. Subtracting two nearly equal values
 * leaves far more binary noise than `tidy` removes: 1,000,000.001 − 1,000,000
 * comes out as 0.00100000004749. The true answer has no more decimal places
 * than its operands, so rounding to that many recovers it.
 */
export function subtract(a: number, b: number): number {
  const difference = a - b;
  const decimals = Math.max(shortest(a).decimals, shortest(b).decimals);
  // toFixed takes at most 100 places. Anything finer is left as computed.
  return decimals <= 100 ? Number(difference.toFixed(decimals)) : difference;
}

export function percentOf(percent: number, total: number): number {
  return tidy((percent / 100) * total);
}

export function whatPercent(part: number, total: number): number {
  if (total === 0)
    throw new ToolError(s.theTotalCannotBeZero, {
      detail: s.aShareOfNothingIs,
    });
  return tidy((part / total) * 100);
}

export function percentChange(from: number, to: number): number {
  if (from === 0) {
    throw new ToolError(s.theStartingValueCannotBe, {
      detail: s.changeIsMeasuredRelative,
    });
  }
  return tidy((subtract(to, from) / Math.abs(from)) * 100);
}

export function adjustBy(value: number, percent: number): number {
  return tidy(value * (1 + percent / 100));
}

/** Below this, plain digits are mostly leading zeros, so 1.5e-10 reads better. */
const SMALLEST_PLAIN = 1e-9;

/*
 * Rounds to significant digits, not decimal places: a fixed number of decimal
 * places turns a small answer such as 0.0000001 into 0.
 */
function format(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '–';
  const rounded = Number(value.toPrecision(digits));
  if (rounded !== 0 && Math.abs(rounded) < SMALLEST_PLAIN) return rounded.toExponential();
  return new Intl.NumberFormat('en-US', { maximumSignificantDigits: digits }).format(rounded);
}

/** A result, to the precision `tidy` keeps. */
const show = (value: number) => format(value, PRECISION);

/** An input, with every digit it was entered with. */
const echo = (value: number) => format(value, shortest(value).digits);

export function percentageReadout(mode: PercentMode, x: number, y: number): Readout {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new ToolError(s.enterBothNumbers);

  switch (mode) {
    case 'of': {
      const result = percentOf(x, y);
      // Taken as its own share of y: y − result would cancel when x is close to 100.
      const restPercent = subtract(100, x);
      return {
        sections: [
          { kind: 'stats', stats: [{ label: s.ofLabel(echo(x), echo(y)), value: show(result) }] },
          {
            kind: 'rows',
            title: s.working,
            rows: [
              {
                label: s.formula,
                value: `${echo(x)} ÷ 100 × ${echo(y)} = ${show(result)}`,
                mono: true,
                copy: true,
              },
              {
                label: s.theRest,
                value: show(percentOf(restPercent, y)),
                hint: s.ofLabel2(show(restPercent), echo(y)),
                mono: true,
              },
            ],
          },
        ],
      };
    }
    case 'is-what': {
      const result = whatPercent(x, y);
      return {
        sections: [
          {
            kind: 'stats',
            stats: [{ label: s.asAPercentageOf(echo(x), echo(y)), value: `${show(result)}%` }],
          },
          {
            kind: 'rows',
            title: s.working,
            rows: [
              {
                label: s.formula,
                value: `${echo(x)} ÷ ${echo(y)} × 100 = ${show(result)}%`,
                mono: true,
                copy: true,
              },
            ],
          },
        ],
      };
    }
    case 'change': {
      const result = percentChange(x, y);
      const difference = subtract(y, x);
      return {
        sections: [
          {
            kind: 'stats',
            stats: [
              {
                label: s.changeFromTo(echo(x), echo(y)),
                value: `${result > 0 ? '+' : ''}${show(result)}%`,
                hint:
                  result === 0
                    ? s.noChange
                    : result > 0
                      ? s.anIncreaseOf(show(Math.abs(result)))
                      : s.aDecreaseOf(show(Math.abs(result))),
              },
              { label: s.difference, value: `${difference > 0 ? '+' : ''}${show(difference)}` },
            ],
          },
          {
            kind: 'rows',
            title: s.working,
            rows: [
              {
                label: s.formula,
                value: `(${echo(y)} − ${echo(x)}) ÷ |${echo(x)}| × 100 = ${show(result)}%`,
                mono: true,
                copy: true,
              },
            ],
          },
        ],
      };
    }
    case 'adjust': {
      const result = adjustBy(x, y);
      // Taken as y% of x: result − x would cancel when y is small.
      const amount = percentOf(y, x);
      return {
        sections: [
          {
            kind: 'stats',
            stats: [
              {
                label: s.by(echo(x), y < 0 ? s.decreased : s.increased, echo(Math.abs(y))),
                value: show(result),
              },
              { label: s.amountOfChange, value: `${amount > 0 ? '+' : ''}${show(amount)}` },
            ],
          },
          {
            kind: 'rows',
            title: s.working,
            rows: [
              {
                label: s.formula,
                value: `${echo(x)} × (1 ${y < 0 ? '−' : '+'} ${echo(Math.abs(y))} ÷ 100) = ${show(result)}`,
                mono: true,
                copy: true,
              },
            ],
          },
        ],
      };
    }
  }
}
