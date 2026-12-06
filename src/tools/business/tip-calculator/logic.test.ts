import { describe, expect, it } from 'vitest';
import { calculateTip, tipReadout } from './logic';
import type { Inputs } from './options';

const base: Inputs = { bill: 84.5, tipPercent: 15, people: 1, rounding: 'exact' };

describe('calculateTip', () => {
  it('works out the tip and total for one person', () => {
    // 15% of 84.50 = 12.675, rounded to 12.68.
    const result = calculateTip(base);
    expect(result).toMatchObject({ tip: 12.68, total: 97.18, roundingExtra: 0 });
    expect(result.shares).toEqual([{ amount: 97.18, count: 1 }]);
  });

  it('splits evenly when the total divides to the cent', () => {
    const result = calculateTip({ ...base, bill: 100, tipPercent: 20, people: 4 });
    expect(result.shares).toEqual([{ amount: 30, count: 4 }]);
  });

  it('spreads leftover cents so the shares add up exactly', () => {
    const result = calculateTip({ ...base, bill: 100, tipPercent: 0, people: 3 });
    expect(result.shares).toEqual([
      { amount: 33.33, count: 2 },
      { amount: 33.34, count: 1 },
    ]);
    for (const people of [2, 3, 7, 11, 97, 100]) {
      const { shares, total } = calculateTip({ ...base, people });
      const cents = shares.reduce(
        (sum, share) => sum + Math.round(share.amount * 100) * share.count,
        0,
      );
      expect(cents).toBe(Math.round(total * 100));
      expect(shares.reduce((sum, share) => sum + share.count, 0)).toBe(people);
    }
  });

  it('rounds each share up to a whole amount and counts the extra as tip', () => {
    const result = calculateTip({ ...base, people: 3, rounding: 'up' });
    // 97.18 / 3 = 32.393…, so each pays 33 and 1.82 more is tipped.
    expect(result.shares).toEqual([{ amount: 33, count: 3 }]);
    expect(result.total).toBe(99);
    expect(result.tip).toBe(14.5);
    expect(result.roundingExtra).toBe(1.82);
    expect(result.tipShare).toBeCloseTo(14.5 / 84.5, 12);
  });

  it('adds nothing when rounding a share that is already whole', () => {
    expect(
      calculateTip({ ...base, bill: 100, tipPercent: 20, people: 4, rounding: 'up' }).roundingExtra,
    ).toBe(0);
  });

  it('handles no tip, a full tip, a single cent and a huge bill', () => {
    expect(calculateTip({ ...base, tipPercent: 0 }).tip).toBe(0);
    expect(calculateTip({ ...base, tipPercent: 100 }).total).toBe(169);
    expect(calculateTip({ ...base, bill: 0.01, people: 3 }).shares).toEqual([
      { amount: 0, count: 2 },
      { amount: 0.01, count: 1 },
    ]);
    expect(calculateTip({ ...base, bill: 1e12, tipPercent: 10 }).total).toBe(1.1e12);
  });

  it.each([
    [{ ...base, bill: 0 }, 'Enter a bill amount greater than zero.'],
    [{ ...base, bill: Number.NaN }, 'Enter a bill amount greater than zero.'],
    [{ ...base, bill: 2e12 }, 'That bill is too large to calculate.'],
    [{ ...base, tipPercent: -1 }, 'Enter a tip from 0 to 100%.'],
    [{ ...base, tipPercent: 101 }, 'Enter a tip from 0 to 100%.'],
    [{ ...base, people: 0 }, 'Enter a whole number of people from 1 to 100.'],
    [{ ...base, people: 2.5 }, 'Enter a whole number of people from 1 to 100.'],
    [{ ...base, people: 101 }, 'Enter a whole number of people from 1 to 100.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => calculateTip(inputs)).toThrow(message);
  });
});

describe('tipReadout', () => {
  it('summarises a bill for one', () => {
    expect(tipReadout(base).summary?.text).toBe('Leave 12.68 as a tip, 97.18 in total.');
  });

  it('summarises a split and explains an uneven one', () => {
    const readout = tipReadout({ ...base, bill: 100, tipPercent: 0, people: 3 });
    expect(readout.summary?.text).toBe('Split 100.00 between 3 people: 33.33 or 33.34 each.');
    expect(tipReadout({ ...base, bill: 100, tipPercent: 20, people: 4 }).summary?.text).toBe(
      '4 people pay 30.00 each.',
    );
    const note = readout.sections.find((part) => part.kind === 'note');
    expect(note?.kind === 'note' && note.text).toBe(
      'The total does not divide evenly to the cent: 1 person pays 33.34 and 2 people pay 33.33.',
    );
  });

  it('says how much rounding up added', () => {
    const notes = tipReadout({ ...base, people: 3, rounding: 'up' }).sections.filter(
      (part) => part.kind === 'note',
    );
    expect(notes.map((part) => part.kind === 'note' && part.text)).toEqual([
      'Rounding up adds 1.82 to the tip.',
    ]);
  });
});

describe('calculateTip below a cent', () => {
  it('refuses a bill that rounds to zero cents instead of showing NaN', () => {
    expect(() => calculateTip({ ...base, bill: 0.004 })).toThrow(
      'Enter a bill amount greater than zero.',
    );
    expect(() => calculateTip({ ...base, bill: 0.004, people: 3, rounding: 'up' })).toThrow(
      'Enter a bill amount greater than zero.',
    );
  });
});
