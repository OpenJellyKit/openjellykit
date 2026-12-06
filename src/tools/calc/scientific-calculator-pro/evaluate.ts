import { ToolError } from '@/lib/errors';
import { s } from './strings';

/*
 * A small recursive-descent evaluator written for this calculator. Input is
 * never handed to the JavaScript engine: every character is tokenised here and
 * only the functions in FUNCTIONS can run.
 *
 * Precedence, loosest first:
 *   + −                     left to right
 *   × ÷ mod, implied ×      left to right (2π, 3(4), 2 sin(30))
 *   unary − + √             so −2^2 is −4
 *   ^                       right to left, so 2^3^2 is 2^9
 *   !                       postfix factorial
 */

export const MAX_LENGTH = 500;
const MAX_DEPTH = 200;

export type AngleUnit = 'deg' | 'rad';
export type Registers = { a: number; b: number; c: number; m: number };
export type Context = { angle: AngleUnit; registers: Registers };

type Token =
  | { kind: 'number'; value: number; at: number; text: string }
  | { kind: 'name'; value: string; at: number; text: string }
  | { kind: 'op'; value: string; at: number; text: string };

/** Unicode operators people paste from documents, mapped to the ones the grammar reads. */
const OPERATOR_ALIASES: Record<string, string> = {
  '×': '*',
  '·': '*',
  '⋅': '*',
  '÷': '/',
  '−': '-',
  '–': '-',
};
const OPERATORS = new Set(['+', '-', '*', '/', '^', '!', '(', ')', ',', '√']);

const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/;
const NAME = /^[A-Za-z_][A-Za-z0-9_]*/;

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < input.length) {
    const rest = input.slice(index);
    const char = rest[0] ?? '';
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    const number = NUMBER.exec(rest);
    if (number) {
      tokens.push({ kind: 'number', value: Number(number[0]), at: index, text: number[0] });
      index += number[0].length;
      continue;
    }
    const name = NAME.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', value: name[0].toLowerCase(), at: index, text: name[0] });
      index += name[0].length;
      continue;
    }
    if (char === 'π') {
      tokens.push({ kind: 'name', value: 'pi', at: index, text: char });
      index += 1;
      continue;
    }
    if (rest.startsWith('**')) {
      tokens.push({ kind: 'op', value: '^', at: index, text: '**' });
      index += 2;
      continue;
    }
    const op = OPERATOR_ALIASES[char] ?? char;
    if (OPERATORS.has(op)) {
      tokens.push({ kind: 'op', value: op, at: index, text: char });
      index += 1;
      continue;
    }
    if (char === '%') throw new ToolError(s.percentSign);
    // Report the whole character, even outside the Basic Multilingual Plane.
    const whole = String.fromCodePoint(rest.codePointAt(0) ?? 0);
    throw new ToolError(s.unexpected(whole, index + 1), { detail: s.unexpectedDetail });
  }
  return tokens;
}

/** Fails on NaN and infinities, which mean a domain error or an overflow. */
function checked(value: number, name: string): number {
  if (Number.isNaN(value)) throw new ToolError(s.noRealResult(name));
  if (!Number.isFinite(value)) throw new ToolError(s.tooLarge);
  return value;
}

/**
 * Exact values where floating point would leave noise: sin(180°) is 0, not
 * 1.2e-16. `quarterTurns` is the angle in units of 90°, or null when the angle
 * is not a whole number of them.
 */
function quarterTurns(x: number, angle: AngleUnit): number | null {
  const turns = angle === 'deg' ? x / 90 : x / (Math.PI / 2);
  const whole = Math.round(turns);
  if (Math.abs(whole) > 1e9) return null;
  // Relative to the turn count, so a tiny angle near zero is never mistaken for zero.
  const exact =
    angle === 'deg'
      ? turns === whole
      : Math.abs(turns - whole) <= 8 * Number.EPSILON * Math.abs(whole);
  return exact ? ((whole % 4) + 4) % 4 : null;
}

const toRadians = (x: number, angle: AngleUnit) => (angle === 'deg' ? (x * Math.PI) / 180 : x);
const fromRadians = (x: number, angle: AngleUnit) => (angle === 'deg' ? (x * 180) / Math.PI : x);

function wholeAtLeastZero(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0) throw new ToolError(s.countingWhole(name));
  return value;
}

/** Bits beyond which a count cannot be a finite double. */
const MAX_BITS = 1030;

/** n! / (n − k)!, exactly, as a double. */
export function permutations(n: number, k: number): number {
  wholeAtLeastZero(n, 'nPr');
  wholeAtLeastZero(k, 'nPr');
  if (k > n) return 0;
  let result = BigInt(1);
  for (let i = 0; i < k; i += 1) {
    result *= BigInt(n - i);
    if (result.toString(2).length > MAX_BITS) throw new ToolError(s.tooLarge);
  }
  return checked(Number(result), 'nPr');
}

/** n! / (k! (n − k)!), exactly, as a double. */
export function combinations(n: number, k: number): number {
  wholeAtLeastZero(n, 'nCr');
  wholeAtLeastZero(k, 'nCr');
  if (k > n) return 0;
  const steps = Math.min(k, n - k);
  let result = BigInt(1);
  for (let i = 1; i <= steps; i += 1) {
    // Each partial product is itself a binomial coefficient, so the division is exact.
    result = (result * BigInt(n - steps + i)) / BigInt(i);
    if (result.toString(2).length > MAX_BITS) throw new ToolError(s.tooLarge);
  }
  return checked(Number(result), 'nCr');
}

export function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new ToolError(s.factorialWhole);
  let result = 1;
  for (let i = 2; i <= n; i += 1) result *= i;
  return result;
}

/** Remainder with the sign of the divisor, as in mathematics: −7 mod 3 is 2. */
export function modulo(x: number, y: number): number {
  if (y === 0) throw new ToolError(s.divideByZero);
  const remainder = x % y;
  return remainder !== 0 && remainder < 0 !== y < 0 ? remainder + y : remainder;
}

type Fn = { arity: [number, number]; run: (args: number[], context: Context) => number };

const one = (run: (x: number, context: Context) => number): Fn => ({
  arity: [1, 1],
  run: ([x = 0], context) => run(x, context),
});

function positiveFor(name: string, x: number): number {
  if (x <= 0) throw new ToolError(s.noRealResult(name));
  return x;
}

const FUNCTIONS: Record<string, Fn> = {
  sin: one((x, { angle }) => {
    const quarter = quarterTurns(x, angle);
    if (quarter !== null) return [0, 1, 0, -1][quarter] ?? 0;
    return Math.sin(toRadians(x, angle));
  }),
  cos: one((x, { angle }) => {
    const quarter = quarterTurns(x, angle);
    if (quarter !== null) return [1, 0, -1, 0][quarter] ?? 0;
    return Math.cos(toRadians(x, angle));
  }),
  tan: one((x, { angle }) => {
    const quarter = quarterTurns(x, angle);
    if (quarter === 1 || quarter === 3) throw new ToolError(s.tanUndefined);
    if (quarter !== null) return 0;
    return Math.tan(toRadians(x, angle));
  }),
  asin: one((x, { angle }) => fromRadians(checked(Math.asin(x), 'asin'), angle)),
  acos: one((x, { angle }) => fromRadians(checked(Math.acos(x), 'acos'), angle)),
  atan: one((x, { angle }) => fromRadians(Math.atan(x), angle)),
  sinh: one((x) => checked(Math.sinh(x), 'sinh')),
  cosh: one((x) => checked(Math.cosh(x), 'cosh')),
  tanh: one((x) => Math.tanh(x)),
  asinh: one((x) => Math.asinh(x)),
  acosh: one((x) => checked(Math.acosh(x), 'acosh')),
  atanh: one((x) => {
    if (Math.abs(x) >= 1) throw new ToolError(s.noRealResult('atanh'));
    return Math.atanh(x);
  }),
  sqrt: one((x) => checked(Math.sqrt(x), 'sqrt')),
  cbrt: one((x) => Math.cbrt(x)),
  root: {
    arity: [2, 2],
    run: ([x = 0, n = 0]) => {
      if (n === 0) throw new ToolError(s.rootDegree);
      // An odd whole-number root of a negative number is real: root(−8, 3) is −2.
      if (x < 0 && Number.isInteger(n) && Math.abs(n) % 2 === 1) return -((-x) ** (1 / n));
      return checked(x ** (1 / n), 'root');
    },
  },
  ln: one((x) => Math.log(positiveFor('ln', x))),
  log: {
    arity: [1, 2],
    run: ([x = 0, base]) => {
      positiveFor('log', x);
      if (base === undefined) return Math.log10(x);
      if (base <= 0 || base === 1) throw new ToolError(s.logBase);
      return Math.log(x) / Math.log(base);
    },
  },
  log2: one((x) => Math.log2(positiveFor('log2', x))),
  exp: one((x) => checked(Math.exp(x), 'exp')),
  abs: one((x) => Math.abs(x)),
  floor: one((x) => Math.floor(x)),
  ceil: one((x) => Math.ceil(x)),
  round: one((x) => Math.round(x)),
  ncr: { arity: [2, 2], run: ([n = 0, k = 0]) => combinations(n, k) },
  npr: { arity: [2, 2], run: ([n = 0, k = 0]) => permutations(n, k) },
};

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
  tau: 2 * Math.PI,
  phi: (1 + Math.sqrt(5)) / 2,
};

const REGISTERS = new Set(['a', 'b', 'c', 'm']);

function arityText(arity: [number, number]): string {
  if (arity[0] === 2) return s.twoValues;
  return arity[1] === 2 ? s.oneOrTwoValues : s.oneValue;
}

class Parser {
  private index = 0;
  private depth = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly context: Context,
  ) {}

  private peek(): Token | undefined {
    return this.tokens[this.index];
  }

  private isOp(value: string, token = this.peek()): boolean {
    return token?.kind === 'op' && token.value === value;
  }

  private fail(token: Token | undefined): never {
    if (!token) throw new ToolError(s.incomplete);
    throw new ToolError(s.unexpected(token.text, token.at + 1), { detail: s.unexpectedDetail });
  }

  parse(): number {
    const value = this.additive();
    const extra = this.peek();
    if (extra) this.fail(extra);
    return value;
  }

  private additive(): number {
    let value = this.term();
    for (;;) {
      if (this.isOp('+')) {
        this.index += 1;
        value = checked(value + this.term(), '+');
      } else if (this.isOp('-')) {
        this.index += 1;
        value = checked(value - this.term(), '−');
      } else {
        return value;
      }
    }
  }

  /** Whether the next token can start a factor written straight after another: 2π, 3(4). */
  private impliesMultiplication(): boolean {
    const token = this.peek();
    if (!token) return false;
    if (token.kind === 'name') return token.value !== 'mod';
    return this.isOp('(') || this.isOp('√');
  }

  private term(): number {
    let value = this.unary();
    for (;;) {
      const token = this.peek();
      if (this.isOp('*')) {
        this.index += 1;
        value = checked(value * this.unary(), '×');
      } else if (this.isOp('/')) {
        this.index += 1;
        const divisor = this.unary();
        if (divisor === 0) throw new ToolError(s.divideByZero);
        value = checked(value / divisor, '÷');
      } else if (token?.kind === 'name' && token.value === 'mod') {
        this.index += 1;
        value = modulo(value, this.unary());
      } else if (this.impliesMultiplication()) {
        value = checked(value * this.unary(), '×');
      } else {
        return value;
      }
    }
  }

  private unary(): number {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new ToolError(s.tooDeep);
    try {
      if (this.isOp('-')) {
        this.index += 1;
        return -this.unary();
      }
      if (this.isOp('+')) {
        this.index += 1;
        return this.unary();
      }
      if (this.isOp('√')) {
        this.index += 1;
        return checked(Math.sqrt(this.unary()), '√');
      }
      return this.power();
    } finally {
      this.depth -= 1;
    }
  }

  private power(): number {
    const base = this.postfix();
    if (!this.isOp('^')) return base;
    this.index += 1;
    const exponent = this.unary();
    if (base === 0 && exponent < 0) throw new ToolError(s.divideByZero);
    return checked(base ** exponent, '^');
  }

  private postfix(): number {
    let value = this.primary();
    while (this.isOp('!')) {
      this.index += 1;
      value = factorial(value);
    }
    return value;
  }

  private primary(): number {
    const token = this.peek();
    if (!token) this.fail(token);
    if (token.kind === 'number') {
      this.index += 1;
      return checked(token.value, token.text);
    }
    if (this.isOp('(')) {
      this.index += 1;
      // Depth is counted in unary(), which every bracketed expression passes through.
      const value = this.additive();
      if (!this.isOp(')')) {
        if (!this.peek()) throw new ToolError(s.missingClose);
        this.fail(this.peek());
      }
      this.index += 1;
      return value;
    }
    if (token.kind === 'name') return this.name(token);
    return this.fail(token);
  }

  private name(token: Token & { kind: 'name' }): number {
    this.index += 1;
    const fn = Object.hasOwn(FUNCTIONS, token.value) ? FUNCTIONS[token.value] : undefined;
    if (fn) {
      if (!this.isOp('(')) throw new ToolError(s.needsBrackets(token.text));
      this.index += 1;
      const args: number[] = [];
      if (!this.isOp(')')) {
        args.push(this.additive());
        while (this.isOp(',')) {
          this.index += 1;
          args.push(this.additive());
        }
      }
      if (!this.isOp(')')) {
        if (!this.peek()) throw new ToolError(s.missingClose);
        this.fail(this.peek());
      }
      this.index += 1;
      if (args.length < fn.arity[0] || args.length > fn.arity[1]) {
        throw new ToolError(s.argumentCount(token.text, arityText(fn.arity)));
      }
      return checked(fn.run(args, this.context), token.text);
    }
    if (Object.hasOwn(CONSTANTS, token.value)) return CONSTANTS[token.value] ?? 0;
    if (REGISTERS.has(token.value)) {
      const key = token.value as keyof Registers;
      return checked(this.context.registers[key], token.text);
    }
    throw new ToolError(s.unknownName(token.text));
  }
}

/** The value of an expression. Throws ToolError with a message for anything it cannot read. */
export function evaluate(expression: string, context: Context): number {
  if ([...expression].length > MAX_LENGTH) throw new ToolError(s.tooLong(MAX_LENGTH));
  const tokens = tokenize(expression);
  if (tokens.length === 0) throw new ToolError(s.incomplete);
  const value = new Parser(tokens, context).parse();
  // −0 reads as a mistake on a calculator.
  return Object.is(value, -0) ? 0 : value;
}

/** Below this a whole number is shown with every digit; above it, 12 significant digits. */
const FULL_INTEGER_LIMIT = 1e15;
const SIGNIFICANT = 12;

/**
 * A result as a calculator shows it: 12 significant digits, which hides binary
 * noise (0.1 + 0.2 shows 0.3), and plain JavaScript number syntax, so the text
 * can be typed back in.
 */
export function display(value: number): string {
  if (!Number.isFinite(value)) return '–';
  if (Number.isInteger(value) && Math.abs(value) < FULL_INTEGER_LIMIT) return String(value);
  const rounded = Number(value.toPrecision(SIGNIFICANT));
  const magnitude = Math.abs(rounded);
  if (magnitude !== 0 && (magnitude >= FULL_INTEGER_LIMIT || magnitude < 1e-9)) {
    return rounded.toExponential().replace('e+', 'e');
  }
  return String(rounded);
}
