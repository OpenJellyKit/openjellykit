import { describe, expect, it } from 'vitest';
import { calculateConversionRate, conversionReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { solveFor: 'rate', conversions: 36, visitors: 1200, rate: 3 };

describe('calculateConversionRate', () => {
  it('computes the rate', () => {
    expect(calculateConversionRate(base).rate).toBe(3);
    expect(calculateConversionRate({ ...base, conversions: 1, visitors: 7 }).rate).toBeCloseTo(
      14.2857143,
      6,
    );
    expect(calculateConversionRate({ ...base, conversions: 0 }).rate).toBe(0);
    expect(calculateConversionRate({ ...base, conversions: 1200 }).rate).toBe(100);
  });

  it('solves for conversions and visitors', () => {
    expect(
      calculateConversionRate({ ...base, solveFor: 'conversions', visitors: 5000, rate: 2.4 })
        .conversions,
    ).toBeCloseTo(120, 10);
    expect(
      calculateConversionRate({ ...base, solveFor: 'visitors', conversions: 50, rate: 2.5 })
        .visitors,
    ).toBe(2000);
  });

  it('handles very large traffic', () => {
    expect(calculateConversionRate({ ...base, conversions: 7e9, visitors: 7e11 }).rate).toBe(1);
  });

  it.each<[Partial<Inputs>, string]>([
    [{ visitors: 0 }, 'Enter a number of visitors greater than zero.'],
    [{ visitors: 10.2 }, 'Visitors are a count: enter a whole number.'],
    [{ conversions: -3 }, 'Enter a number of conversions of zero or more.'],
    [{ conversions: 0.5 }, 'Conversions are a count: enter a whole number.'],
    [{ solveFor: 'visitors', conversions: 0 }, 'Enter a number of conversions greater than zero.'],
    [{ solveFor: 'visitors', rate: 0 }, 'Enter a conversion rate greater than zero.'],
    [{ solveFor: 'conversions', rate: -1 }, 'Enter a conversion rate of zero or more.'],
    [
      { solveFor: 'conversions', rate: Number.POSITIVE_INFINITY },
      'Enter a conversion rate of zero or more.',
    ],
  ])('rejects %o', (patch, message) => {
    expect(() => calculateConversionRate({ ...base, ...patch })).toThrow(message);
  });
});

describe('conversionReadout', () => {
  it('states the rate, the formula and visitors per conversion', () => {
    const readout = conversionReadout(base);
    expect(readout.summary?.text).toBe('Conversions 36, visitors 1,200: a conversion rate of 3%.');
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '36 ÷ 1,200 × 100 = 3%',
      '33.33',
    ]);
  });

  it('notes a fractional solved count and warns over 100%', () => {
    const fractional = conversionReadout({
      ...base,
      solveFor: 'visitors',
      conversions: 10,
      rate: 3,
    });
    expect(fractional.sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: 'The exact answer is 333.33. Counts are whole, so expect about 333.',
    });
    const over = conversionReadout({ ...base, conversions: 1300 });
    expect(
      over.sections.some((section) => section.kind === 'note' && section.tone === 'warn'),
    ).toBe(true);
  });
});
