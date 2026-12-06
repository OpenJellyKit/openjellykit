import { describe, expect, it } from 'vitest';
import { applyDiscounts, discountReadout, parseDiscounts } from './logic';

describe('parseDiscounts', () => {
  it('reads percentages and amounts with any of the separators', () => {
    expect(parseDiscounts(' 20% ,10 %; 5+2.50\n0.5%,')).toEqual([
      { kind: 'percent', value: 20, text: '20%' },
      { kind: 'percent', value: 10, text: '10 %' },
      { kind: 'amount', value: 5, text: '5' },
      { kind: 'amount', value: 2.5, text: '2.50' },
      { kind: 'percent', value: 0.5, text: '0.5%' },
    ]);
  });

  it.each([
    ['', 'Enter a discount, such as 20% or 15.'],
    [' , ; ', 'Enter a discount, such as 20% or 15.'],
    ['twenty', '“twenty” is not a discount.'],
    ['-5', '“-5” is not a discount.'],
    ['%20', '“%20” is not a discount.'],
    ['1e3', '“1e3” is not a discount.'],
    ['１０%', 'is not a discount.'],
    ['1,000', '“1,000” looks like part of a number with a thousands separator.'],
    ['10%, 1,500', '“1,500” looks like part of a number'],
    ['1, 000', '“000” looks like part of a number'],
    ['120%', '120% is more than 100%.'],
    [Array.from({ length: 21 }, () => '1%').join(','), 'Enter 20 discounts or fewer.'],
    ['1%,'.repeat(150), 'The list of discounts is too long.'],
  ])('rejects %j', (text, message) => {
    expect(() => parseDiscounts(text)).toThrow(message);
  });
});

describe('applyDiscounts', () => {
  it('takes one percentage off', () => {
    expect(applyDiscounts({ price: 80, discounts: '20%' })).toMatchObject({
      final: 64,
      saved: 16,
      share: 0.2,
    });
  });

  it('stacks percentages multiplicatively: 20% then 10% is 28% off', () => {
    const result = applyDiscounts({ price: 100, discounts: '20%, 10%' });
    expect(result.final).toBe(72);
    expect(result.share).toBeCloseTo(0.28, 12);
    expect(result.steps.map((step) => step.after)).toEqual([80, 72]);
  });

  it('still reads a comma followed by a percentage or a space as two discounts', () => {
    expect(applyDiscounts({ price: 1000, discounts: '5,100%' }).final).toBe(0);
    expect(applyDiscounts({ price: 1000, discounts: '10, 250' }).final).toBe(740);
  });

  it('applies amounts and percentages in the order given', () => {
    expect(applyDiscounts({ price: 100, discounts: '20%, 5' }).final).toBe(75);
    expect(applyDiscounts({ price: 100, discounts: '5, 20%' }).final).toBe(76);
  });

  it('rounds each step to the cent and keeps the totals consistent', () => {
    // 33% of 9.99 is 3.2967, taken as 3.30.
    const result = applyDiscounts({ price: 9.99, discounts: '33%' });
    expect(result.final).toBe(6.69);
    expect(result.saved).toBe(3.3);
    const stacked = applyDiscounts({ price: 0.1, discounts: '15%, 15%, 15%' });
    expect(stacked.saved + stacked.final).toBeCloseTo(0.1, 12);
  });

  it('allows a discount of the whole price but not more', () => {
    expect(applyDiscounts({ price: 50, discounts: '100%' }).final).toBe(0);
    expect(applyDiscounts({ price: 50, discounts: '50' }).final).toBe(0);
    expect(() => applyDiscounts({ price: 50, discounts: '50%, 30' })).toThrow(
      'The 30 discount is more than the 25.00 left to pay at that point.',
    );
  });

  it('handles a very large price', () => {
    expect(applyDiscounts({ price: 1e13, discounts: '10%' }).final).toBe(9e12);
  });

  it.each([
    [{ price: 0, discounts: '10%' }, 'Enter a price greater than zero.'],
    [{ price: Number.NaN, discounts: '10%' }, 'Enter a price greater than zero.'],
    [{ price: 2e13, discounts: '10%' }, 'That price is too large to calculate.'],
  ])('rejects %o', (inputs, message) => {
    expect(() => applyDiscounts(inputs)).toThrow(message);
  });
});

describe('discountReadout', () => {
  it('summarises a single discount without a table', () => {
    const readout = discountReadout({ price: 80, discounts: '20%' });
    expect(readout.summary?.text).toBe('You pay 64.00, saving 16.00 (20% off).');
    expect(readout.sections.map((part) => part.kind)).toEqual(['stats']);
  });

  it('explains stacked percentages and shows each step', () => {
    const readout = discountReadout({ price: 100, discounts: '20%, 10%' });
    const note = readout.sections.find((part) => part.kind === 'note');
    expect(note?.kind === 'note' && note.text).toContain(
      'these total 30% on paper but 28% in fact',
    );
    const table = readout.sections.find((part) => part.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toEqual([
      ['1', '20%', '20.00', '80.00'],
      ['2', '10%', '8.00', '72.00'],
    ]);
  });
});

describe('applyDiscounts below a cent', () => {
  it('refuses a price that rounds to zero cents instead of showing NaN', () => {
    expect(() => applyDiscounts({ price: 0.004, discounts: '20%' })).toThrow(
      'Enter a price greater than zero.',
    );
  });

  it('accepts a price of one cent', () => {
    expect(applyDiscounts({ price: 0.01, discounts: '100%' })).toMatchObject({
      price: 0.01,
      final: 0,
      share: 1,
    });
  });
});
