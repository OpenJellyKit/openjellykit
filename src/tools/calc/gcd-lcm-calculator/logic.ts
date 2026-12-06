import { abs, digitCount, euclidSteps, gcd, lcm, parseInteger } from '@/engines/integer-math';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_NUMBERS = 100;
export const MAX_DIGITS = 300;
/** Division steps listed before the table is cut short. */
export const MAX_STEPS = 200;
/** Numbers longer than this are abbreviated in the headline figures. */
const SHORT_DIGITS = 24;
const LCM_WORKING_DIGITS = 30;

export function parseList(text: string): bigint[] {
  const parts = text.split(/[\s,;]+/).filter((part) => part !== '');
  if (parts.length > MAX_NUMBERS) throw new ToolError(s.tooMany(MAX_NUMBERS));
  const numbers = parts.map((part, index) => {
    try {
      return parseInteger(part, MAX_DIGITS);
    } catch (error) {
      if (isToolError(error)) {
        throw new ToolError(s.inEntry(index + 1, error.message), { detail: error.detail });
      }
      throw error;
    }
  });
  if (numbers.length < 2) throw new ToolError(s.needTwo);
  return numbers;
}

export type PairStep = { a: bigint; b: bigint; gcd: bigint; lcm: bigint };

export type GcdLcm = { gcd: bigint; lcm: bigint; pairs: PairStep[] };

/** Folds the list pairwise: gcd(a, b, c) = gcd(gcd(a, b), c), and the same for lcm. */
export function gcdLcm(numbers: bigint[]): GcdLcm {
  const [first = 0n, ...rest] = numbers.map(abs);
  let g = first;
  let l = first;
  const pairs: PairStep[] = [];
  for (const n of rest) {
    const nextG = gcd(g, n);
    const nextL = lcm(l, n);
    pairs.push({ a: g, b: n, gcd: nextG, lcm: nextL });
    g = nextG;
    l = nextL;
  }
  return { gcd: g, lcm: l, pairs };
}

export function group(n: bigint): string {
  return n.toLocaleString('en-US');
}

/** Short enough for a headline figure: grouped digits, or the ends of a long number. */
export function brief(n: bigint): string {
  const digits = n.toString();
  if (digits.length <= SHORT_DIGITS) return group(n);
  return `${digits.slice(0, 8)}…${digits.slice(-8)}`;
}

export function gcdLcmReadout(inputs: Inputs): Readout {
  const numbers = parseList(inputs.numbers);
  const result = gcdLcm(numbers);
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.gcd,
          value: brief(result.gcd),
          hint:
            digitCount(result.gcd) > SHORT_DIGITS ? s.digits(digitCount(result.gcd)) : undefined,
        },
        {
          label: s.lcm,
          value: brief(result.lcm),
          hint:
            digitCount(result.lcm) > SHORT_DIGITS ? s.digits(digitCount(result.lcm)) : undefined,
        },
      ],
    },
  ];
  if (numbers.every((n) => n === 0n))
    sections.push({ kind: 'note', tone: 'info', text: s.allZero });
  else if (numbers.some((n) => n === 0n))
    sections.push({ kind: 'note', tone: 'info', text: s.someZero });
  if (result.gcd === 1n) sections.push({ kind: 'note', tone: 'info', text: s.coprime });
  if (numbers.some((n) => n < 0n)) sections.push({ kind: 'note', tone: 'info', text: s.negatives });
  if (digitCount(result.gcd) > SHORT_DIGITS) {
    sections.push({ kind: 'code', title: s.fullGcd, text: result.gcd.toString(), wrap: true });
  }
  if (digitCount(result.lcm) > SHORT_DIGITS) {
    sections.push({ kind: 'code', title: s.fullLcm, text: result.lcm.toString(), wrap: true });
  }

  const rows: string[][] = [];
  let total = 0;
  for (const pair of result.pairs) {
    const steps = euclidSteps(pair.a, pair.b);
    total += steps.length;
    for (const step of steps) {
      if (rows.length >= MAX_STEPS) break;
      rows.push([
        s.pairHeading(group(pair.a), group(pair.b), group(pair.gcd)),
        s.divisionText(
          group(step.dividend),
          group(step.quotient),
          group(step.divisor),
          group(step.remainder),
        ),
      ]);
    }
  }
  if (rows.length > 0) {
    sections.push({ kind: 'table', title: s.euclid, columns: [s.step, s.division], rows });
    if (total > rows.length) {
      sections.push({ kind: 'note', tone: 'info', text: s.stepsCut(rows.length, total) });
    }
  }

  const small = result.pairs.every(
    (pair) =>
      digitCount(pair.lcm) <= LCM_WORKING_DIGITS && digitCount(pair.b) <= LCM_WORKING_DIGITS,
  );
  // With a zero in the list the working would divide by gcd(0, 0); the note above covers it.
  if (small && result.pairs.length <= 20 && numbers.every((n) => n !== 0n)) {
    let running = abs(numbers[0] ?? 0n);
    const lcmRows = result.pairs.map((pair) => {
      const divisor = gcd(running, pair.b);
      const row = {
        label: s.lcmStep(group(running), group(pair.b)),
        value: s.lcmFormula(group(running), group(pair.b), group(divisor), group(pair.lcm)),
        mono: true,
      };
      running = pair.lcm;
      return row;
    });
    sections.push({ kind: 'rows', title: s.lcmWorking, rows: lcmRows });
  }

  return {
    summary: { tone: 'ok', text: s.summary(brief(result.gcd), brief(result.lcm)) },
    sections,
  };
}
