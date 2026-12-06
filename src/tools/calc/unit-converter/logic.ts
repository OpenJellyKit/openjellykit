import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

export type Unit = {
  id: string;
  name: string;
  symbol: string;
  /** Multiply by this to get the base unit. Unused when `toBase`/`fromBase` are set. */
  factor: number;
  toBase?: (value: number) => number;
  fromBase?: (value: number) => number;
};

export type Quantity = { id: string; name: string; units: readonly Unit[] };

const linear = (id: string, name: string, symbol: string, factor: number): Unit => ({
  id,
  name,
  symbol,
  factor,
});

/*
 * Factors are exact by definition unless noted. Base units: metre, kilogram,
 * kelvin, litre, square metre, metre per second, second, byte.
 */
export const QUANTITIES = [
  {
    id: 'length',
    name: 'Length',
    units: [
      linear('mm', s.millimetres, 'mm', 0.001),
      linear('cm', s.centimetres, 'cm', 0.01),
      linear('m', s.metres, 'm', 1),
      linear('km', s.kilometres, 'km', 1000),
      linear('in', s.inches, 'in', 0.0254),
      linear('ft', s.feet, 'ft', 0.3048),
      linear('yd', s.yards, 'yd', 0.9144),
      linear('mi', s.miles, 'mi', 1609.344),
      linear('nmi', s.nauticalMiles, 'nmi', 1852),
    ],
  },
  {
    id: 'mass',
    name: 'Weight and mass',
    units: [
      linear('mg', s.milligrams, 'mg', 0.000001),
      linear('g', s.grams, 'g', 0.001),
      linear('kg', s.kilograms, 'kg', 1),
      linear('t', s.tonnes, 't', 1000),
      linear('oz', s.ounces, 'oz', 0.028349523125),
      linear('lb', s.pounds, 'lb', 0.45359237),
      linear('st', s.stone, 'st', 6.35029318),
      linear('ton-us', s.usTons, s.shortTon, 907.18474),
      linear('ton-uk', s.ukTons, s.longTon, 1016.0469088),
    ],
  },
  {
    id: 'temperature',
    name: 'Temperature',
    units: [
      {
        id: 'c',
        name: 'Celsius',
        symbol: '°C',
        factor: 1,
        toBase: (v) => v + 273.15,
        fromBase: (v) => v - 273.15,
      },
      {
        id: 'f',
        name: 'Fahrenheit',
        symbol: '°F',
        factor: 1,
        toBase: (v) => ((v - 32) * 5) / 9 + 273.15,
        fromBase: (v) => ((v - 273.15) * 9) / 5 + 32,
      },
      linear('k', s.kelvin, 'K', 1),
    ],
  },
  {
    id: 'volume',
    name: 'Volume',
    units: [
      linear('ml', s.millilitres, 'mL', 0.001),
      linear('l', s.litres, 'L', 1),
      linear('m3', s.cubicMetres, 'm³', 1000),
      linear('tsp', s.usTeaspoons, 'tsp', 0.00492892159375),
      linear('tbsp', s.usTablespoons, 'tbsp', 0.01478676478125),
      linear('floz-us', s.usFluidOunces, s.usFlOz, 0.0295735295625),
      linear('cup', s.usCups, 'cup', 0.2365882365),
      linear('pt-us', s.usPints, s.usPt, 0.473176473),
      linear('gal-us', s.usGallons, s.usGal, 3.785411784),
      linear('floz-uk', s.imperialFluidOunces, s.impFlOz, 0.0284130625),
      linear('pt-uk', s.imperialPints, s.impPt, 0.56826125),
      linear('gal-uk', s.imperialGallons, s.impGal, 4.54609),
    ],
  },
  {
    id: 'area',
    name: 'Area',
    units: [
      linear('cm2', s.squareCentimetres, 'cm²', 0.0001),
      linear('m2', s.squareMetres, 'm²', 1),
      linear('ha', s.hectares, 'ha', 10_000),
      linear('km2', s.squareKilometres, 'km²', 1_000_000),
      linear('in2', s.squareInches, 'in²', 0.00064516),
      linear('ft2', s.squareFeet, 'ft²', 0.09290304),
      linear('yd2', s.squareYards, 'yd²', 0.83612736),
      linear('ac', s.acres, 'ac', 4046.8564224),
      linear('mi2', s.squareMiles, 'mi²', 2_589_988.110336),
    ],
  },
  {
    id: 'speed',
    name: 'Speed',
    units: [
      linear('mps', s.metresPerSecond, 'm/s', 1),
      linear('kmh', s.kilometresPerHour, 'km/h', 1000 / 3600),
      linear('mph', s.milesPerHour, 'mph', 0.44704),
      linear('fps', s.feetPerSecond, 'ft/s', 0.3048),
      linear('kn', s.knots, 'kn', 1852 / 3600),
    ],
  },
  {
    id: 'time',
    name: 'Time',
    units: [
      linear('ms', s.milliseconds, 'ms', 0.001),
      linear('s', s.seconds, 's', 1),
      linear('min', s.minutes, 'min', 60),
      linear('h', s.hours, 'h', 3600),
      linear('d', s.days, 'd', 86_400),
      linear('wk', s.weeks, 'wk', 604_800),
      // Average Gregorian year of 365.2425 days.
      linear('mo', s.monthsAverage, 'mo', 2_629_746),
      linear('yr', s.yearsAverage, 'yr', 31_556_952),
    ],
  },
  {
    id: 'data',
    name: 'Data size',
    units: [
      linear('bit', s.bits, 'bit', 0.125),
      linear('b', s.bytes, 'B', 1),
      linear('kb', s.kilobytes, 'kB', 1e3),
      linear('mb', s.megabytes, 'MB', 1e6),
      linear('gb', s.gigabytes, 'GB', 1e9),
      linear('tb', s.terabytes, 'TB', 1e12),
      linear('kib', s.kibibytes, s.kib, 1024),
      linear('mib', s.mebibytes, s.mib, 1024 ** 2),
      linear('gib', s.gibibytes, s.gib, 1024 ** 3),
      linear('tib', s.tebibytes, s.tib, 1024 ** 4),
    ],
  },
] as const satisfies readonly Quantity[];

export type QuantityId = (typeof QUANTITIES)[number]['id'];

export function getQuantity(id: string): Quantity {
  const quantity = QUANTITIES.find((candidate) => candidate.id === id);
  if (!quantity) throw new ToolError(s.unknownKindOfUnit(id));
  return quantity;
}

function getUnit(quantity: Quantity, unitId: string): Unit {
  const unit = quantity.units.find((candidate) => candidate.id === unitId);
  if (!unit) throw new ToolError(s.unknownUnit(unitId));
  return unit;
}

/*
 * Offset formulas add and subtract numbers near 273.15, which leaves an error
 * of about 1e-13 however small the answer is: 273.1500001 K comes out as
 * 0.00000010000002 °C. Twelve decimal places is all that arithmetic supports.
 * Conversions by a factor alone keep their relative precision and need no such
 * limit.
 */
const OFFSET_DECIMALS = 12;

export function convert(value: number, quantityId: string, fromId: string, toId: string): number {
  const quantity = getQuantity(quantityId);
  const from = getUnit(quantity, fromId);
  const to = getUnit(quantity, toId);
  if (from.id === to.id) return value;
  const base = from.toBase ? from.toBase(value) : value * from.factor;
  const result = to.fromBase ? to.fromBase(base) : base / to.factor;
  return from.toBase || to.fromBase ? Number(result.toFixed(OFFSET_DECIMALS)) : result;
}

/**
 * Writes a number to `digits` significant figures, without trailing zeros,
 * using grouping for large numbers and scientific notation only at the extremes.
 */
function format(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '–';
  if (value === 0) return '0';
  const magnitude = Math.abs(value);
  if (magnitude >= 1e15 || magnitude < 1e-9) {
    return value
      .toExponential(digits - 1)
      .replace(/\.?0+e/, 'e')
      .replace('e+', 'e');
  }
  // Significant digits, not decimal places: a cap on decimal places would cut
  // the figures of a small number short.
  const [whole = '0', fraction] = value
    .toLocaleString('en-US', {
      maximumSignificantDigits: digits,
      useGrouping: false,
    })
    .split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/** Formats a result to ten significant figures. */
export function formatResult(value: number): string {
  return format(value, 10);
}

/** Formats a value as it was entered: every digit of the shortest text that reads back as it. */
function formatInput(value: number): string {
  const [mantissa = ''] = value.toExponential().split('e');
  return format(value, mantissa.replace(/[-.]/g, '').length);
}

export function unitConverterReadout(value: number, quantityId: string, fromId: string): Readout {
  const quantity = getQuantity(quantityId);
  const from = getUnit(quantity, fromId);
  if (!Number.isFinite(value)) throw new ToolError(s.enterANumberToConvert);
  if (quantity.id === 'temperature' && convert(value, quantityId, fromId, 'k') < 0) {
    throw new ToolError(s.thatIsBelowAbsoluteZero, {
      detail: s.nothingCanBeColder,
    });
  }
  return {
    sections: [
      {
        kind: 'rows',
        title: s.isEqualTo(formatInput(value), from.symbol),
        rows: quantity.units
          .filter((unit) => unit.id !== from.id)
          .map((unit) => ({
            label: unit.name,
            value: `${formatResult(convert(value, quantityId, fromId, unit.id))} ${unit.symbol}`,
            mono: true,
            copy: true,
          })),
      },
    ],
  };
}
