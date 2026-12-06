import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** The average Gregorian year, so leap days are counted once every four years. */
export const DAYS_PER_YEAR = 365.25;

export type Usage = {
  /** kWh on a day the device is used. */
  kwhPerUseDay: number;
  kwhPerWeek: number;
  kwhPerYear: number;
  kwhPerMonth: number;
};

export function usage(options: Options): Usage {
  const { power, hours, days, devices } = options;
  if (!Number.isFinite(power) || power <= 0) throw new ToolError(s.enterPower);
  if (power > 100_000) throw new ToolError(s.powerTooHigh);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) throw new ToolError(s.enterHours);
  if (!Number.isInteger(days) || days < 1 || days > 7) throw new ToolError(s.enterDays);
  if (!Number.isInteger(devices) || devices < 1 || devices > 10_000) {
    throw new ToolError(s.enterDevices);
  }
  const kwhPerUseDay = (power * hours * devices) / 1000;
  const kwhPerYear = (kwhPerUseDay * (DAYS_PER_YEAR * days)) / 7;
  return {
    kwhPerUseDay,
    kwhPerWeek: kwhPerUseDay * days,
    kwhPerYear,
    kwhPerMonth: kwhPerYear / 12,
  };
}

export function costReadout(options: Options): Readout {
  const energy = usage(options);
  const price = options.price;
  if (!Number.isFinite(price) || price < 0) throw new ToolError(s.enterPrice);
  if (price >= 1000) throw new ToolError(s.priceTooHigh);
  const symbol = options.currency.trim();
  const money = (kwh: number) => s.money(symbol, formatFixed(kwh * price, 2));
  const kwh = (value: number) => s.kwh(formatNumber(value, 3));
  const periods: [string, number][] = [
    [s.perUseDay, energy.kwhPerUseDay],
    [s.perWeek, energy.kwhPerWeek],
    [s.perMonth, energy.kwhPerMonth],
    [s.perYear, energy.kwhPerYear],
  ];

  return {
    summary: {
      tone: 'ok',
      text: s.summary(money(energy.kwhPerMonth), money(energy.kwhPerYear)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.perYear, value: money(energy.kwhPerYear), hint: kwh(energy.kwhPerYear) },
          { label: s.perMonth, value: money(energy.kwhPerMonth), hint: kwh(energy.kwhPerMonth) },
        ],
      },
      {
        kind: 'table',
        title: s.costTitle,
        columns: [s.period, s.costTitle, s.energyTitle],
        rows: periods.map(([label, value]) => [label, money(value), kwh(value)]),
        numeric: [1, 2],
      },
      { kind: 'note', tone: 'info', text: s.note },
    ],
  };
}
