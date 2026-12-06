import { add, divide, parseRational, rational, subtract, type Rational } from '@/engines/rational';
import {
  formatEntry,
  formatMatrix,
  negate,
  parseMatrix,
  rref,
  type Matrix,
  type NumberStyle,
  type RowStep,
} from '@/engines/rational-matrix';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, ReadoutStat } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_EQUATIONS = 10;
export const MAX_UNKNOWNS = 10;
/** Decimal places shown in decimal style. */
export const PLACES = 6;
const MAX_DIGITS = 15;

const ZERO = rational(0n);
const ONE = rational(1n);

/** A system as an augmented matrix [A | b] with a name for each column of A. */
export type System = { names: string[]; augmented: Matrix };

const NUMBER = String.raw`(\d+(?:\.\d*)?|\.\d+)`;
const TERM = new RegExp(
  `^${NUMBER}?(?:/${NUMBER})?([\\p{L}][\\p{L}\\p{N}_]*)?(?:/${NUMBER})?$`,
  'u',
);

type Side = { coefficients: Map<string, Rational>; constant: Rational };

function number(text: string, line: number): Rational {
  if (text.replace(/^0+|\./g, '').length > MAX_DIGITS) throw new ToolError(s.numberTooLong(line));
  return parseRational(text);
}

const COEFFICIENT = new RegExp(`^${NUMBER}(?:/${NUMBER})?$`);

/**
 * A term with its spaces and multiplication signs taken out, or undefined when
 * taking them out would change its meaning: only a number times an unknown
 * may be split ("2 x", "3/4 * y"). Gluing anything else would read "x * 2" as
 * an unknown named x2, or "x y" as one named xy.
 */
function joinFactors(body: string): string | undefined {
  const factors = body
    .replace(/\s*\/\s*/g, '/')
    .split(/\s*[*·×⋅]\s*|\s+/)
    .filter((factor) => factor !== '');
  if (factors.length <= 1) return factors[0] ?? '';
  const [coefficient = '', unknown = ''] = factors;
  if (factors.length > 2 || !COEFFICIENT.test(coefficient) || !/^\p{L}/u.test(unknown)) {
    return undefined;
  }
  return coefficient + unknown;
}

function readSide(text: string, line: number, order: string[]): Side {
  const trimmed = text.trim();
  if (trimmed.replace(/[\s*·×⋅]/g, '') === '') throw new ToolError(s.emptySide(line));
  const side: Side = { coefficients: new Map(), constant: ZERO };
  for (const raw of trimmed.replace(/(?!^)([+-])/g, '\u0000$1').split('\u0000')) {
    const piece = raw.trim().replace(/\s+/g, ' ');
    const negative = piece.startsWith('-');
    const bad = () =>
      new ToolError(s.badTerm(line, piece.length > 24 ? `${piece.slice(0, 24)}…` : piece), {
        detail: s.termForms,
      });
    const body = joinFactors(raw.trim().replace(/^[+-]/, ''));
    if (body === undefined) throw bad();
    const match = TERM.exec(body);
    if (body === '' || !match) throw bad();
    const [, top, bottom, name, after] = match;
    if ((bottom !== undefined && top === undefined) || (top === undefined && name === undefined)) {
      throw bad();
    }
    if (after !== undefined && name === undefined) throw bad();
    let value = top === undefined ? ONE : number(top, line);
    for (const divisor of [bottom, after]) {
      if (divisor === undefined) continue;
      const d = number(divisor, line);
      if (d.num === 0n) throw bad();
      value = divide(value, d);
    }
    if (negative) value = negate(value);
    if (name === undefined) {
      side.constant = add(side.constant, value);
    } else {
      if (!order.includes(name)) {
        if (order.length >= MAX_UNKNOWNS) throw new ToolError(s.tooManyUnknowns(MAX_UNKNOWNS));
        order.push(name);
      }
      side.coefficients.set(name, add(side.coefficients.get(name) ?? ZERO, value));
    }
  }
  return side;
}

/**
 * Reads equations such as "2x + 3y = 7", one per line (or separated by
 * semicolons). Terms may sit on either side; the unknowns are named by the
 * letters used, sorted (x2 before x10).
 */
export function parseEquations(text: string): System {
  const lines = text
    .replace(/[−‒–]/g, '-')
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) throw new ToolError(s.noEquations);
  if (lines.length > MAX_EQUATIONS) throw new ToolError(s.tooManyEquations(MAX_EQUATIONS));
  const order: string[] = [];
  const sides = lines.map((line, i) => {
    const parts = line.split('=');
    if (parts.length !== 2) throw new ToolError(s.equals(i + 1));
    return {
      left: readSide(parts[0] ?? '', i + 1, order),
      right: readSide(parts[1] ?? '', i + 1, order),
    };
  });
  if (order.length === 0) throw new ToolError(s.noUnknowns);
  order.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const augmented = sides.map(({ left, right }) => [
    ...order.map((name) =>
      subtract(left.coefficients.get(name) ?? ZERO, right.coefficients.get(name) ?? ZERO),
    ),
    subtract(right.constant, left.constant),
  ]);
  return { names: order, augmented };
}

const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';

/** x₁, x₂, … x₁₀ */
export function unknownName(index: number): string {
  return `x${String(index)
    .split('')
    .map((d) => SUBSCRIPTS[Number(d)] ?? d)
    .join('')}`;
}

/** Reads an augmented matrix [A | b]: the last column is the right-hand side. */
export function parseAugmented(text: string): System {
  let augmented: Matrix;
  try {
    augmented = parseMatrix(text, MAX_UNKNOWNS + 1);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(s.inMatrix, { detail: error.message });
  }
  if (augmented.length > MAX_EQUATIONS) throw new ToolError(s.tooManyEquations(MAX_EQUATIONS));
  const columns = augmented[0]?.length ?? 0;
  if (columns < 2) throw new ToolError(s.matrixTooNarrow);
  return {
    names: Array.from({ length: columns - 1 }, (_, i) => unknownName(i + 1)),
    augmented,
  };
}

export type Solution =
  | { kind: 'unique'; values: Rational[] }
  /** For each unknown: its constant part and its coefficient on each free unknown. */
  | { kind: 'infinite'; free: number[]; constant: Rational[]; dependence: Rational[][] }
  | { kind: 'none'; row: Rational[] };

export type Solved = {
  solution: Solution;
  reduced: Matrix;
  steps: RowStep[];
  rankA: number;
  rankAugmented: number;
};

export function solveSystem(system: System): Solved {
  const n = system.names.length;
  const { matrix, pivots, steps } = rref(system.augmented, { columns: n, record: true });
  const rankA = pivots.length;
  const contradiction = matrix.find(
    (row) => row.slice(0, n).every((x) => x.num === 0n) && (row[n] ?? ZERO).num !== 0n,
  );
  const base = { reduced: matrix, steps, rankA };
  if (contradiction) {
    return { ...base, rankAugmented: rankA + 1, solution: { kind: 'none', row: contradiction } };
  }
  if (rankA === n) {
    const values = Array.from({ length: n }, () => ZERO);
    pivots.forEach((column, row) => {
      values[column] = matrix[row]?.[n] ?? ZERO;
    });
    return { ...base, rankAugmented: rankA, solution: { kind: 'unique', values } };
  }
  const free = Array.from({ length: n }, (_, j) => j).filter((j) => !pivots.includes(j));
  const constant = Array.from({ length: n }, () => ZERO);
  const dependence = Array.from({ length: n }, (_, j) => free.map((f) => (f === j ? ONE : ZERO)));
  pivots.forEach((column, row) => {
    const r = matrix[row] ?? [];
    constant[column] = r[n] ?? ZERO;
    dependence[column] = free.map((f) => negate(r[f] ?? ZERO));
  });
  return {
    ...base,
    rankAugmented: rankA,
    solution: { kind: 'infinite', free, constant, dependence },
  };
}

/** "3 - 2z + w/2" style expression of a constant plus multiples of free unknowns. */
export function expression(
  constant: Rational,
  coefficients: Rational[],
  names: string[],
  style: NumberStyle,
): string {
  const parts: string[] = [];
  if (constant.num !== 0n) parts.push(formatEntry(constant, style, PLACES));
  coefficients.forEach((c, i) => {
    if (c.num === 0n) return;
    const negative = c.num < 0n;
    const magnitude = negative ? negate(c) : c;
    const isOne = magnitude.num === 1n && magnitude.den === 1n;
    const term = `${isOne ? '' : formatEntry(magnitude, style, PLACES)}${names[i] ?? ''}`;
    if (parts.length === 0) parts.push(negative ? `-${term}` : term);
    else parts.push(`${negative ? '-' : '+'} ${term}`);
  });
  return parts.length === 0 ? '0' : parts.join(' ');
}

function describeStep(step: RowStep, style: NumberStyle): string {
  const show = (r: Rational) => formatEntry(r, style, PLACES);
  if (step.kind === 'swap') return s.stepSwap(step.a + 1, step.b + 1);
  if (step.kind === 'scale') return s.stepScale(step.row + 1, show(step.factor));
  const negative = step.factor.num < 0n;
  const magnitude = negative ? negate(step.factor) : step.factor;
  const isOne = magnitude.num === 1n && magnitude.den === 1n;
  const target = step.target + 1;
  const source = step.source + 1;
  if (isOne) return negative ? s.stepSubtractRow(target, source) : s.stepAddRow(target, source);
  return negative
    ? s.stepSubtract(target, show(magnitude), source)
    : s.stepAdd(target, show(magnitude), source);
}

export function stepsText(system: System, steps: RowStep[], style: NumberStyle): string {
  const n = system.names.length;
  const draw = (m: Matrix) => formatMatrix(m, style, { places: PLACES, bar: n });
  const blocks = [`${s.start}\n${draw(system.augmented)}`];
  for (const step of steps) blocks.push(`${describeStep(step, style)}\n${draw(step.matrix)}`);
  if (steps.length === 0) blocks.push(s.noSteps);
  return blocks.join('\n\n');
}

export function solveReadout(inputs: Inputs): Readout {
  const style: NumberStyle = inputs.style;
  const system =
    inputs.mode === 'matrix' ? parseAugmented(inputs.matrix) : parseEquations(inputs.equations);
  const { names } = system;
  const { solution, reduced, steps, rankA, rankAugmented } = solveSystem(system);
  const show = (r: Rational) => formatEntry(r, style, PLACES);
  const sections: ReadoutSection[] = [];
  let summary: { tone: 'ok' | 'warn'; text: string };

  if (solution.kind === 'unique') {
    const stats: ReadoutStat[] = solution.values.map((value, i) => ({
      label: names[i] ?? '',
      value: show(value),
      hint:
        style === 'fraction' && value.den !== 1n
          ? formatEntry(value, 'decimal', PLACES)
          : undefined,
    }));
    sections.push({ kind: 'stats', stats });
    const list = solution.values.map((value, i) => `${names[i] ?? ''} = ${show(value)}`).join(', ');
    summary = { tone: 'ok', text: s.summaryUnique(list) };
  } else if (solution.kind === 'infinite') {
    const freeNames = solution.free.map((f) => names[f] ?? '');
    const rows: ReadoutRow[] = names.map((name, j) => ({
      label: name,
      value: solution.free.includes(j)
        ? s.freeValue
        : expression(solution.constant[j] ?? ZERO, solution.dependence[j] ?? [], freeNames, style),
      mono: !solution.free.includes(j),
    }));
    sections.push(
      { kind: 'rows', title: s.general, rows },
      { kind: 'note', tone: 'info', text: s.generalNote },
    );
    summary = { tone: 'ok', text: s.summaryInfinite(solution.free.length) };
  } else {
    const row = formatMatrix([solution.row], style, { places: PLACES, bar: names.length });
    sections.push({ kind: 'note', tone: 'warn', text: s.contradiction(row) });
    summary = { tone: 'warn', text: s.summaryNone };
  }

  sections.push(
    {
      kind: 'stats',
      stats: [
        { label: s.unknowns, value: String(names.length) },
        { label: s.rankCoefficients, value: String(rankA) },
        { label: s.rankAugmented, value: String(rankAugmented) },
      ],
    },
    { kind: 'code', title: s.steps, text: stepsText(system, steps, style) },
    {
      kind: 'code',
      title: s.reduced,
      text: formatMatrix(reduced, style, { places: PLACES, bar: names.length }),
    },
  );
  if (style === 'decimal')
    sections.push({ kind: 'note', tone: 'info', text: s.roundedNote(PLACES) });
  return { summary, sections };
}
