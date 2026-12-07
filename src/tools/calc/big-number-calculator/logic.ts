import Decimal from 'decimal.js';
import { isqrt } from '@/engines/integer-math';
import { timesTenTo } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs, Operation } from './options';
import { s } from './strings';

/** Most significant digits an input may have. */
export const MAX_DIGITS = 10_000;
/** Inputs must lie between 10^-MAX_EXPONENT and 10^MAX_EXPONENT. */
export const MAX_EXPONENT = 10_000;
/** Most digits an exact power may have. */
export const MAX_RESULT_DIGITS = 10_000;
/** Most significant digits a rounded result may have; past this, fractional powers get slow. */
export const MAX_PRECISION = 300;

/**
 * Exact arithmetic: precision far above any result these limits allow, so sums,
 * differences and products are never rounded. Plain notation always.
 */
const Exact = Decimal.clone({
  precision: 1e9,
  rounding: Decimal.ROUND_HALF_UP,
  toExpPos: 9e15,
  toExpNeg: -9e15,
  maxE: 9e15,
  minE: -9e15,
});

type Big = InstanceType<typeof Exact>;

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** Reads a number as typed: sign, digits, point, exponent; spaces and underscores between digits. */
export function parseBig(text: string, name: string): Big {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.empty(name));
  const compact = trimmed.replace(/^[−–]/, '-').replace(/(\d)[\s_]+(?=\d)/g, '$1');
  if (!NUMBER.test(compact)) {
    throw new ToolError(s.notANumber(name), { detail: s.notANumberDetail });
  }
  const exponentPart = /e([+-]?\d+)$/i.exec(compact)?.[1];
  // A written exponent too long for a double is out of range whatever the digits are.
  if (exponentPart !== undefined && exponentPart.replace(/^[+-]?0*/, '').length > 9) {
    throw new ToolError(s.exponentTooLarge(name, MAX_EXPONENT), { detail: s.limitDetail });
  }
  const value = new Exact(compact);
  if (value.isZero()) return new Exact(0);
  if (value.sd() > MAX_DIGITS) {
    throw new ToolError(s.tooManyDigits(name, MAX_DIGITS), { detail: s.limitDetail });
  }
  if (Math.abs(value.e) > MAX_EXPONENT) {
    throw new ToolError(s.exponentTooLarge(name, MAX_EXPONENT), { detail: s.limitDetail });
  }
  return value;
}

/**
 * √a correctly rounded (half up) to `precision` significant digits, on exact
 * integers. decimal.js's own square root slows to half a second on some
 * 10,000-digit inputs; BigInt Newton steps do not.
 */
export function sqrtRounded(a: Big, precision: number): { value: Big; exact: boolean } {
  if (a.isZero()) return { value: new Exact(0), exact: true };
  // a = coefficient × 10^exponent with an even exponent.
  const digits = a.toFixed().replace('.', '').replace(/^0+/, '');
  let exponent = a.e - (digits.length - 1);
  let coefficient = BigInt(digits);
  if (exponent % 2 !== 0) {
    coefficient *= 10n;
    exponent -= 1;
  }
  const rootDigits = Math.ceil(coefficient.toString().length / 2);
  const shift = Math.max(0, precision + 2 - rootDigits);
  const scaled = coefficient * 10n ** BigInt(2 * shift);
  let root = isqrt(scaled);
  const exact = root * root === scaled;
  let resultExponent = exponent / 2 - shift;
  const excess = root.toString().length - precision;
  if (excess > 0) {
    const unit = 10n ** BigInt(excess);
    const rest = root % unit;
    root /= unit;
    // Half up; when the root is inexact a remainder of exactly half is really above it.
    if (rest * 2n >= unit) root += 1n;
    resultExponent += excess;
  }
  const value = new Exact(`${root.toString()}e${resultExponent}`);
  return { value, exact: exact && value.times(value).eq(a) };
}

/** log10 |a^b|, roughly, without computing the power. */
function powerMagnitude(a: Big, b: Big): number {
  // Thirty digits of the logarithm of the whole of a, so 1.000…0001 to a vast power is still caught.
  const Rough = Exact.clone({ precision: 30 });
  return new Rough(a).abs().log(10).times(new Rough(b)).toNumber();
}

export type Outcome =
  | { kind: 'value'; value: Big; exact: boolean; precision: number }
  | { kind: 'divmod'; quotient: Big; remainder: Big };

export function compute(operation: Operation, a: Big, b: Big, precision: number): Outcome {
  const digits = Math.min(MAX_PRECISION, Math.max(1, Math.floor(precision)));
  const Rounded = Exact.clone({ precision: digits });
  const exactly = (value: Big): Outcome => ({
    kind: 'value',
    value,
    exact: true,
    precision: digits,
  });
  switch (operation) {
    case 'add':
      return exactly(a.plus(b));
    case 'subtract':
      return exactly(a.minus(b));
    case 'multiply':
      return exactly(a.times(b));
    case 'divide': {
      if (b.isZero()) throw new ToolError(s.divideByZero);
      const value = new Exact(new Rounded(a).div(new Rounded(b)));
      return { kind: 'value', value, exact: value.times(b).eq(a), precision: digits };
    }
    case 'divmod': {
      if (b.isZero()) throw new ToolError(s.divideByZero);
      const quotient = a.divToInt(b);
      return { kind: 'divmod', quotient, remainder: a.minus(quotient.times(b)) };
    }
    case 'sqrt': {
      if (a.isNegative() && !a.isZero()) {
        throw new ToolError(s.negativeRoot, { detail: s.negativeRootDetail });
      }
      const root = sqrtRounded(a, digits);
      return { kind: 'value', value: root.value, exact: root.exact, precision: digits };
    }
    case 'power':
      return power(a, b, digits);
  }
}

function power(a: Big, b: Big, digits: number): Outcome {
  if (b.isZero()) return { kind: 'value', value: new Exact(1), exact: true, precision: digits };
  if (a.isZero()) {
    if (b.isNegative()) throw new ToolError(s.zeroToNegative);
    return { kind: 'value', value: new Exact(0), exact: true, precision: digits };
  }
  const whole = b.isInteger();
  if (a.isNegative() && !whole) throw new ToolError(s.negativeFractionalPower);
  const magnitude = powerMagnitude(a, b);
  if (!Number.isFinite(magnitude) || Math.abs(magnitude) > MAX_RESULT_DIGITS) {
    throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), { detail: s.resultTooLargeDetail });
  }
  if (whole && b.isPositive()) {
    // Every digit of a^b: the integer digits plus b times a's decimal places.
    const places = a.decimalPlaces();
    const length =
      Math.max(0, Math.floor(magnitude) + 1) + (places === 0 ? 0 : places * b.toNumber());
    if (length > MAX_RESULT_DIGITS) {
      throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), {
        detail: s.resultTooLargeDetail,
      });
    }
    const Wide = Exact.clone({ precision: length + 10 });
    return exactlyValue(new Exact(new Wide(a).pow(new Wide(b))), digits);
  }
  const Rounded = Exact.clone({ precision: digits });
  const value = new Exact(new Rounded(a).pow(new Rounded(b)));
  if (!value.isFinite() || Math.abs(value.e) > MAX_RESULT_DIGITS) {
    throw new ToolError(s.resultTooLarge(MAX_RESULT_DIGITS), { detail: s.resultTooLargeDetail });
  }
  return { kind: 'value', value, exact: false, precision: digits };
}

function exactlyValue(value: Big, digits: number): Outcome {
  return { kind: 'value', value, exact: true, precision: digits };
}

/** "1.2345678901 × 10⁵⁷", or the plain number when it is short. */
export function scientific(value: Big, significant = 10): string {
  if (value.isZero()) return '0';
  const rounded = value.toSignificantDigits(significant);
  const plain = rounded.toFixed();
  if (Math.abs(value.e) < 12 && plain.replace(/[-.]/g, '').length <= 16) return plain;
  const [mantissa = '0', exponent = '0'] = rounded.toExponential().split('e');
  return timesTenTo(mantissa, Number(exponent));
}

function describe(value: Big): ReadoutSection {
  const plain = value.toFixed();
  const [whole = '', fraction = ''] = plain.replace(/^-/, '').split('.');
  return {
    kind: 'rows',
    rows: [
      { label: s.significant, value: String(value.isZero() ? 1 : value.sd()) },
      { label: s.digits, value: String(whole.length) },
      { label: s.decimals, value: String(fraction.length) },
      { label: s.eNotation, value: value.toExponential(), mono: true, copy: true },
    ],
  };
}

export function calculate(inputs: Inputs): Readout {
  const a = parseBig(inputs.a, s.a);
  const b = inputs.operation === 'sqrt' ? new Exact(0) : parseBig(inputs.b, s.b);
  const outcome = compute(inputs.operation, a, b, inputs.precision);
  if (outcome.kind === 'divmod') {
    return {
      summary: {
        tone: 'ok',
        text: s.summaryDivmod(scientific(outcome.quotient), scientific(outcome.remainder)),
      },
      sections: [
        { kind: 'code', title: s.quotient, text: outcome.quotient.toFixed(), wrap: true },
        { kind: 'code', title: s.remainder, text: outcome.remainder.toFixed(), wrap: true },
        { kind: 'note', tone: 'ok', text: s.check },
      ],
    };
  }
  const { value, exact, precision } = outcome;
  const shortForm = scientific(value);
  return {
    summary: {
      tone: 'ok',
      text: exact ? s.summaryExact(shortForm) : s.summaryRounded(shortForm, precision),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.scientific, value: shortForm },
          { label: s.accuracy, value: exact ? s.exact : s.rounded(precision) },
        ],
      },
      { kind: 'code', title: s.resultValue, text: value.toFixed(), wrap: true },
      describe(value),
    ],
  };
}
