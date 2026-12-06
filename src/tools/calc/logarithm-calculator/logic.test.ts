import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { logarithm, logarithmReadout, logName } from './logic';
import type { Inputs } from './options';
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

describe('logarithm', () => {
  it('is exact at powers of the base', () => {
    expect(logarithm(1000, 10)).toBe(3);
    expect(logarithm(1024, 2)).toBe(10);
    expect(logarithm(Math.E, Math.E)).toBe(1);
    expect(logarithm(81, 3)).toBe(4);
    expect(logarithm(1 / 125, 5)).toBe(-3);
    expect(logarithm(1, 7)).toBe(0);
    expect(logarithm(2, 4)).toBe(0.5);
    expect(logarithm(8, 0.5)).toBe(-3);
  });

  it('matches known values elsewhere', () => {
    expect(logarithm(2, 10)).toBeCloseTo(0.30102999566398, 13);
    expect(logarithm(10, Math.E)).toBeCloseTo(2.302585092994046, 14);
    expect(logarithm(Number.MAX_VALUE, 2)).toBeCloseTo(1024, 10);
    expect(logarithm(5e-324, 10)).toBeCloseTo(-323.3062153431158, 10);
  });

  it('refuses what has no real logarithm', () => {
    const zero = errorOf(() => logarithm(0, 10));
    expect(zero.message).toBe(s.notPositive);
    expect(zero.detail).toBe(s.zeroDetail);
    expect(errorOf(() => logarithm(-5, 10)).detail).toBe(s.negativeDetail);
    expect(errorOf(() => logarithm(Number.NaN, 10)).message).toBe(s.enterX);
    expect(errorOf(() => logarithm(5, 1)).detail).toBe(s.badBaseDetail);
    expect(errorOf(() => logarithm(5, 0)).message).toBe(s.badBase);
    expect(errorOf(() => logarithm(5, -2)).message).toBe(s.badBase);
    expect(errorOf(() => logarithm(5, Number.NaN)).message).toBe(s.enterBase);
  });
});

describe('logarithmReadout', () => {
  const base: Inputs = { x: 1024, base: '2', customBase: 3 };

  it('names the base it used', () => {
    expect(logName(base)).toBe('log₂');
    expect(logName({ ...base, base: 'e' })).toBe('ln');
    expect(logName({ ...base, base: 'custom', customBase: 16 })).toBe('log₁₆');
    expect(logName({ ...base, base: 'custom', customBase: 2.5 })).toBe('log_2.5');
  });

  it('summarises and checks the answer', () => {
    const readout = logarithmReadout(base);
    expect(readout.summary?.text).toBe('log₂(1024) = 10');
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows[1]?.value).toBe('2^10 = 1024');
    expect(logarithmReadout({ ...base, x: 81, base: 'custom' }).summary?.text).toBe('log₃(81) = 4');
    expect(logarithmReadout({ ...base, x: 1000, base: '10' }).summary?.text).toBe(
      'log₁₀(1000) = 3',
    );
  });
});
