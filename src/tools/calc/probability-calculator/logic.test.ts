import { describe, expect, it } from 'vitest';
import { fromNumber, toDecimalString } from '@/engines/rational';
import { defaultValues } from '@/lib/fields';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { binomial, combineEvents, probabilityReadout, showLogProbability } from './logic';
import { fields, type Inputs } from './options';
import { s } from './strings';

function errorOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

const run = (patch: Partial<Inputs>) => probabilityReadout({ ...defaultValues(fields), ...patch });
const d = (r: { num: bigint; den: bigint } | undefined) =>
  r ? toDecimalString(r, 12) : 'undefined';
const events = (a: number, b: number, relation: Inputs['relation'], given?: number) => {
  const e = combineEvents(
    fromNumber(a),
    fromNumber(b),
    relation,
    given === undefined ? undefined : fromNumber(given),
  );
  return Object.fromEntries(Object.entries(e).map(([key, value]) => [key, d(value)]));
};

function rowValue(readout: Readout, label: string): string | undefined {
  for (const section of readout.sections) {
    if (section.kind === 'rows') {
      const row = section.rows.find((r) => r.label === label);
      if (row) return row.value;
    }
    if (section.kind === 'stats') {
      const stat = section.stats.find((r) => r.label === label);
      if (stat) return stat.value;
    }
  }
  return undefined;
}

describe('combineEvents', () => {
  it('combines independent events exactly', () => {
    expect(events(0.5, 0.3, 'independent')).toEqual({
      and: '0.15',
      or: '0.65',
      notA: '0.5',
      notB: '0.7',
      exactlyOne: '0.5',
      neither: '0.35',
      aGivenB: '0.5',
      bGivenA: '0.3',
    });
    // Floating point gives 0.28000000000000003 for 0.1 + 0.2 − 0.02.
    expect(events(0.1, 0.2, 'independent').or).toBe('0.28');
  });

  it('combines mutually exclusive and dependent events', () => {
    expect(events(1 / 6, 1 / 6, 'exclusive').and).toBe('0');
    expect(events(0.25, 0.5, 'exclusive')).toMatchObject({
      or: '0.75',
      aGivenB: '0',
      neither: '0.25',
    });
    // Drawing two aces: P(first ace) × P(second ace | first ace).
    const aces = combineEvents(
      fromNumber(4 / 52),
      fromNumber(4 / 52),
      'dependent',
      fromNumber(0.0588235294117647),
    );
    expect(Number(toDecimalString(aces.and, 12))).toBeCloseTo(1 / 221, 12);
    expect(events(0.5, 0.4, 'dependent', 0.6)).toMatchObject({
      and: '0.3',
      or: '0.6',
      aGivenB: '0.75',
    });
  });

  it('handles certain and impossible events', () => {
    expect(events(0, 0.5, 'independent')).toMatchObject({ and: '0', bGivenA: 'undefined' });
    expect(events(1, 1, 'independent')).toMatchObject({ and: '1', or: '1', neither: '0' });
    expect(events(0, 0, 'exclusive')).toMatchObject({ aGivenB: 'undefined', bGivenA: 'undefined' });
  });

  it('refuses combinations no events can have', () => {
    expect(errorOf(() => events(0.7, 0.6, 'exclusive')).message).toBe(s.exclusiveTooLarge('1.3'));
    expect(errorOf(() => events(0.5, 0.2, 'dependent', 0.8)).message).toBe(
      s.dependentImpossible('0', '0.2'),
    );
    expect(errorOf(() => events(0.9, 0.9, 'dependent', 0.5)).message).toBe(
      s.dependentImpossible('0.8', '0.9'),
    );
  });
});

describe('binomial', () => {
  const p = (log: number) => Math.exp(log);

  it('matches hand-computed values', () => {
    const coin = binomial(10, 0.5, 5);
    expect(p(coin.exactly)).toBeCloseTo(252 / 1024, 14);
    expect(p(coin.atMost)).toBeCloseTo(638 / 1024, 14);
    expect(p(coin.fewer)).toBeCloseTo(386 / 1024, 14);
    expect(p(coin.atLeast)).toBeCloseTo(638 / 1024, 14);
    expect(p(coin.more)).toBeCloseTo(386 / 1024, 14);
    expect([coin.mean, coin.variance]).toEqual([5, 2.5]);
    // At least one six in four rolls: 1 − (5/6)⁴.
    expect(p(binomial(4, 1 / 6, 1).atLeast)).toBeCloseTo(1 - (5 / 6) ** 4, 14);
  });

  it('handles p = 0, p = 1 and the ends of the range', () => {
    expect(binomial(5, 0, 0).exactly).toBe(0);
    expect(binomial(5, 0, 1).exactly).toBe(-Infinity);
    expect(binomial(5, 1, 5).exactly).toBe(0);
    expect(binomial(5, 1, 4).atMost).toBe(-Infinity);
    expect(binomial(5, 0.3, 0).fewer).toBe(-Infinity);
    expect(binomial(5, 0.3, 5).more).toBe(-Infinity);
    expect(p(binomial(1, 0.3, 1).exactly)).toBeCloseTo(0.3, 15);
  });

  it('keeps tiny tails and large n accurate', () => {
    // P(X = 0) for n = 2000, p = 0.5 is 2⁻²⁰⁰⁰: far below the smallest double.
    const tiny = binomial(2000, 0.5, 0);
    expect(tiny.exactly / Math.LN10).toBeCloseTo(-2000 * Math.log10(2), 8);
    expect(showLogProbability(tiny.exactly)).toBe('8.709809816 × 10⁻⁶⁰³');
    const start = performance.now();
    const big = binomial(100_000, 0.5, 50_000);
    // Stirling: C(2m, m)/4^m ≈ 1/√(πm) (1 − 1/(8m)).
    const m = 50_000;
    expect(p(big.exactly)).toBeCloseTo((1 / Math.sqrt(Math.PI * m)) * (1 - 1 / (8 * m)), 12);
    expect(p(big.atMost) + p(big.more)).toBeCloseTo(1, 12);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('probabilityReadout', () => {
  it('reports events with percentages', () => {
    const readout = run({});
    expect(readout.summary?.text).toBe(s.summaryEvents('0.15', '0.65'));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: s.and,
      value: '0.15',
      hint: '15%',
    });
    expect(rowValue(run({ pB: 0 }), s.aGivenB)).toBe(s.undefinedGiven);
  });

  it('shows rare events as powers of ten, never as a rounded 0', () => {
    const rare = run({ pA: 0.00001, pB: 0.000001 });
    expect(rare.summary?.text).toBe(s.summaryEvents('1 × 10⁻¹¹', '0.000011'));
    const stats = rare.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]).toEqual({
      label: s.and,
      value: '1 × 10⁻¹¹',
      hint: undefined,
    });
    expect(run({ pA: 3e-200, pB: 2e-200 }).summary?.text).toBe(
      s.summaryEvents('6 × 10⁻⁴⁰⁰', '5 × 10⁻²⁰⁰'),
    );
    expect(run({ pA: 0.000001, pB: 1 }).summary?.text).toBe(s.summaryEvents('0.000001', '1'));
  });

  it('reports the binomial distribution', () => {
    const readout = run({ mode: 'binomial', trials: 10, p: 0.5, k: 5 });
    expect(readout.summary?.text).toBe(s.summaryBinomial('5', '10', '0.24609375'));
    expect(rowValue(readout, s.atMost('5'))).toBe('0.623046875');
    expect(rowValue(readout, s.sd)).toBe('1.58113883');
  });

  it('refuses invalid input', () => {
    const bad = errorOf(() => run({ pA: 1.5 }));
    expect(bad.message).toBe(s.notProbability(s.pA));
    expect(bad.detail).toBe(s.notProbabilityDetail);
    expect(errorOf(() => run({ pB: Number.NaN })).message).toBe(s.notProbability(s.pB));
    expect(errorOf(() => run({ relation: 'dependent', pBgivenA: -0.1 })).message).toBe(
      s.notProbability(s.pBgivenA),
    );
    const binomialRun = (patch: Partial<Inputs>) => run({ mode: 'binomial', ...patch });
    expect(errorOf(() => binomialRun({ trials: 0 })).message).toBe(s.trialsInvalid('100,000'));
    expect(errorOf(() => binomialRun({ trials: 100_001 })).message).toBe(
      s.trialsInvalid('100,000'),
    );
    expect(errorOf(() => binomialRun({ trials: 2.5 })).message).toBe(s.trialsInvalid('100,000'));
    expect(errorOf(() => binomialRun({ k: 11 })).message).toBe(s.kInvalid);
    expect(errorOf(() => binomialRun({ k: -1 })).message).toBe(s.kInvalid);
    expect(errorOf(() => binomialRun({ p: 2 })).message).toBe(s.notProbability(s.p));
  });
});
