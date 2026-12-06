import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  depreciationReadout,
  depreciationSchedule,
  lifeYearAmounts,
  type DepreciationInput,
} from './logic';
import { fields } from './options';
import { defaultValues } from '@/lib/fields';

const base: DepreciationInput = {
  cost: 30_000,
  salvage: 7_500,
  life: 10,
  method: 'straight',
  factor: 2,
  switchToStraight: true,
  firstYearMonths: 12,
};

const amounts = (input: Partial<DepreciationInput>) =>
  depreciationSchedule({ ...base, ...input }).years.map((year) => year.depreciation);

describe('straight line', () => {
  it('matches the spreadsheet SLN function', () => {
    // SLN(30000, 7500, 10) = 2250
    expect(amounts({})).toEqual(Array.from({ length: 10 }, () => 2250));
  });

  it('keeps the years summing exactly when the amount does not divide', () => {
    const result = depreciationSchedule({ ...base, cost: 1000, salvage: 0, life: 3 });
    expect(result.years.map((year) => year.depreciation)).toEqual([333.33, 333.34, 333.33]);
    expect(result.total).toBe(1000);
    expect(result.finalBookValue).toBe(0);
  });

  it('splits years across financial years for a partial first year', () => {
    expect(amounts({ cost: 1200, salvage: 0, life: 3, firstYearMonths: 6 })).toEqual([
      200, 400, 400, 200,
    ]);
    expect(amounts({ cost: 1200, salvage: 0, life: 1, firstYearMonths: 3 })).toEqual([300, 900]);
  });
});

describe('sum of the years’ digits', () => {
  it('matches the spreadsheet SYD function', () => {
    // SYD(30000, 7500, 10, 1) = 4090.91 and SYD(…, 10) = 409.09
    const years = amounts({ method: 'syd' });
    expect(years[0]).toBe(4090.91);
    expect(years[9]).toBe(409.09);
    expect(years.reduce((sum, value) => sum + value, 0)).toBeCloseTo(22_500, 6);
  });
});

describe('declining balance', () => {
  it('matches the spreadsheet DDB function without the switch', () => {
    // DDB(2400, 300, 10, 1) = 480, year 2 = 384, year 10 = 22.12
    const years = amounts({
      method: 'declining',
      cost: 2400,
      salvage: 300,
      switchToStraight: false,
    });
    expect(years[0]).toBe(480);
    expect(years[1]).toBe(384);
    expect(years[9]).toBe(22.12);
  });

  it('switches to straight line when that is larger', () => {
    const input = { method: 'declining' as const, cost: 1000, salvage: 0, life: 5 };
    expect(amounts(input)).toEqual([400, 240, 144, 108, 108]);
    const without = depreciationSchedule({ ...base, ...input, switchToStraight: false });
    expect(without.years.map((year) => year.depreciation)).toEqual([400, 240, 144, 86.4, 51.84]);
    expect(without.shortfall).toBe(77.76);
  });

  it('applies 150% declining balance', () => {
    expect(
      lifeYearAmounts({
        ...base,
        method: 'declining',
        factor: 1.5,
        cost: 1000,
        salvage: 0,
        life: 3,
        switchToStraight: false,
      })[0],
    ).toBe(500);
  });

  it('never goes below salvage, even when the rate exceeds 100%', () => {
    const result = depreciationSchedule({
      ...base,
      method: 'declining',
      factor: 3,
      life: 2,
      cost: 1000,
      salvage: 100,
    });
    expect(result.years.map((year) => year.depreciation)).toEqual([900, 0]);
    expect(result.finalBookValue).toBe(100);
  });
});

describe('boundaries', () => {
  it('handles a one-year life and salvage equal to cost', () => {
    expect(amounts({ life: 1 })).toEqual([22_500]);
    expect(amounts({ salvage: 30_000, method: 'syd' })).toEqual(
      Array.from({ length: 10 }, () => 0),
    );
  });

  it('handles a 100-year life and a very large cost', () => {
    const result = depreciationSchedule({ ...base, cost: 1e12, salvage: 0, life: 100 });
    expect(result.years).toHaveLength(100);
    expect(result.total).toBe(1e12);
  });

  it.each([
    [{ cost: 0 }, 'Enter a cost greater than zero.'],
    [{ cost: Number.NaN }, 'Enter a cost greater than zero.'],
    [{ cost: 2e12 }, 'That cost is too large to calculate.'],
    [{ salvage: -1 }, 'The salvage value cannot be negative.'],
    [{ salvage: 40_000 }, 'The salvage value cannot be more than the cost.'],
    [{ life: 0 }, 'Enter a useful life of 1 to 100 whole years.'],
    [{ life: 2.5 }, 'Enter a useful life of 1 to 100 whole years.'],
    [{ life: 101 }, 'Enter a useful life of 1 to 100 whole years.'],
    [{ firstYearMonths: 0 }, 'Enter 1 to 12 whole months for the first year.'],
    [{ firstYearMonths: 13 }, 'Enter 1 to 12 whole months for the first year.'],
  ])('rejects %o', (input, message) => {
    expect(() => depreciationSchedule({ ...base, ...input })).toThrow(new ToolError(message));
  });
});

describe('readout', () => {
  it('leads with the first year and lists every year', () => {
    const readout = depreciationReadout(defaultValues(fields));
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe('9,000.00');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows).toHaveLength(5);
  });

  it('warns about the shortfall and the partial year', () => {
    const readout = depreciationReadout({
      ...defaultValues(fields),
      salvage: 0,
      method: 'declining',
      switchToStraight: false,
      firstYearMonths: 4,
    });
    const notes = readout.sections.filter((section) => section.kind === 'note');
    expect(notes).toHaveLength(3);
  });
});
