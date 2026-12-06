import {
  digitCount,
  factorize,
  nextPrime,
  parseInteger,
  previousPrime,
  primality,
  type Factorization,
} from '@/engines/integer-math';
import { superscript } from '@/engines/number-display';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_DIGITS = 100;

/** "2³ × 3² × 5", with unsplit composite parts in brackets. */
export function formatFactorization({ factors, unfactored }: Factorization): string {
  const parts = factors.map(({ prime, exponent }) =>
    exponent === 1 ? prime.toString() : `${prime}${superscript(exponent)}`,
  );
  for (const part of unfactored) parts.push(`(${part})`);
  return parts.join(' × ');
}

/** τ(n): the product of (exponent + 1). Only meaningful when fully factored. */
export function divisorCount(factorization: Factorization): bigint {
  return factorization.factors.reduce((count, f) => count * BigInt(f.exponent + 1), 1n);
}

export type PrimeReport = {
  n: bigint;
  kind: 'prime' | 'composite' | 'neither';
  certain: boolean;
  factorization: Factorization | null;
  next: bigint;
  previous: bigint | null;
};

export function checkPrime(text: string): PrimeReport {
  const n = parseInteger(text, MAX_DIGITS);
  const next = nextPrime(n);
  const previous = previousPrime(n);
  if (n < 2n) return { n, kind: 'neither', certain: true, factorization: null, next, previous };
  const verdict = primality(n);
  const factorization = verdict.prime
    ? { factors: [{ prime: n, exponent: 1 }], unfactored: [], certain: verdict.certain }
    : factorize(n);
  return {
    n,
    kind: verdict.prime ? 'prime' : 'composite',
    certain: verdict.certain,
    factorization,
    next,
    previous,
  };
}

export function primeReadout(inputs: Inputs): Readout {
  const report = checkPrime(inputs.number);
  const shown = report.n.toString();
  const sections: ReadoutSection[] = [];
  const verdictLabel =
    report.kind === 'prime' ? s.prime : report.kind === 'composite' ? s.composite : s.neither;
  sections.push({
    kind: 'stats',
    stats: [
      {
        label: s.verdict,
        value: verdictLabel,
        hint: report.kind === 'prime' ? (report.certain ? s.proven : s.probable) : undefined,
      },
      { label: s.digits, value: String(digitCount(report.n)) },
    ],
  });

  const rows: ReadoutRow[] = [];
  const { factorization } = report;
  if (factorization && report.kind === 'composite') {
    rows.push({
      label: s.factorization,
      value: formatFactorization(factorization),
      mono: true,
      copy: true,
    });
    const smallest = factorization.factors[0]?.prime ?? factorization.unfactored[0];
    if (factorization.factors.length > 0 && smallest !== undefined) {
      rows.push({ label: s.smallestFactor, value: smallest.toString(), mono: true });
    }
    if (factorization.unfactored.length === 0) {
      rows.push({
        label: s.divisorCount,
        value: divisorCount(factorization).toString(),
        mono: true,
      });
    }
  }
  rows.push({ label: s.nextPrime, value: report.next.toString(), mono: true, copy: true });
  rows.push({
    label: s.previousPrime,
    value: report.previous === null ? s.none : report.previous.toString(),
    mono: report.previous !== null,
    copy: report.previous !== null,
  });
  sections.push({ kind: 'rows', title: s.details, rows });

  if (report.kind === 'neither') sections.push({ kind: 'note', tone: 'info', text: s.belowTwo });
  if (factorization && factorization.unfactored.length > 0) {
    sections.push({ kind: 'note', tone: 'warn', text: s.partial(factorization.unfactored.length) });
  }
  const probable =
    (report.kind === 'prime' && !report.certain) || (factorization && !factorization.certain);
  if (probable) sections.push({ kind: 'note', tone: 'info', text: s.probableNote });

  const summary =
    report.kind === 'prime'
      ? report.certain
        ? s.isPrime(shown)
        : s.isProbablePrime(shown)
      : report.kind === 'composite'
        ? s.isComposite(shown)
        : s.isNeither(shown);
  return {
    summary: { tone: report.kind === 'prime' ? 'ok' : 'neutral', text: summary },
    sections,
  };
}
