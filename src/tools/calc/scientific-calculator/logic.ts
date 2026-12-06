import type { Complex } from 'mathjs';
import { formatComplex, formatReal } from '@/engines/number-display';
import { isToolError, ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { AngleUnit } from './options';
import { s } from './strings';

export const MAX_LENGTH = 300;
/** Significant digits shown, as on a desk calculator: enough to hide binary noise. */
export const DIGITS = 12;

/** A result as plain data, so it can cross from the worker and come back as `ans`. */
export type Answer = { re: number; im: number };

export type Evaluation = { text: string; answer: Answer; complex: boolean };

type Value = number | Complex;

/** The parts of a mathjs syntax tree this calculator reads. Anything else is refused. */
type Node = {
  type: string;
  value?: unknown;
  name?: string;
  fn?: unknown;
  args?: Node[];
  content?: Node;
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: 2 * Math.PI,
  phi: (1 + Math.sqrt(5)) / 2,
};

/** Function names a person may type, with how many values each takes. */
const ARITY: Record<string, [number, number]> = {
  sin: [1, 1],
  cos: [1, 1],
  tan: [1, 1],
  asin: [1, 1],
  acos: [1, 1],
  atan: [1, 1],
  sinh: [1, 1],
  cosh: [1, 1],
  tanh: [1, 1],
  sqrt: [1, 1],
  cbrt: [1, 1],
  root: [2, 2],
  abs: [1, 1],
  exp: [1, 1],
  ln: [1, 1],
  log: [1, 2],
  log2: [1, 1],
  log10: [1, 1],
  floor: [1, 1],
  ceil: [1, 1],
  round: [1, 2],
  mod: [2, 2],
  factorial: [1, 1],
};

const OPERATORS = new Set([
  'add',
  'subtract',
  'multiply',
  'divide',
  'pow',
  'unaryMinus',
  'unaryPlus',
  'factorial',
  'mod',
]);

const loadMath = lazyLib(() => import('mathjs'));
type MathModule = Awaited<ReturnType<typeof loadMath>>;

/**
 * Typing and pasting may use the printed symbols; the parser wants ASCII.
 * A root sign before a bare number or constant applies to it alone: √2π is √(2)·π.
 */
export function normalise(text: string): string {
  return text
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/√\s*([\d.]+|pi(?![a-z(])|e(?![a-z(]))/g, 'sqrt($1)')
    .replace(/∛\s*([\d.]+|pi(?![a-z(])|e(?![a-z(]))/g, 'cbrt($1)')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt');
}

const DEG = Math.PI / 180;

/** sin in degrees, exact at the angles people check by hand. */
export function sinDegrees(x: number): number {
  const r = ((x % 360) + 360) % 360;
  if (r === 0 || r === 180) return 0;
  if (r === 90) return 1;
  if (r === 270) return -1;
  if (r === 30 || r === 150) return 0.5;
  if (r === 210 || r === 330) return -0.5;
  return Math.sin(x * DEG);
}

export function cosDegrees(x: number): number {
  return sinDegrees(x + 90);
}

export function tanDegrees(x: number): number {
  const r = ((x % 180) + 180) % 180;
  if (r === 90) throw new ToolError(s.tanUndefined);
  if (r === 0) return 0;
  if (r === 45) return 1;
  if (r === 135) return -1;
  return Math.tan(x * DEG);
}

/**
 * Whether x^p is real for a negative x: when p is a fraction with an odd
 * denominator, as calculators treat (−8)^(1/3) = −2. Returns the sign of the
 * real result, or 0 when there is none.
 */
export function realPowerSign(p: number): -1 | 0 | 1 {
  for (let q = 1; q < 100; q += 2) {
    const top = p * q;
    if (Math.abs(top - Math.round(top)) < 1e-9) return Math.abs(Math.round(top)) % 2 === 1 ? -1 : 1;
  }
  return 0;
}

class Evaluator {
  constructor(
    private readonly math: MathModule,
    private readonly angle: AngleUnit,
    private readonly ans: Answer | null,
  ) {}

  private isReal(value: Value): value is number {
    return typeof value === 'number';
  }

  /** A real number, or the error given when the value has an imaginary part. */
  private real(value: Value, refuse: () => ToolError): number {
    if (this.isReal(value)) return value;
    if (value.im === 0) return value.re;
    throw refuse();
  }

  private degreesOnly = () => new ToolError(s.complexDegrees, { detail: s.complexDegreesDetail });

  private settle(result: unknown): Value {
    if (typeof result === 'number') return result;
    if (this.math.isComplex(result)) return result as Complex;
    throw new ToolError(s.notAllowed, { detail: s.notAllowedDetail });
  }

  private call(name: string, ...args: Value[]): Value {
    const fn = (this.math as unknown as Record<string, (...values: Value[]) => unknown>)[name];
    if (!fn) throw new ToolError(s.unknownName(name));
    return this.settle(fn(...args));
  }

  evaluate(node: Node): Value {
    switch (node.type) {
      case 'ConstantNode':
        if (typeof node.value !== 'number') {
          throw new ToolError(s.notAllowed, { detail: s.notAllowedDetail });
        }
        return node.value;
      case 'ParenthesisNode':
        if (!node.content) throw new ToolError(s.syntax);
        return this.evaluate(node.content);
      case 'SymbolNode':
        return this.symbol(node.name ?? '');
      case 'OperatorNode':
        return this.operator(
          String(node.fn),
          (node.args ?? []).map((arg) => this.evaluate(arg)),
        );
      case 'FunctionNode': {
        const fn = node.fn as Node | undefined;
        if (!fn || fn.type !== 'SymbolNode' || !fn.name) {
          throw new ToolError(s.notAllowed, { detail: s.notAllowedDetail });
        }
        const name = fn.name;
        const arity = ARITY[name];
        if (!arity) throw new ToolError(s.unknownName(name), { detail: s.unknownNameDetail });
        const args = node.args ?? [];
        if (args.length < arity[0] || args.length > arity[1]) throw new ToolError(s.arity(name));
        return this.func(
          name,
          args.map((arg) => this.evaluate(arg)),
        );
      }
      default:
        throw new ToolError(s.notAllowed, { detail: s.notAllowedDetail });
    }
  }

  private symbol(name: string): Value {
    if (name === 'ans') {
      if (!this.ans) throw new ToolError(s.noAns);
      return this.ans.im === 0 ? this.ans.re : this.math.complex(this.ans.re, this.ans.im);
    }
    if (name === 'i') return this.math.complex(0, 1);
    const constant = CONSTANTS[name];
    if (constant !== undefined) return constant;
    if (ARITY[name]) throw new ToolError(s.needsBrackets(name));
    throw new ToolError(s.unknownName(name), { detail: s.unknownNameDetail });
  }

  private operator(fn: string, args: Value[]): Value {
    if (!OPERATORS.has(fn)) throw new ToolError(s.notAllowed, { detail: s.notAllowedDetail });
    if (fn === 'factorial') return this.factorial(args[0] ?? 0);
    if (fn === 'divide') {
      const divisor = args[1] ?? 1;
      if (divisor === 0 || (!this.isReal(divisor) && divisor.re === 0 && divisor.im === 0)) {
        throw new ToolError(s.divideByZero);
      }
    }
    if (fn === 'pow') {
      const [base = 0, exponent = 1] = args;
      if (this.isReal(base) && this.isReal(exponent) && base < 0 && !Number.isInteger(exponent)) {
        const sign = realPowerSign(exponent);
        if (sign !== 0) return sign * Math.abs(base) ** exponent;
      }
    }
    return this.call(fn, ...args);
  }

  private factorial(value: Value): Value {
    const n = this.real(value, () => new ToolError(s.factorialDomain));
    if (n < 0 || !Number.isInteger(n)) throw new ToolError(s.factorialDomain);
    return this.call('factorial', n);
  }

  private func(name: string, args: Value[]): Value {
    const [x = 0, y = 0] = args;
    const degrees = this.angle === 'deg';
    switch (name) {
      case 'sin':
        return degrees ? sinDegrees(this.real(x, this.degreesOnly)) : this.call('sin', x);
      case 'cos':
        return degrees ? cosDegrees(this.real(x, this.degreesOnly)) : this.call('cos', x);
      case 'tan':
        return degrees ? tanDegrees(this.real(x, this.degreesOnly)) : this.call('tan', x);
      case 'asin':
      case 'acos': {
        if (!degrees) return this.call(name, x);
        const v = this.real(x, this.degreesOnly);
        if (v < -1 || v > 1) throw new ToolError(s.domain(name), { detail: s.domainDetail });
        return (name === 'asin' ? Math.asin(v) : Math.acos(v)) / DEG;
      }
      case 'atan':
        return degrees ? Math.atan(this.real(x, this.degreesOnly)) / DEG : this.call('atan', x);
      case 'ln':
        return this.call('log', x);
      case 'log':
        return args.length === 2 ? this.call('log', x, y) : this.call('log10', x);
      case 'root':
        // nthRoot refuses an even root of a negative; give the principal complex root, as sqrt does.
        if (this.isReal(x) && this.isReal(y) && x < 0 && Number.isInteger(y) && y % 2 === 0) {
          return this.call('pow', this.math.complex(x, 0), 1 / y);
        }
        return this.call('nthRoot', x, y);
      case 'factorial':
        return this.factorial(x);
      default:
        return this.call(name, ...args);
    }
  }
}

function toAnswer(value: Value): Answer {
  return typeof value === 'number' ? { re: value, im: 0 } : { re: value.re, im: value.im };
}

/** Parts that are only rounding noise next to the other part are dropped: sqrt(-4) is 2i. */
function clean({ re, im }: Answer): Answer {
  const scale = Math.max(Math.abs(re), Math.abs(im));
  const noise = scale * 1e-14;
  return { re: Math.abs(re) < noise ? 0 : re, im: Math.abs(im) < noise ? 0 : im };
}

/**
 * Evaluates what the person typed. Nothing is ever run as code: mathjs only
 * parses the text into a tree, and this module walks that tree itself,
 * allowing numbers, the listed constants and functions, arithmetic operators
 * and brackets, and refusing everything else (assignments, units, matrices,
 * strings, property access).
 */
export async function evaluateExpression(
  text: string,
  angle: AngleUnit,
  ans: Answer | null,
): Promise<Evaluation> {
  const source = normalise(text).trim();
  if (source.length > MAX_LENGTH) throw new ToolError(s.tooLong(MAX_LENGTH));
  if (source === '') throw new ToolError(s.syntax);
  const math = await loadMath();
  let tree: Node;
  try {
    tree = math.parse(source) as unknown as Node;
  } catch (error) {
    const position = (error as { char?: unknown }).char;
    throw new ToolError(s.syntax, {
      detail: typeof position === 'number' ? s.syntaxAt(position) : undefined,
    });
  }
  let value: Value;
  try {
    value = new Evaluator(math, angle, ans).evaluate(tree);
  } catch (error) {
    if (isToolError(error)) throw error;
    throw new ToolError(s.cannotEvaluate, { detail: s.cannotEvaluateDetail });
  }
  const answer = clean(toAnswer(value));
  if (Number.isNaN(answer.re) || Number.isNaN(answer.im)) {
    throw new ToolError(s.undefinedResult, { detail: s.undefinedDetail });
  }
  if (!Number.isFinite(answer.re) || !Number.isFinite(answer.im)) {
    throw new ToolError(s.overflow, { detail: s.overflowDetail });
  }
  const complex = answer.im !== 0;
  return {
    text: complex ? formatComplex(answer.re, answer.im, DIGITS) : formatReal(answer.re, DIGITS),
    answer,
    complex,
  };
}
