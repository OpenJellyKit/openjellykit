import { describe, expect, it } from 'vitest';
import { calculateTax, taxReadout } from './logic';
import type { Inputs } from './options';

const add: Inputs = { direction: 'add', net: 100, gross: 120, rate: 20 };
const remove: Inputs = { ...add, direction: 'remove' };

describe('calculateTax', () => {
  it('adds tax to a net price', () => {
    expect(calculateTax(add)).toEqual({ net: 100, tax: 20, gross: 120 });
    expect(calculateTax({ ...add, net: 49.99, rate: 8.875 })).toEqual({
      net: 49.99,
      tax: 4.44,
      gross: 54.43,
    });
  });

  it('removes tax from a gross price by dividing, not subtracting', () => {
    expect(calculateTax(remove)).toEqual({ net: 100, tax: 20, gross: 120 });
    // 100 / 1.2 = 83.333…; the tax is 16.67, not 20.
    expect(calculateTax({ ...remove, gross: 100 })).toEqual({ net: 83.33, tax: 16.67, gross: 100 });
    expect(calculateTax({ ...remove, gross: 10, rate: 15 })).toEqual({
      net: 8.7,
      tax: 1.3,
      gross: 10,
    });
  });

  it('always makes net plus tax equal the gross, to the cent', () => {
    for (const rate of [0, 5, 7.25, 13, 19, 21, 25, 27, 100]) {
      for (const amount of [0.01, 0.99, 1.05, 19.99, 333.33, 12_345.67]) {
        for (const direction of ['add', 'remove'] as const) {
          const result = calculateTax({ direction, net: amount, gross: amount, rate });
          expect(Math.round(result.net * 100) + Math.round(result.tax * 100)).toBe(
            Math.round(result.gross * 100),
          );
        }
      }
    }
  });

  it('round-trips: adding then removing the tax gives the net back', () => {
    for (const net of [0.01, 9.99, 100, 1234.56]) {
      const added = calculateTax({ ...add, net, rate: 17.5 });
      expect(calculateTax({ ...remove, gross: added.gross, rate: 17.5 }).net).toBe(net);
    }
  });

  it('handles a zero rate and the largest amount', () => {
    expect(calculateTax({ ...remove, rate: 0 })).toEqual({ net: 120, tax: 0, gross: 120 });
    expect(calculateTax({ ...add, net: 1e13 }).gross).toBe(1.2e13);
  });

  it.each([
    [{ ...add, net: 0 }, 'Enter an amount greater than zero.'],
    [{ ...remove, gross: Number.NaN }, 'Enter an amount greater than zero.'],
    [{ ...add, net: 2e13 }, 'That amount is too large to calculate.'],
    [{ ...add, rate: -1 }, 'Enter a tax rate from 0 to 100%.'],
    [{ ...add, rate: 101 }, 'Enter a tax rate from 0 to 100%.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => calculateTax(inputs)).toThrow(message);
  });
});

describe('taxReadout', () => {
  it('summarises each direction in words', () => {
    expect(taxReadout(add).summary?.text).toBe('100.00 plus 20% tax is 120.00.');
    expect(taxReadout({ ...remove, gross: 100 }).summary?.text).toBe(
      '100.00 includes 20% tax; the price before tax is 83.33.',
    );
  });

  it('explains removal only when removing', () => {
    expect(taxReadout(add).sections.some((part) => part.kind === 'note')).toBe(false);
    const note = taxReadout(remove).sections.find((part) => part.kind === 'note');
    expect(note?.kind === 'note' && note.text).toBe(
      'Removing 20% tax means dividing by 1.2, not taking 20% off: the tax is 16.67% of a tax-inclusive price.',
    );
  });
});
