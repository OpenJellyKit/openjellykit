import { abs, digitCount } from '@/engines/integer-math';
import {
  formatComplex,
  formatReal,
  fromLog10,
  scientificFromDigits,
  superscript,
} from '@/engines/number-display';
import {
  decimalExpansion,
  formatFraction,
  fromNumber,
  parseRational,
  rational,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { MAX_INDEX, type Inputs } from './options';
import { s } from './strings';

/**
 * m(cos θ + i sin θ), with a part that is only rounding noise next to the
 * other set to zero: cos(π/2) is 6 × 10⁻¹⁷ in floating point, not 0.
 */
function polar(magnitude: number, angle: number): string {
  const re = magnitude * Math.cos(angle);
  const im = magnitude * Math.sin(angle);
  const noise = magnitude * 1e-14;
  return formatComplex(Math.abs(re) < noise ? 0 : re, Math.abs(im) < noise ? 0 : im);
}

/** Exact results are kept up to this many digits; beyond, the value is shown from its logarithm. */
const EXACT_DIGITS = 5000;
/** Digits shown in a headline figure before switching to scientific notation. */
const SHORT = 15;

export type Outcome = {
  /** The value as shown. */
  text: string;
  /** True when `text` is the exact value, not a rounding of it. */
  exact: boolean;
  /** The exact value as a fraction, when it is one and is short enough to read. */
  fraction?: string;
  /** Every digit of a long exact whole number. */
  full?: string;
  /** No real value exists; `text` is the principal complex value. */
  complex?: boolean;
  /** The value as a double, for the check line. */
  approx?: number;
  notes: string[];
  rules: ReadoutRow[];
};

function readExponent(text: string): Rational {
  try {
    return parseRational(text, 60);
  } catch (error) {
    if (isToolError(error))
      throw new ToolError(s.exponentError(error.message), { detail: error.detail });
    throw error;
  }
}

function fromExact(r: Rational, approx: number, log10: number): Omit<Outcome, 'notes' | 'rules'> {
  if (r.den === 1n) {
    const digits = abs(r.num).toString();
    const sign = r.num < 0n ? '-' : '';
    if (digits.length <= SHORT) return { text: `${sign}${digits}`, exact: true, approx };
    return {
      text: `${sign}${scientificFromDigits(digits, SHORT)}`,
      exact: false,
      full: `${sign}${digits}`,
      approx,
    };
  }
  const expansion = decimalExpansion(r, 40);
  const fraction = digitCount(r.num) + digitCount(r.den) <= 60 ? formatFraction(r) : undefined;
  if (expansion.repeating === '' && !expansion.truncated) {
    return { text: toDecimalString(r, 40), exact: true, fraction, approx };
  }
  const text =
    Number.isFinite(approx) && approx !== 0 ? formatReal(approx) : fromLog10(log10, r.num < 0n);
  return { text, exact: false, fraction, approx };
}

export function power(x: number, exponentText: string): Outcome {
  const p = readExponent(exponentText);
  if (!Number.isFinite(x)) throw new ToolError(s.enterX);
  const rules: ReadoutRow[] = [];
  const notes: string[] = [];
  if (p.den !== 1n) {
    rules.push({ label: s.exponentAsFraction, value: formatFraction(p), mono: true });
    rules.push({ label: s.ruleFraction, value: `x^(a/b) = (ᵇ√x)ᵃ`, mono: true });
  }
  if (p.num < 0n) rules.push({ label: s.ruleNegative, value: `x⁻ⁿ = 1 / xⁿ`, mono: true });

  if (x === 0) {
    if (p.num < 0n) throw new ToolError(s.zeroNegative, { detail: s.zeroNegativeDetail });
    if (p.num === 0n) notes.push(s.zeroToZero);
    return {
      text: p.num === 0n ? '1' : '0',
      exact: true,
      approx: p.num === 0n ? 1 : 0,
      notes,
      rules,
    };
  }
  if (p.num === 0n) {
    rules.push({ label: s.ruleZero, value: 'x⁰ = 1', mono: true });
    return { text: '1', exact: true, approx: 1, notes, rules };
  }

  const pv = Number(p.num) / Number(p.den);
  const log10 = pv * Math.log10(Math.abs(x));
  const negative = x < 0;

  if (negative && p.den % 2n === 0n) {
    const magnitude = Math.abs(x) ** pv;
    // The angle is π·p, which repeats every 2π: reduce p exactly first, since
    // π times a large double has lost the fractional part that sets the angle.
    const angle = (Math.PI * Number(p.num % (2n * p.den))) / Number(p.den);
    notes.push(s.noRealPower);
    return {
      text: polar(magnitude, angle),
      exact: false,
      complex: true,
      notes,
      rules,
    };
  }

  const sign = negative && abs(p.num) % 2n === 1n ? -1 : 1;
  // An exponent beyond a double would turn 1^p into 1^∞ = NaN; the answer is known exactly.
  if (Math.abs(x) === 1) return { text: String(sign), exact: true, approx: sign, notes, rules };
  const approx = sign * Math.abs(x) ** pv;

  if (p.den === 1n) {
    const base = fromNumber(x);
    const e = abs(p.num);
    const size = Number(e) * (digitCount(base.num) + digitCount(base.den));
    if (size <= EXACT_DIGITS) {
      const raised = rational(base.num ** e, base.den ** e);
      const exact = p.num > 0n ? raised : rational(raised.den, raised.num);
      return { ...fromExact(exact, approx, log10), notes, rules };
    }
  }
  const text =
    Number.isFinite(approx) && approx !== 0 && Math.abs(log10) < 300
      ? formatReal(approx)
      : fromLog10(log10, sign < 0);
  return { text, exact: false, approx, notes, rules };
}

/** The real nth root of a non-negative x, polished so exact roots come out exact. */
function realRoot(x: number, n: number): number {
  if (n === 1) return x;
  let r = n === 2 ? Math.sqrt(x) : n === 3 ? Math.cbrt(x) : x ** (1 / n);
  if (r > 0 && Number.isFinite(r) && n > 3) {
    // One Newton step recovers the last bits that x^(1/n) loses.
    const refined = r - (r ** n - x) / (n * r ** (n - 1));
    if (Number.isFinite(refined) && refined > 0) r = refined;
  }
  const nearest = Math.round(r);
  return nearest ** n === x ? nearest : r;
}

export function root(x: number, n: number): Outcome {
  if (!Number.isFinite(x)) throw new ToolError(s.enterX);
  if (!Number.isInteger(n) || n < 1 || n > MAX_INDEX) throw new ToolError(s.badIndex);
  const notes: string[] = [];
  const rules: ReadoutRow[] = [];
  const even = n % 2 === 0;
  if (x < 0 && even) {
    const magnitude = realRoot(-x, n);
    const angle = Math.PI / n;
    notes.push(s.noRealRoot(n));
    if (n === 2) notes.push(s.conjugateRoot(formatComplex(0, -magnitude)));
    return { text: polar(magnitude, angle), exact: false, complex: true, notes, rules };
  }
  const r = x < 0 ? -realRoot(-x, n) : realRoot(x, n);
  const text = formatReal(r);
  if (even && r !== 0) notes.push(s.otherRoot(formatReal(-r)));
  const exact = r ** n === x;
  return { text, exact, approx: r, notes, rules };
}

export function calculate(inputs: Inputs): {
  outcome: Outcome;
  expression: string;
  check?: string;
} {
  switch (inputs.mode) {
    case 'power': {
      const outcome = power(inputs.x, inputs.exponent);
      const p = readExponent(inputs.exponent);
      const exponent = p.den === 1n && p.num >= 0n ? formatFraction(p) : `(${formatFraction(p)})`;
      const base = inputs.x < 0 ? `(${formatReal(inputs.x)})` : formatReal(inputs.x);
      return { outcome, expression: `${base}^${exponent}` };
    }
    case 'sqrt':
    case 'cbrt':
    case 'nth': {
      const n = inputs.mode === 'sqrt' ? 2 : inputs.mode === 'cbrt' ? 3 : inputs.index;
      const outcome = root(inputs.x, n);
      const symbol = n === 2 ? '√' : n === 3 ? '∛' : `${superscript(n)}√`;
      const check =
        outcome.approx === undefined
          ? undefined
          : `${formatReal(outcome.approx)}${superscript(n)} = ${formatReal(outcome.approx ** n)}`;
      return { outcome, expression: `${symbol}${formatReal(inputs.x)}`, check };
    }
  }
}

export function exponentReadout(inputs: Inputs): Readout {
  const { outcome, expression, check } = calculate(inputs);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: outcome.complex ? s.principal : s.value,
          value: outcome.text,
          hint: outcome.exact
            ? s.exactInteger
            : outcome.full
              ? s.digitsHint(outcome.full.replace('-', '').length.toLocaleString('en-US'))
              : outcome.complex
                ? s.noReal
                : s.rounded,
        },
        ...(outcome.fraction ? [{ label: s.exactFraction, value: outcome.fraction }] : []),
      ],
    },
  ];
  if (outcome.full)
    sections.push({ kind: 'code', title: s.fullValue, text: outcome.full, wrap: true });
  const rows = [...outcome.rules];
  if (check) rows.push({ label: s.check, value: check, mono: true });
  if (rows.length > 0) sections.push({ kind: 'rows', title: s.working, rows });
  for (const note of outcome.notes) sections.push({ kind: 'note', tone: 'info', text: note });
  return {
    summary: { tone: outcome.complex ? 'warn' : 'ok', text: s.equation(expression, outcome.text) },
    sections,
  };
}
