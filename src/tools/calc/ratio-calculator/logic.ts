import { ToolError } from '@/lib/errors';
import type { FieldValues } from '@/lib/fields';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { fields } from './options';
import { s } from './strings';

export type Inputs = FieldValues<typeof fields>;
type Term = 'a' | 'b' | 'c' | 'd';

/** An exact fraction with a positive denominator, always in lowest terms. */
export type Rational = { num: bigint; den: bigint };

const MAX_DECIMALS = 10;
const MAX_WHOLE_DIGITS = 15;

function abs(n: bigint): bigint {
  return n < 0n ? -n : n;
}

export function gcd(x: bigint, y: bigint): bigint {
  let a = abs(x);
  let b = abs(y);
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function reduce(num: bigint, den: bigint): Rational {
  const sign = den < 0n ? -1n : 1n;
  const divisor = gcd(num, den) || 1n;
  return { num: (sign * num) / divisor, den: (sign * den) / divisor };
}

/**
 * The exact value of a number as it was typed. A typed 0.1 is one tenth, not
 * the binary float nearest to it, so 0.1 : 0.3 simplifies to 1 : 3.
 */
export function toRational(value: number): Rational {
  if (!Number.isFinite(value)) throw new ToolError(s.enterAll);
  // JavaScript writes numbers under 1e-6 with an exponent ("2.5e-7"); spell those out exactly.
  const written = String(value).replace(
    /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/,
    (_, sign: string, digit: string, rest: string | undefined, exponent: string) =>
      `${sign}0.${'0'.repeat(Number(exponent) - 1)}${digit}${rest ?? ''}`,
  );
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(written);
  const whole = match?.[2] ?? '';
  const fraction = match?.[3] ?? '';
  if (!match || whole.length > MAX_WHOLE_DIGITS || fraction.length > MAX_DECIMALS) {
    throw new ToolError(s.tooPrecise);
  }
  const num = BigInt(`${match[1] ?? ''}${whole}${fraction}`);
  return reduce(num, 10n ** BigInt(fraction.length));
}

function multiply(x: Rational, y: Rational): Rational {
  return reduce(x.num * y.num, x.den * y.den);
}

function divide(x: Rational, y: Rational): Rational {
  return reduce(x.num * y.den, x.den * y.num);
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Writes a fraction as a decimal rounded half away from zero to `places` places. */
export function formatRational(value: Rational, places = MAX_DECIMALS): string {
  const scale = 10n ** BigInt(places);
  const scaled = (abs(value.num) * scale * 2n + value.den) / (value.den * 2n);
  const whole = scaled / scale;
  const fraction = (scaled % scale).toString().padStart(places, '0').replace(/0+$/, '');
  const sign = value.num < 0n && scaled !== 0n ? '-' : '';
  return `${sign}${group(whole.toString())}${fraction ? `.${fraction}` : ''}`;
}

function isExactIn(value: Rational, places: number): boolean {
  return (value.num * 10n ** BigInt(places)) % value.den === 0n;
}

export function simplifyRatio(a: number, b: number): [bigint, bigint] {
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new ToolError(s.enterAll);
  if (a <= 0 || b <= 0) throw new ToolError(s.positive);
  const x = toRational(a);
  const y = toRational(b);
  // Bring both to a common denominator, then divide out what they share.
  const left = x.num * y.den;
  const right = y.num * x.den;
  const divisor = gcd(left, right);
  return [left / divisor, right / divisor];
}

const DIVISOR: Record<Term, Term> = { a: 'd', b: 'c', c: 'b', d: 'a' };
const FACTORS: Record<Term, [Term, Term]> = {
  a: ['b', 'c'],
  b: ['a', 'd'],
  c: ['a', 'd'],
  d: ['b', 'c'],
};
const LABEL: Record<Term, string> = { a: s.a, b: s.b, c: s.c, d: s.d };

/** Solves A : B = C : D for the unknown term: A × D = B × C. */
export function solveProportion(
  terms: Record<Term, number>,
  missing: Term,
): { value: Rational; factors: [Term, Term]; divisor: Term } {
  const known = (term: Term): Rational => toRational(terms[term]);
  const [first, second] = FACTORS[missing];
  const divisor = DIVISOR[missing];
  for (const term of [first, second, divisor]) {
    if (!Number.isFinite(terms[term])) throw new ToolError(s.enterAll);
  }
  const by = known(divisor);
  if (by.num === 0n) throw new ToolError(s.divideByZero(LABEL[divisor]));
  return {
    value: divide(multiply(known(first), known(second)), by),
    factors: [first, second],
    divisor,
  };
}

function simplifyReadout(inputs: Inputs): Readout {
  const [left, right] = simplifyRatio(inputs.a, inputs.b);
  const whole = (n: bigint) => group(n.toString());
  const total = left + right;
  const shareA = reduce(left * 100n, total);
  const shareB = reduce(right * 100n, total);
  return {
    sections: [
      {
        kind: 'stats',
        stats: [{ label: s.simplest, value: s.pair(whole(left), whole(right)) }],
      },
      {
        kind: 'rows',
        title: s.ratio,
        rows: [
          {
            label: s.simplest,
            value: s.pair(whole(left), whole(right)),
            mono: true,
            copy: true,
          },
          {
            label: s.oneToN,
            value: s.pair('1', formatRational(reduce(right, left), 4)),
            mono: true,
            copy: true,
          },
          {
            label: s.nToOne,
            value: s.pair(formatRational(reduce(left, right), 4), '1'),
            mono: true,
            copy: true,
          },
        ],
      },
      {
        kind: 'rows',
        title: s.shares,
        rows: [
          { label: s.shareOf(s.a), value: s.percent(formatRational(shareA, 2)), mono: true },
          { label: s.shareOf(s.b), value: s.percent(formatRational(shareB, 2)), mono: true },
        ],
      },
    ],
  };
}

function solveReadout(inputs: Inputs): Readout {
  const missing = inputs.missing;
  const { value, factors, divisor } = solveProportion(inputs, missing);
  const answer = formatRational(value);
  const shown = (term: Term) =>
    term === missing ? answer : formatRational(toRational(inputs[term]));
  const exact = isExactIn(value, MAX_DECIMALS);
  const sections: ReadoutSection[] = [
    { kind: 'stats', stats: [{ label: s.unknownIs(LABEL[missing]), value: answer }] },
    {
      kind: 'rows',
      title: s.working,
      rows: [
        {
          label: s.ratio,
          value: s.proportion(shown('a'), shown('b'), shown('c'), shown('d')),
          mono: true,
          copy: true,
        },
        {
          label: s.formula,
          value: s.product(LABEL[missing], shown(factors[0]), shown(factors[1]), shown(divisor)),
          mono: true,
        },
      ],
    },
  ];
  if (!exact) {
    const section = sections[1];
    if (section?.kind === 'rows') {
      section.rows.push({
        label: s.exactFraction,
        value: `${value.num}/${value.den}`,
        mono: true,
        copy: true,
      });
    }
    sections.push({ kind: 'note', tone: 'info', text: s.roundedNote });
  }
  return { sections };
}

export function calculate(inputs: Inputs): Readout {
  return inputs.mode === 'solve' ? solveReadout(inputs) : simplifyReadout(inputs);
}
