import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { fuelCost, fuelReadout, toLitresPer100Km, toMpg, type FuelInput } from './logic';
import { s } from './strings';

const base: FuelInput = {
  distance: 500,
  distanceUnit: 'km',
  roundTrip: false,
  economy: 6,
  economyUnit: 'l100',
  price: 1.8,
  priceUnit: 'litre',
  people: 1,
};

function statValues(input: FuelInput): string[] {
  const section = fuelReadout(input).sections[0];
  if (section?.kind !== 'stats') throw new Error('expected stats');
  return section.stats.map((stat) => stat.value);
}

describe('fuelCost', () => {
  it('500 km at 6 L/100 km and 1.80 per litre costs 54', () => {
    const result = fuelCost(base);
    expect(result.litres).toBeCloseTo(30, 10);
    expect(result.total).toBeCloseTo(54, 10);
  });

  it('100 miles at 30 US mpg and 3.50 per US gallon costs 11.67', () => {
    const result = fuelCost({
      ...base,
      distance: 100,
      distanceUnit: 'mi',
      economy: 30,
      economyUnit: 'mpg-us',
      price: 3.5,
      priceUnit: 'us-gal',
    });
    expect(result.total).toBeCloseTo(35 / 3, 10);
    expect(result.distanceKm).toBeCloseTo(160.9344, 10);
  });

  it('100 miles at 50 UK mpg burns exactly 2 UK gallons', () => {
    const result = fuelCost({
      ...base,
      distance: 100,
      distanceUnit: 'mi',
      economy: 50,
      economyUnit: 'mpg-uk',
      price: 1.5,
      priceUnit: 'litre',
    });
    expect(result.litres).toBeCloseTo(2 * 4.54609, 10);
    expect(result.total).toBeCloseTo(2 * 4.54609 * 1.5, 10);
  });

  it('reads km per litre', () => {
    expect(fuelCost({ ...base, distance: 300, economy: 15, economyUnit: 'kml' }).litres).toBe(20);
  });

  it('doubles a round trip and splits the cost', () => {
    const result = fuelCost({
      ...base,
      distance: 250,
      economy: 6.5,
      price: 1.75,
      roundTrip: true,
      people: 4,
    });
    expect(result.distanceKm).toBe(500);
    expect(result.total).toBeCloseTo(56.875, 10);
    expect(result.perPerson).toBeCloseTo(14.21875, 10);
  });

  it('costs nothing for a zero distance or a free fill-up', () => {
    expect(fuelCost({ ...base, distance: 0 }).total).toBe(0);
    expect(fuelCost({ ...base, price: 0 }).total).toBe(0);
  });

  it('handles a very long distance without losing precision', () => {
    expect(fuelCost({ ...base, distance: 1_000_000 }).total).toBeCloseTo(108_000, 6);
  });

  it('refuses missing, negative and impossible values', () => {
    const cases: [Partial<FuelInput>, string][] = [
      [{ distance: Number.NaN }, s.enterAllValues],
      [{ price: Number.POSITIVE_INFINITY }, s.enterAllValues],
      [{ distance: -1 }, s.noNegatives],
      [{ price: -0.5 }, s.noNegatives],
      [{ economy: 0 }, s.economyZero],
      [{ people: 0 }, s.peopleWhole],
      [{ people: 2.5 }, s.peopleWhole],
    ];
    for (const [patch, message] of cases) {
      expect(() => fuelCost({ ...base, ...patch })).toThrow(ToolError);
      expect(() => fuelCost({ ...base, ...patch })).toThrow(message);
    }
  });
});

describe('conversions', () => {
  it('matches the published mpg constants', () => {
    // 235.215 / mpg (US) and 282.481 / mpg (UK) are the standard conversions.
    expect(toLitresPer100Km(1, 'mpg-us')).toBeCloseTo(235.2146, 3);
    expect(toLitresPer100Km(1, 'mpg-uk')).toBeCloseTo(282.4809, 3);
    expect(toLitresPer100Km(20, 'kml')).toBe(5);
  });

  it('converts there and back', () => {
    for (const mpg of [10, 33.3, 60]) {
      expect(toMpg(toLitresPer100Km(mpg, 'mpg-us'), 3.785411784)).toBeCloseTo(mpg, 10);
      expect(toMpg(toLitresPer100Km(mpg, 'mpg-uk'), 4.54609)).toBeCloseTo(mpg, 10);
    }
  });
});

describe('fuelReadout', () => {
  it('shows money to two places and fuel in the unit the price uses', () => {
    expect(statValues(base)).toEqual(['54.00', '30 L']);
    expect(
      statValues({
        ...base,
        distance: 100,
        distanceUnit: 'mi',
        economy: 30,
        economyUnit: 'mpg-us',
        price: 3.5,
        priceUnit: 'us-gal',
      }),
    ).toEqual(['11.67', '3.33 US gal']);
  });

  it('adds a per-person figure only when the cost is shared', () => {
    expect(statValues({ ...base, people: 3 })).toEqual(['54.00', '18.00', '30 L']);
  });

  it('keeps tiny sums visible', () => {
    expect(statValues({ ...base, distance: 1, price: 0.5 })[0]).toBe('0.03');
    expect(statValues({ ...base, distance: 0.1, price: 0.5 })[0]).toBe('0.003');
  });

  it('reports cost per mile when the distance is in miles', () => {
    const section = fuelReadout({ ...base, distanceUnit: 'mi', distance: 0 }).sections[1];
    expect(section?.kind === 'rows' && section.rows[1]).toMatchObject({
      label: s.costPerMile,
      value: '0',
    });
  });
});
