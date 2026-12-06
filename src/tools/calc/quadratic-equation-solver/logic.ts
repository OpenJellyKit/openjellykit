import { exactSqrt } from '@/engines/integer-math';
import { formatComplex, formatReal } from '@/engines/number-display';
import {
  add,
  compare,
  decimalExpansion,
  divide,
  formatFraction,
  fromNumber,
  multiply,
  rational,
  subtract,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, ReadoutStat } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const ZERO = rational(0n);
const TWO = rational(2n);
const FOUR = rational(4n);

/** A value with its exact form when it is rational, and a double for display otherwise. */
export type Value = { approx: number; exact?: Rational };

export type Solution =
  | { kind: 'two'; roots: [Value, Value] }
  | { kind: 'one'; root: Value }
  | { kind: 'complex'; re: Value; im: Value }
  | { kind: 'linear'; root: Value };

export type Analysis = {
  solution: Solution;
  a: Rational;
  b: Rational;
  c: Rational;
  discriminant: Rational;
};

/** A rational as a double, without overflow when its parts are huge. */
export function toNumber(r: Rational): number {
  const direct = Number(r.num) / Number(r.den);
  return Number.isFinite(direct) ? direct : Number(toDecimalString(r, 30));
}

function exact(r: Rational): Value {
  return { approx: toNumber(r), exact: r };
}

/** √r exactly, when numerator and denominator are both perfect squares. */
function sqrtExact(r: Rational): Rational | null {
  const top = exactSqrt(r.num);
  const bottom = exactSqrt(r.den);
  return top === null || bottom === null ? null : rational(top, bottom);
}

/**
 * Solves ax² + bx + c = 0. The coefficients are read as the exact decimals
 * typed, so the sign of the discriminant is never a rounding accident, and
 * rational roots come out exact. Irrational roots use the cancellation-free
 * form of the formula: q = −(b + sign(b)√Δ)/2, x₁ = q/a, x₂ = c/q.
 */
export function solveQuadratic(inputs: Inputs): Analysis {
  if (![inputs.a, inputs.b, inputs.c].every(Number.isFinite)) throw new ToolError(s.enterAll);
  const a = fromNumber(inputs.a);
  const b = fromNumber(inputs.b);
  const c = fromNumber(inputs.c);
  const discriminant = subtract(multiply(b, b), multiply(FOUR, multiply(a, c)));

  if (a.num === 0n) {
    if (b.num === 0n) {
      if (c.num === 0n) throw new ToolError(s.everyX, { detail: s.everyXDetail });
      throw new ToolError(s.noSolution, { detail: s.noSolutionDetail });
    }
    const root = divide(rational(-c.num, c.den), b);
    return { solution: { kind: 'linear', root: exact(root) }, a, b, c, discriminant };
  }

  const twoA = multiply(TWO, a);
  const minusB = rational(-b.num, b.den);
  const sign = compare(discriminant, ZERO);
  if (sign === 0) {
    return { solution: { kind: 'one', root: exact(divide(minusB, twoA)) }, a, b, c, discriminant };
  }
  if (sign < 0) {
    const negated = rational(-discriminant.num, discriminant.den);
    const root = sqrtExact(negated);
    const im = root
      ? exact(divide(root, multiply(TWO, rational(a.num < 0n ? -a.num : a.num, a.den))))
      : { approx: Math.sqrt(toNumber(negated)) / (2 * Math.abs(inputs.a)) };
    return {
      solution: { kind: 'complex', re: exact(divide(minusB, twoA)), im },
      a,
      b,
      c,
      discriminant,
    };
  }
  const root = sqrtExact(discriminant);
  let roots: [Value, Value];
  if (root) {
    roots = [exact(divide(subtract(minusB, root), twoA)), exact(divide(add(minusB, root), twoA))];
  } else {
    const d = Math.sqrt(toNumber(discriminant));
    const q = -0.5 * (inputs.b + (inputs.b >= 0 ? d : -d));
    roots = [{ approx: q / inputs.a }, { approx: inputs.c / q }];
  }
  roots.sort((x, y) => x.approx - y.approx);
  return { solution: { kind: 'two', roots }, a, b, c, discriminant };
}

/** An exact value as a terminating decimal or a fraction; otherwise the rounded double. */
export function show(value: Value): string {
  if (value.exact) {
    const expansion = decimalExpansion(value.exact, 30);
    if (expansion.repeating === '' && !expansion.truncated) return toDecimalString(value.exact, 30);
    return formatFraction(value.exact);
  }
  return formatReal(value.approx);
}

function showRational(r: Rational): string {
  return show(exact(r));
}

/** A coefficient inside a worked step: negatives in brackets. */
function term(r: Rational): string {
  const text = showRational(r);
  return r.num < 0n ? `(${text})` : text;
}

function hint(value: Value): string | undefined {
  if (!value.exact) return s.rounded;
  const text = show(value);
  if (text.includes('/')) return s.approximately(formatReal(value.approx));
  return undefined;
}

function factor(root: Value): string {
  const text = show(root);
  if (root.approx === 0) return 'x';
  return root.approx < 0 ? `(x + ${text.replace(/^-/, '')})` : `(x - ${text})`;
}

export function quadraticReadout(inputs: Inputs): Readout {
  const { solution, a, b, c, discriminant } = solveQuadratic(inputs);
  const stats: ReadoutStat[] = [];
  const steps: ReadoutRow[] = [];
  const sections: ReadoutSection[] = [];
  let summary: string;

  if (solution.kind === 'linear') {
    const x = show(solution.root);
    stats.push({ label: s.root, value: x, hint: hint(solution.root) });
    steps.push({
      label: s.stepLinear,
      value: `x = -${term(c)} / ${term(b)} = ${x}`,
      mono: true,
    });
    sections.push({ kind: 'stats', stats }, { kind: 'rows', title: s.steps, rows: steps });
    sections.push({ kind: 'note', tone: 'info', text: s.linear });
    return { summary: { tone: 'ok', text: s.summaryLinear(x) }, sections };
  }

  const delta = showRational(discriminant);
  steps.push({
    label: s.stepDiscriminant,
    value: `${term(b)}² - 4 × ${term(a)} × ${term(c)} = ${delta}`,
    mono: true,
  });
  const twoA = showRational(multiply(TWO, a));
  const minusB = showRational(rational(-b.num, b.den));

  if (solution.kind === 'two') {
    const [x1, x2] = solution.roots.map(show) as [string, string];
    stats.push(
      { label: s.root1, value: x1, hint: hint(solution.roots[0]) },
      { label: s.root2, value: x2, hint: hint(solution.roots[1]) },
    );
    steps.push({
      label: s.stepFormula,
      value: `x = (${minusB} ± √${delta}) / ${twoA}`,
      mono: true,
    });
    summary = s.summaryTwo(x1, x2);
  } else if (solution.kind === 'one') {
    const x = show(solution.root);
    stats.push({ label: s.root, value: x, hint: hint(solution.root) });
    steps.push({ label: s.stepFormula, value: `x = ${minusB} / ${twoA} = ${x}`, mono: true });
    summary = s.summaryOne(x);
  } else {
    const re = solution.re.approx;
    const im = solution.im.approx;
    const z1 = formatComplex(re, -im);
    const z2 = formatComplex(re, im);
    stats.push({ label: s.roots, value: `${z2}, ${z1}` });
    steps.push({
      label: s.stepComplex,
      value: `x = (${minusB} ± i√${showRational(rational(-discriminant.num, discriminant.den))}) / ${twoA}`,
      mono: true,
    });
    summary = s.summaryComplex(z1, z2);
  }
  stats.push({ label: s.discriminant, value: delta });

  const h = divide(rational(-b.num, b.den), multiply(TWO, a));
  const k = subtract(c, divide(multiply(b, b), multiply(FOUR, a)));
  const vertex = `(${showRational(h)}, ${showRational(k)})`;
  stats.push({ label: s.vertex, value: vertex });

  const properties: ReadoutRow[] = [
    { label: s.axis, value: `x = ${showRational(h)}`, mono: true },
    { label: s.yIntercept, value: `(0, ${showRational(c)})`, mono: true },
    { label: s.opens, value: a.num > 0n ? s.upward : s.downward },
  ];
  const lead =
    a.num === 1n && a.den === 1n ? '' : a.num === -1n && a.den === 1n ? '-' : showRational(a);
  if (solution.kind === 'two') {
    properties.push({
      label: s.factored,
      value: `${lead}${factor(solution.roots[0])}${factor(solution.roots[1])}`,
      mono: true,
    });
  } else if (solution.kind === 'one') {
    const f = factor(solution.root);
    properties.push({
      label: s.factored,
      value: `${lead}${f === 'x' ? 'x²' : `${f}²`}`,
      mono: true,
    });
  }

  sections.push(
    { kind: 'stats', stats },
    {
      kind: 'note',
      tone: 'info',
      text:
        solution.kind === 'two' ? s.twoReal : solution.kind === 'one' ? s.oneReal : s.complexRoots,
    },
    { kind: 'rows', title: s.steps, rows: steps },
    { kind: 'rows', title: s.properties, rows: properties },
  );
  return { summary: { tone: 'ok', text: summary }, sections };
}
