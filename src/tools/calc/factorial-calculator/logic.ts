import { scientificFromDigits } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_N, type Inputs } from './options';
import { s } from './strings';

/** lo × (lo + 1) × … × hi, split in halves so the multiplications stay balanced. */
function product(lo: number, hi: number): bigint {
  if (lo > hi) return 1n;
  if (hi - lo < 16) {
    let result = 1n;
    for (let i = lo; i <= hi; i++) result *= BigInt(i);
    return result;
  }
  const mid = Math.floor((lo + hi) / 2);
  return product(lo, mid) * product(mid + 1, hi);
}

export function validate(n: number): number {
  if (!Number.isFinite(n)) throw new ToolError(s.enterN);
  if (!Number.isInteger(n)) throw new ToolError(s.notWhole, { detail: s.notWholeDetail });
  if (n < 0) throw new ToolError(s.negative);
  if (n > MAX_N) {
    throw new ToolError(s.tooLarge(MAX_N.toLocaleString('en-US')), { detail: s.tooLargeDetail });
  }
  return n;
}

export function factorial(n: number): bigint {
  return product(2, validate(n));
}

/** Legendre: the number of factors of 5 in n!, each paired with a 2 to make a trailing zero. */
export function trailingZeros(n: number): number {
  let count = 0;
  for (let power = 5; power <= n; power *= 5) count += Math.floor(n / power);
  return count;
}

export function factorialReadout(inputs: Inputs): Readout {
  const n = validate(inputs.n);
  const digits = factorial(n).toString();
  const count = digits.length.toLocaleString('en-US');
  const label = n.toLocaleString('en-US');
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.digits, value: count },
        { label: s.trailingZeros, value: trailingZeros(n).toLocaleString('en-US') },
        { label: s.scientific, value: scientificFromDigits(digits) },
      ],
    },
    { kind: 'code', title: s.exactValue, text: digits, wrap: true },
  ];
  if (n === 0) sections.push({ kind: 'note', tone: 'info', text: s.zeroNote });
  if (n >= 2) {
    const terms =
      n <= 6
        ? Array.from({ length: n }, (_, i) => n - i).join(' × ')
        : `${n} × ${n - 1} × … × 2 × 1`;
    sections.push({
      kind: 'rows',
      title: s.definition,
      rows: [{ label: `${label}!`, value: terms, mono: true }],
    });
  }
  return {
    summary: {
      tone: 'ok',
      text: digits.length === 1 ? s.summaryOne(label) : s.summary(label, count),
    },
    sections,
  };
}
