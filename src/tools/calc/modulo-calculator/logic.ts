import { abs, parseInteger } from '@/engines/integer-math';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_DIGITS = 1000;

export type Division = { quotient: bigint; remainder: bigint };

export type Divisions = { truncated: Division; floored: Division; euclidean: Division };

/**
 * a = q·n + r under the three common rules for rounding the quotient.
 * Truncated rounds q toward zero (r takes the sign of a); floored rounds q
 * down (r takes the sign of n); Euclidean picks q so that 0 ≤ r < |n|.
 */
export function divide(a: bigint, n: bigint): Divisions {
  if (n === 0n) throw new ToolError(s.divideByZero, { detail: s.divideByZeroDetail });
  // BigInt division truncates toward zero, like C and JavaScript.
  const tq = a / n;
  const tr = a % n;
  const floored =
    tr !== 0n && tr < 0n !== n < 0n
      ? { quotient: tq - 1n, remainder: tr + n }
      : { quotient: tq, remainder: tr };
  const euclidean =
    tr < 0n
      ? { quotient: n > 0n ? tq - 1n : tq + 1n, remainder: tr + abs(n) }
      : { quotient: tq, remainder: tr };
  return { truncated: { quotient: tq, remainder: tr }, floored, euclidean };
}

function read(text: string, label: (message: string) => string): bigint {
  try {
    return parseInteger(text, MAX_DIGITS);
  } catch (error) {
    if (isToolError(error)) throw new ToolError(label(error.message), { detail: error.detail });
    throw error;
  }
}

export function moduloReadout(inputs: Inputs): Readout {
  const a = read(inputs.a, s.dividendError);
  const n = read(inputs.n, s.divisorError);
  const result = divide(a, n);
  const show = (value: bigint) => value.toString();
  const signed = (value: bigint) => (value < 0n ? `(${value})` : value.toString());
  const rows: [string, Division, string][] = [
    [s.truncatedName, result.truncated, s.truncatedUse],
    [s.flooredName, result.floored, s.flooredUse],
    [s.euclideanName, result.euclidean, s.euclideanUse],
  ];
  const agree = a >= 0n && n > 0n;
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.modulo, value: show(result.euclidean.remainder) },
        { label: s.truncated, value: show(result.truncated.remainder) },
        { label: s.quotient, value: show(result.truncated.quotient) },
      ],
    },
    {
      kind: 'table',
      title: s.conventions,
      columns: [s.convention, s.quotientColumn, s.remainderColumn, s.usedBy],
      rows: rows.map(([name, division, use]) => [
        name,
        show(division.quotient),
        show(division.remainder),
        use,
      ]),
      numeric: [1, 2],
    },
    {
      kind: 'rows',
      title: s.checks,
      rows: rows.map(([name, division]) => ({
        label: name,
        value: s.check(show(a), signed(division.quotient), signed(n), signed(division.remainder)),
        mono: true,
      })),
    },
    {
      kind: 'note',
      tone: 'info',
      text: agree ? s.allAgree : result.truncated.remainder === 0n ? s.divisible : s.differ,
    },
  ];
  return {
    summary: {
      tone: 'ok',
      text: s.summary(signed(a), signed(n), show(result.euclidean.remainder)),
    },
    sections,
  };
}
