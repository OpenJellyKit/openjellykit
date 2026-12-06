import { describe, expect, it } from 'vitest';
import { costReadout, usage } from './logic';
import type { Options } from './options';

const base: Options = { power: 100, hours: 5, days: 7, devices: 1, price: 0.3, currency: '' };

function table(options: Options) {
  const section = costReadout(options).sections.find((entry) => entry.kind === 'table');
  if (section?.kind !== 'table') throw new Error('table');
  return section.rows;
}

describe('usage', () => {
  it('works out energy for a 100 W device used 5 hours a day', () => {
    const result = usage(base);
    expect(result.kwhPerUseDay).toBe(0.5);
    expect(result.kwhPerWeek).toBe(3.5);
    expect(result.kwhPerYear).toBeCloseTo(182.625, 10);
    expect(result.kwhPerMonth).toBeCloseTo(15.21875, 10);
  });

  it('scales with devices and days of use', () => {
    const result = usage({ ...base, devices: 4, days: 5 });
    expect(result.kwhPerUseDay).toBe(2);
    expect(result.kwhPerWeek).toBe(10);
    expect(result.kwhPerYear).toBeCloseTo((2 * 365.25 * 5) / 7, 10);
  });

  it('accepts the boundaries', () => {
    expect(usage({ ...base, hours: 24, power: 100_000, devices: 10_000 }).kwhPerUseDay).toBe(
      24_000_000,
    );
    expect(usage({ ...base, days: 1 }).kwhPerWeek).toBe(0.5);
  });

  it('refuses impossible usage with a reason', () => {
    expect(() => usage({ ...base, power: 0 })).toThrow('Enter the power draw in watts');
    expect(() => usage({ ...base, power: Number.NaN })).toThrow('Enter the power draw');
    expect(() => usage({ ...base, power: 100_001 })).toThrow('Use a power draw up to 100,000 W');
    expect(() => usage({ ...base, hours: 25 })).toThrow('Enter the hours used per day');
    expect(() => usage({ ...base, hours: 0 })).toThrow('Enter the hours used per day');
    expect(() => usage({ ...base, days: 8 })).toThrow('Enter the days used per week');
    expect(() => usage({ ...base, days: 2.5 })).toThrow('Enter the days used per week');
    expect(() => usage({ ...base, devices: 0 })).toThrow('Enter the number of devices');
  });
});

describe('costReadout', () => {
  it('prices every period', () => {
    expect(costReadout(base).summary?.text).toBe('About 4.57 a month, or 54.79 a year.');
    expect(table(base)).toEqual([
      ['Per day of use', '0.15', '0.5 kWh'],
      ['Per week', '1.05', '3.5 kWh'],
      ['Per month (average)', '4.57', '15.219 kWh'],
      ['Per year', '54.79', '182.625 kWh'],
    ]);
  });

  it('puts any currency symbol in front, including non-Latin ones', () => {
    expect(costReadout({ ...base, currency: ' € ' }).summary?.text).toBe(
      'About €4.57 a month, or €54.79 a year.',
    );
    expect(costReadout({ ...base, currency: '₹' }).summary?.text).toContain('₹54.79');
  });

  it('handles a free tariff and large figures', () => {
    expect(costReadout({ ...base, price: 0 }).summary?.text).toBe(
      'About 0.00 a month, or 0.00 a year.',
    );
    expect(table({ ...base, power: 3000, hours: 24, devices: 100 })[3]?.[1]).toBe('788,940.00');
  });

  it('refuses a bad price', () => {
    expect(() => costReadout({ ...base, price: -1 })).toThrow(
      'Enter the price per kWh, zero or more.',
    );
    expect(() => costReadout({ ...base, price: Number.NaN })).toThrow('Enter the price per kWh');
    expect(() => costReadout({ ...base, price: 1000 })).toThrow('below 1,000');
  });
});
