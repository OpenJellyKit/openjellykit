import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convert, formatResult, QUANTITIES, unitConverterReadout } from './logic';

describe('convert', () => {
  it('uses the exact definitions for common conversions', () => {
    expect(convert(1, 'length', 'in', 'cm')).toBeCloseTo(2.54, 12);
    expect(convert(1, 'length', 'mi', 'km')).toBeCloseTo(1.609344, 12);
    expect(convert(1, 'length', 'ft', 'in')).toBeCloseTo(12, 10);
    expect(convert(1, 'mass', 'lb', 'kg')).toBeCloseTo(0.45359237, 12);
    expect(convert(1, 'mass', 'kg', 'lb')).toBeCloseTo(2.2046226218, 9);
    expect(convert(1, 'mass', 'st', 'lb')).toBeCloseTo(14, 10);
    expect(convert(1, 'mass', 'lb', 'oz')).toBeCloseTo(16, 10);
    expect(convert(1, 'area', 'ac', 'm2')).toBeCloseTo(4046.8564224, 9);
    expect(convert(1, 'area', 'ha', 'ac')).toBeCloseTo(2.4710538147, 8);
  });

  it('converts temperature with offsets', () => {
    expect(convert(0, 'temperature', 'c', 'f')).toBeCloseTo(32, 10);
    expect(convert(100, 'temperature', 'c', 'f')).toBeCloseTo(212, 10);
    expect(convert(-40, 'temperature', 'c', 'f')).toBeCloseTo(-40, 10);
    expect(convert(98.6, 'temperature', 'f', 'c')).toBeCloseTo(37, 10);
    expect(convert(0, 'temperature', 'k', 'c')).toBeCloseTo(-273.15, 10);
    expect(convert(451, 'temperature', 'f', 'k')).toBeCloseTo(505.9278, 4);
  });

  it('distinguishes US and imperial volumes', () => {
    expect(convert(1, 'volume', 'gal-us', 'l')).toBeCloseTo(3.785411784, 12);
    expect(convert(1, 'volume', 'gal-uk', 'l')).toBeCloseTo(4.54609, 12);
    expect(convert(1, 'volume', 'gal-us', 'pt-us')).toBeCloseTo(8, 9);
    expect(convert(1, 'volume', 'gal-uk', 'pt-uk')).toBeCloseTo(8, 9);
    expect(convert(1, 'volume', 'cup', 'tbsp')).toBeCloseTo(16, 9);
    expect(convert(1, 'volume', 'tbsp', 'tsp')).toBeCloseTo(3, 9);
  });

  it('converts speed, time and data', () => {
    expect(convert(100, 'speed', 'kmh', 'mph')).toBeCloseTo(62.1371192237, 8);
    expect(convert(1, 'speed', 'kn', 'kmh')).toBeCloseTo(1.852, 10);
    expect(convert(1, 'time', 'wk', 'h')).toBeCloseTo(168, 10);
    expect(convert(1, 'time', 'yr', 'd')).toBeCloseTo(365.2425, 10);
    expect(convert(1, 'data', 'gb', 'mb')).toBeCloseTo(1000, 10);
    expect(convert(1, 'data', 'gib', 'mib')).toBeCloseTo(1024, 10);
    expect(convert(1, 'data', 'gib', 'gb')).toBeCloseTo(1.073741824, 12);
    expect(convert(1, 'data', 'b', 'bit')).toBeCloseTo(8, 12);
  });

  it('round-trips every unit of every quantity', () => {
    for (const quantity of QUANTITIES) {
      for (const from of quantity.units) {
        for (const to of quantity.units) {
          const there = convert(123.456, quantity.id, from.id, to.id);
          const back = convert(there, quantity.id, to.id, from.id);
          expect(back, `${from.id} -> ${to.id}`).toBeCloseTo(123.456, 6);
        }
      }
    }
  });

  it('returns the value unchanged for the same unit and handles zero and negatives', () => {
    expect(convert(7.5, 'length', 'm', 'm')).toBe(7.5);
    expect(convert(0, 'mass', 'kg', 'lb')).toBe(0);
    expect(convert(-10, 'length', 'm', 'cm')).toBeCloseTo(-1000, 10);
  });

  it('rejects unknown quantities and units', () => {
    expect(() => convert(1, 'nope', 'm', 'cm')).toThrow(ToolError);
    expect(() => convert(1, 'length', 'm', 'parsec')).toThrow(ToolError);
  });

  it('gives every unit a unique id within its quantity', () => {
    for (const quantity of QUANTITIES) {
      const ids = quantity.units.map((unit) => unit.id);
      expect(new Set(ids).size, quantity.id).toBe(ids.length);
    }
  });
});

describe('formatResult', () => {
  it('hides floating-point noise', () => {
    expect(formatResult(0.1 + 0.2)).toBe('0.3');
    expect(formatResult(convert(1, 'length', 'ft', 'in'))).toBe('12');
    expect(formatResult(2.54)).toBe('2.54');
  });

  it('groups large numbers and keeps small ones readable', () => {
    expect(formatResult(1609344)).toBe('1,609,344');
    expect(formatResult(1234567.891)).toBe('1,234,567.891');
    expect(formatResult(0.000001)).toBe('0.000001');
    expect(formatResult(-0.5)).toBe('-0.5');
    expect(formatResult(0)).toBe('0');
  });

  it('uses scientific notation only at the extremes', () => {
    expect(formatResult(1.5e18)).toBe('1.5e18');
    expect(formatResult(2.5e-12)).toBe('2.5e-12');
    expect(formatResult(Number.NaN)).toBe('–');
  });

  it('keeps ten significant figures in small results', () => {
    // A mile is 1,609,344 mm, and 1 ÷ 1,609,344 = 6.21371192237…e-7.
    expect(formatResult(convert(1, 'length', 'mm', 'mi'))).toBe('0.0000006213711922');
    expect(formatResult(1.23456789e-8)).toBe('0.0000000123456789');
    expect(formatResult(1.2345678912e-9)).toBe('0.000000001234567891');
    expect(formatResult(-0.00123456789012)).toBe('-0.00123456789');
  });

  it('keeps ten significant figures in scientific notation', () => {
    // 1000 TiB is 1000 × 1024⁴ × 8 = 8,796,093,022,208,000 bits.
    expect(formatResult(convert(1000, 'data', 'tib', 'bit'))).toBe('8.796093022e15');
    expect(formatResult(1.2345678912e20)).toBe('1.234567891e20');
    expect(formatResult(1.2345678912e-12)).toBe('1.234567891e-12');
    expect(formatResult(-1.2345678912e-12)).toBe('-1.234567891e-12');
  });

  it('does not show the error that temperature offsets leave behind', () => {
    expect(273.1500001 - 273.15).not.toBe(0.0000001);
    expect(formatResult(convert(273.1500001, 'temperature', 'k', 'c'))).toBe('0.0000001');
    // 0.0000001 °F above freezing is 5.5555…e-8 °C, of which 12 decimal places are sound.
    expect(formatResult(convert(32.0000001, 'temperature', 'f', 'c'))).toBe('0.000000055556');
    expect(formatResult(convert(0.0000001, 'temperature', 'c', 'k'))).toBe('273.1500001');
  });
});

describe('unitConverterReadout', () => {
  it('lists every other unit of the quantity', () => {
    const readout = unitConverterReadout(5, 'length', 'km');
    const [section] = readout.sections;
    expect(section?.kind === 'rows' && section.title).toBe('5 km is equal to');
    expect(section?.kind === 'rows' && section.rows).toHaveLength(8);
    expect(
      section?.kind === 'rows' && section.rows.find((row) => row.label === 'Miles')?.value,
    ).toBe('3.106855961 mi');
  });

  it('repeats the value in the title with every digit it was entered with', () => {
    const title = (value: number) => {
      const [section] = unitConverterReadout(value, 'length', 'km').sections;
      return section?.kind === 'rows' ? section.title : undefined;
    };
    expect(title(1.23456789012345)).toBe('1.23456789012345 km is equal to');
    expect(title(0.0000000123456789012)).toBe('0.0000000123456789012 km is equal to');
    expect(title(1234567.5)).toBe('1,234,567.5 km is equal to');
    expect(title(0.1)).toBe('0.1 km is equal to');
    expect(title(1.23456789012e-12)).toBe('1.23456789012e-12 km is equal to');
  });

  it('shows small results of a real conversion in full', () => {
    const [section] = unitConverterReadout(1, 'length', 'mm').sections;
    expect(
      section?.kind === 'rows' && section.rows.find((row) => row.label === 'Miles')?.value,
    ).toBe('0.0000006213711922 mi');
  });

  it('refuses temperatures below absolute zero', () => {
    expect(() => unitConverterReadout(-300, 'temperature', 'c')).toThrow(/absolute zero/);
    expect(() => unitConverterReadout(-459.67, 'temperature', 'f')).not.toThrow();
  });
});
