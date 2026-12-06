import {
  divide,
  formatFraction,
  multiply,
  parseRational,
  rational,
  subtract,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Options, Rule } from './options';
import { s } from './strings';

/**
 * All arithmetic is exact, on fractions of BigInts: 2.675 is 2675/1000, not the binary double
 * just below it, so half-way cases round the way they are written.
 */

export const RULES: readonly Rule[] = [
  'halfUp',
  'halfDown',
  'halfEven',
  'halfOdd',
  'halfCeiling',
  'halfFloor',
  'ceiling',
  'floor',
  'up',
  'down',
];

const SHORT: Record<Rule, string> = {
  halfUp: s.shortHalfUp,
  halfDown: s.shortHalfDown,
  halfEven: s.shortHalfEven,
  halfOdd: s.shortHalfOdd,
  halfCeiling: s.shortHalfCeiling,
  halfFloor: s.shortHalfFloor,
  ceiling: s.shortCeiling,
  floor: s.shortFloor,
  up: s.shortUp,
  down: s.shortDown,
};

/** Floor of num/den for a positive den, on BigInt (whose division truncates toward zero). */
function floorDiv(num: bigint, den: bigint): bigint {
  const q = num / den;
  return num % den !== 0n && num < 0n ? q - 1n : q;
}

/** True when `r` lies exactly half-way between two whole numbers. */
export function isHalfway(r: Rational): boolean {
  const rem = r.num - floorDiv(r.num, r.den) * r.den;
  return rem * 2n === r.den;
}

/** Rounds a fraction to a whole number by one of the ten rules. */
export function roundToInteger(r: Rational, rule: Rule): bigint {
  const low = floorDiv(r.num, r.den);
  const rem = r.num - low * r.den;
  if (rem === 0n) return low;
  const high = low + 1n;
  const positive = r.num > 0n;
  const away = positive ? high : low;
  const toward = positive ? low : high;
  switch (rule) {
    case 'floor':
      return low;
    case 'ceiling':
      return high;
    case 'up':
      return away;
    case 'down':
      return toward;
  }
  const twice = rem * 2n;
  if (twice < r.den) return low;
  if (twice > r.den) return high;
  switch (rule) {
    case 'halfUp':
      return away;
    case 'halfDown':
      return toward;
    case 'halfEven':
      return low % 2n === 0n ? low : high;
    case 'halfOdd':
      return low % 2n !== 0n ? low : high;
    case 'halfCeiling':
      return high;
    case 'halfFloor':
      return low;
  }
}

function pow10(exponent: number): Rational {
  return exponent >= 0 ? rational(10n ** BigInt(exponent)) : rational(1n, 10n ** BigInt(-exponent));
}

/** floor(log10(|r|)) for a non-zero fraction, exactly. */
export function decimalExponent(r: Rational): number {
  const num = r.num < 0n ? -r.num : r.num;
  let e = num.toString().length - r.den.toString().length;
  // |r| >= 10^e ?
  const atLeast = (k: number) =>
    k >= 0 ? num >= r.den * 10n ** BigInt(k) : num * 10n ** BigInt(-k) >= r.den;
  if (!atLeast(e)) e -= 1;
  return e;
}

/** Decimal places a fraction needs to be written exactly, or undefined if it never ends. */
export function terminatingPlaces(r: Rational): number | undefined {
  let den = r.den;
  let twos = 0;
  let fives = 0;
  while (den % 2n === 0n) {
    den /= 2n;
    twos += 1;
  }
  while (den % 5n === 0n) {
    den /= 5n;
    fives += 1;
  }
  return den === 1n ? Math.max(twos, fives) : undefined;
}

/** Writes a fraction that ends within `places` decimals with exactly that many: 5/2 at 2 is "2.50". */
export function toFixedExact(r: Rational, places: number): string {
  const p = Math.max(0, places);
  const scaled = (r.num * 10n ** BigInt(p)) / r.den;
  const negative = scaled < 0n;
  const digits = (negative ? -scaled : scaled).toString().padStart(p + 1, '0');
  const whole = digits.slice(0, digits.length - p);
  const fraction = digits.slice(digits.length - p);
  return `${negative ? '-' : ''}${whole}${p > 0 ? `.${fraction}` : ''}`;
}

/** The shortest exact decimal, or 20 rounded places marked approximate when it never ends. */
export function exactDecimal(r: Rational): { text: string; exact: boolean } {
  const places = terminatingPlaces(r);
  if (places !== undefined) return { text: toFixedExact(r, places), exact: true };
  return { text: toDecimalString(r, 20), exact: false };
}

export type Step = {
  /** The value rounded results are whole multiples of. */
  unit: Rational;
  /** Decimal places to show, keeping significant trailing zeros; undefined when it never ends. */
  places: number | undefined;
};

export function readNumber(text: string): Rational {
  if (text.trim() === '') throw new ToolError(s.enterNumber);
  return parseRational(text);
}

/** What the result is rounded to, from the options and the number itself. */
export function stepFor(options: Options, value: Rational): Step {
  if (options.target === 'multiple') {
    if (options.multiple.trim() === '') throw new ToolError(s.enterMultiple);
    const unit = parseRational(options.multiple, 100);
    if (unit.num <= 0n) throw new ToolError(s.positiveMultiple);
    return { unit, places: terminatingPlaces(unit) };
  }
  if (options.target === 'significant') {
    const figures = options.significant;
    if (!Number.isInteger(figures) || figures < 1 || figures > 30) {
      throw new ToolError(s.significantWhole);
    }
    if (value.num === 0n) return { unit: pow10(1 - figures), places: figures - 1 };
    const exponent = decimalExponent(value) - figures + 1;
    return { unit: pow10(exponent), places: Math.max(0, -exponent) };
  }
  const places = options.places;
  if (!Number.isInteger(places) || places < -20 || places > 20) throw new ToolError(s.placesWhole);
  return { unit: pow10(-places), places: Math.max(0, places) };
}

export function roundValue(value: Rational, step: Step, rule: Rule): Rational {
  return multiply(rational(roundToInteger(divide(value, step.unit), rule)), step.unit);
}

/** The rounded value as text, with the trailing zeros the step implies. */
export function showRounded(value: Rational, step: Step): string {
  if (step.places !== undefined) return toFixedExact(value, step.places);
  return exactDecimal(value).text;
}

/** For significant figures the rounded value can gain a digit (9.99 to 10.0): keep the count. */
function stepAfter(rounded: Rational, step: Step, options: Options): Step {
  if (options.target !== 'significant' || rounded.num === 0n) return step;
  const exponent = decimalExponent(rounded) - options.significant + 1;
  return { unit: pow10(exponent), places: Math.max(0, -exponent) };
}

export function roundNumber(options: Options): { value: Rational; text: string; step: Step } {
  const original = readNumber(options.number);
  const step = stepFor(options, original);
  const value = roundValue(original, step, options.rule);
  return { value, text: showRounded(value, stepAfter(value, step, options)), step };
}

export function roundingReadout(options: Options): Readout {
  const original = readNumber(options.number);
  const step = stepFor(options, original);
  const show = (rule: Rule) => {
    const value = roundValue(original, step, rule);
    return { value, text: showRounded(value, stepAfter(value, step, options)) };
  };
  const chosen = show(options.rule);
  const change = exactDecimal(subtract(chosen.value, original));
  const tie = isHalfway(divide(original, step.unit));

  return {
    summary: { tone: 'ok', text: s.summary(chosen.text, SHORT[options.rule]) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.result, value: chosen.text },
          {
            label: s.change,
            value: change.exact ? change.text : s.approx(change.text),
            hint: s.changeHint,
          },
        ],
      },
      ...(step.places === undefined
        ? [
            {
              kind: 'rows' as const,
              rows: [{ label: s.exactFraction, value: formatFraction(chosen.value), mono: true }],
            },
            { kind: 'note' as const, tone: 'info' as const, text: s.repeating },
          ]
        : []),
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.columnRule, s.columnResult],
        rows: RULES.map((rule) => [SHORT[rule], show(rule).text]),
        numeric: [1],
      },
      ...(tie ? [{ kind: 'note' as const, tone: 'info' as const, text: s.tieNote }] : []),
    ],
  };
}
