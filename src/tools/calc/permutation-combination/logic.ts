import { scientificFromDigits, superscript } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, ReadoutStat } from '@/lib/readout';
import { MAX, type Inputs } from './options';
import { s } from './strings';

/**
 * The product lo × (lo + 1) × … × hi, by splitting the range in halves so the
 * big multiplications happen between numbers of similar size. 1 when lo > hi.
 */
export function rangeProduct(lo: bigint, hi: bigint): bigint {
  if (lo > hi) return 1n;
  if (hi - lo < 16n) {
    let product = 1n;
    for (let k = lo; k <= hi; k++) product *= k;
    return product;
  }
  const mid = (lo + hi) / 2n;
  return rangeProduct(lo, mid) * rangeProduct(mid + 1n, hi);
}

/** P(n, r) = n! / (n − r)!: ordered selections without repetition. 0 when r > n. */
export function permutations(n: number, r: number): bigint {
  if (r > n) return 0n;
  return rangeProduct(BigInt(n - r + 1), BigInt(n));
}

/** C(n, r) = n! / (r! (n − r)!): unordered selections without repetition. 0 when r > n. */
export function combinations(n: number, r: number): bigint {
  if (r > n || r < 0) return 0n;
  const k = Math.min(r, n - r);
  return rangeProduct(BigInt(n - k + 1), BigInt(n)) / rangeProduct(1n, BigInt(k));
}

/** n^r: ordered selections where each item can be picked again. */
export function permutationsWithRepetition(n: number, r: number): bigint {
  return BigInt(n) ** BigInt(r);
}

/** C(n + r − 1, r): multisets of size r drawn from n kinds. */
export function combinationsWithRepetition(n: number, r: number): bigint {
  if (r === 0) return 1n;
  if (n === 0) return 0n;
  return combinations(n + r - 1, r);
}

function check(value: number): number {
  if (!Number.isFinite(value)) throw new ToolError(s.enterBoth);
  if (!Number.isInteger(value)) throw new ToolError(s.notWhole);
  if (value < 0) throw new ToolError(s.negative);
  if (value > MAX) {
    throw new ToolError(s.tooLarge(MAX.toLocaleString('en-US')), { detail: s.tooLargeDetail });
  }
  return value;
}

const group = (n: number) => n.toLocaleString('en-US');

/** A count as people read it: grouped digits when short, scientific notation when long. */
export function shortForm(value: bigint): string {
  const digits = value.toString();
  return digits.length <= 15
    ? BigInt(digits).toLocaleString('en-US')
    : scientificFromDigits(digits);
}

export function countReadout(inputs: Inputs): Readout {
  const n = check(inputs.n);
  const r = check(inputs.r);
  const values = {
    nCr: combinations(n, r),
    nPr: permutations(n, r),
    nCrRep: combinationsWithRepetition(n, r),
    nPrRep: permutationsWithRepetition(n, r),
  };
  const stat = (label: string, value: bigint): ReadoutStat => {
    const digits = value.toString().length;
    return {
      label,
      value: shortForm(value),
      hint: digits > 15 ? s.digits(group(digits)) : undefined,
    };
  };
  const names = { nCr: s.nCr, nPr: s.nPr, nCrRep: s.nCrRep, nPrRep: s.nPrRep };
  const N = String(n);
  const R = String(r);
  const formulas: ReadoutRow[] = [
    {
      label: s.nCr,
      value: `C(${N}, ${R}) = ${N}! / (${R}! × ${n - r}!) = ${shortForm(values.nCr)}`,
      mono: true,
    },
    {
      label: s.nPr,
      value: `P(${N}, ${R}) = ${N}! / ${n - r}! = ${shortForm(values.nPr)}`,
      mono: true,
    },
    {
      label: s.nCrRep,
      value: `C(${N} + ${R} - 1, ${R}) = ${shortForm(values.nCrRep)}`,
      mono: true,
    },
    {
      label: s.nPrRep,
      value: `${N}${superscript(R)} = ${shortForm(values.nPrRep)}`,
      mono: true,
    },
  ];
  if (r > n) {
    formulas[0] = { label: s.nCr, value: `C(${N}, ${R}) = 0`, mono: true };
    formulas[1] = { label: s.nPr, value: `P(${N}, ${R}) = 0`, mono: true };
  }

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        stat(s.nCrStat, values.nCr),
        stat(s.nPrStat, values.nPr),
        stat(s.nCrRepStat, values.nCrRep),
        stat(s.nPrRepStat, values.nPrRep),
      ],
    },
    {
      kind: 'code',
      title: s.exactValue(names[inputs.focus]),
      text: values[inputs.focus].toString(),
      wrap: true,
    },
    { kind: 'rows', title: s.formulas, rows: formulas },
  ];
  if (r === 0) sections.push({ kind: 'note', tone: 'info', text: s.emptyChoice });
  else if (r > n) sections.push({ kind: 'note', tone: 'info', text: s.rOverN });
  if (n === 0 && r > 0) sections.push({ kind: 'note', tone: 'info', text: s.noItems });
  return {
    summary: {
      tone: 'ok',
      text: s.summary(group(n), group(r), shortForm(values.nCr), shortForm(values.nPr)),
    },
    sections,
  };
}
