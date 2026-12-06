import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutStat } from '@/lib/readout';
import { s } from './strings';

export const KM_PER_MILE = 1.609344;
export const LITRES_PER_US_GALLON = 3.785411784;
export const LITRES_PER_UK_GALLON = 4.54609;

export type DistanceUnit = 'km' | 'mi';
export type EconomyUnit = 'l100' | 'mpg-us' | 'mpg-uk' | 'kml';
export type PriceUnit = 'litre' | 'us-gal' | 'uk-gal';

export type FuelInput = {
  distance: number;
  distanceUnit: DistanceUnit;
  roundTrip: boolean;
  economy: number;
  economyUnit: EconomyUnit;
  price: number;
  priceUnit: PriceUnit;
  people: number;
};

export type FuelResult = {
  distanceKm: number;
  litres: number;
  total: number;
  perPerson: number;
  litresPer100Km: number;
};

const LITRES_PER: Record<PriceUnit, number> = {
  litre: 1,
  'us-gal': LITRES_PER_US_GALLON,
  'uk-gal': LITRES_PER_UK_GALLON,
};

/** Converts any supported economy figure to litres per 100 km. */
export function toLitresPer100Km(economy: number, unit: EconomyUnit): number {
  if (!(economy > 0)) throw new ToolError(s.economyZero);
  switch (unit) {
    case 'l100':
      return economy;
    case 'kml':
      return 100 / economy;
    case 'mpg-us':
      return (100 * LITRES_PER_US_GALLON) / (KM_PER_MILE * economy);
    case 'mpg-uk':
      return (100 * LITRES_PER_UK_GALLON) / (KM_PER_MILE * economy);
  }
}

/** Miles per gallon of the given size, from litres per 100 km. */
export function toMpg(litresPer100Km: number, litresPerGallon: number): number {
  return (100 * litresPerGallon) / (KM_PER_MILE * litresPer100Km);
}

export function fuelCost(input: FuelInput): FuelResult {
  const { distance, economy, price, people } = input;
  if (![distance, economy, price, people].every(Number.isFinite)) {
    throw new ToolError(s.enterAllValues);
  }
  if (distance < 0 || economy < 0 || price < 0) throw new ToolError(s.noNegatives);
  if (!Number.isInteger(people) || people < 1) throw new ToolError(s.peopleWhole);
  const litresPer100Km = toLitresPer100Km(economy, input.economyUnit);
  const oneWayKm = input.distanceUnit === 'mi' ? distance * KM_PER_MILE : distance;
  const distanceKm = input.roundTrip ? oneWayKm * 2 : oneWayKm;
  const litres = (distanceKm * litresPer100Km) / 100;
  const total = (litres / LITRES_PER[input.priceUnit]) * price;
  return { distanceKm, litres, total, perPerson: total / people, litresPer100Km };
}

/** Money to two places; a fraction of a cent below one unit gets more places. */
function money(value: number): string {
  return value !== 0 && Math.abs(value) < 0.1 ? formatNumber(value, 4) : formatFixed(value, 2);
}

export function fuelReadout(input: FuelInput): Readout {
  const result = fuelCost(input);
  const stats: ReadoutStat[] = [{ label: s.totalCost, value: money(result.total) }];
  if (input.people > 1) {
    stats.push({
      label: s.perPerson,
      value: money(result.perPerson),
      hint: s.splitBetween(input.people),
    });
  }
  const volume =
    input.priceUnit === 'us-gal'
      ? s.usGallons(formatNumber(result.litres / LITRES_PER_US_GALLON, 2))
      : input.priceUnit === 'uk-gal'
        ? s.ukGallons(formatNumber(result.litres / LITRES_PER_UK_GALLON, 2))
        : s.litres(formatNumber(result.litres, 2));
  stats.push({ label: s.fuelNeeded, value: volume });

  const miles = result.distanceKm / KM_PER_MILE;
  const inMiles = input.distanceUnit === 'mi';
  const perDistance =
    result.distanceKm === 0 ? 0 : result.total / (inMiles ? miles : result.distanceKm);
  return {
    sections: [
      { kind: 'stats', stats },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          {
            label: s.distanceDriven,
            value: inMiles
              ? s.mi(formatNumber(miles, 1))
              : s.km(formatNumber(result.distanceKm, 1)),
            hint: inMiles ? s.km(formatNumber(result.distanceKm, 1)) : s.mi(formatNumber(miles, 1)),
          },
          {
            label: inMiles ? s.costPerMile : s.costPerKm,
            value: formatNumber(perDistance, 3),
            mono: true,
          },
          {
            label: s.consumption,
            value: s.consumptionValue(
              formatNumber(result.litresPer100Km, 2),
              formatNumber(toMpg(result.litresPer100Km, LITRES_PER_US_GALLON), 1),
              formatNumber(toMpg(result.litresPer100Km, LITRES_PER_UK_GALLON), 1),
            ),
          },
        ],
      },
      { kind: 'note', tone: 'info', text: s.estimateNote },
    ],
  };
}
