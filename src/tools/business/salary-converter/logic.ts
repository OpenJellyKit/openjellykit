import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Pay = { hour: number; day: number; week: number; month: number; year: number };

const MAX_AMOUNT = 1e15;

export function convertPay(inputs: Inputs): Pay {
  const { amount, period, hoursPerDay, daysPerWeek, weeksPerYear } = inputs;
  if (!(amount >= 0)) throw new ToolError(s.enterAmount);
  if (amount > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(hoursPerDay >= 0.5 && hoursPerDay <= 24)) throw new ToolError(s.enterHours);
  if (!(daysPerWeek >= 0.5 && daysPerWeek <= 7)) throw new ToolError(s.enterDays);
  if (!(weeksPerYear >= 1 && weeksPerYear <= 52)) throw new ToolError(s.enterWeeks);

  // How many of each period a year holds; everything converts through the annual figure.
  const perYear: Pay = {
    hour: weeksPerYear * daysPerWeek * hoursPerDay,
    day: weeksPerYear * daysPerWeek,
    week: weeksPerYear,
    month: 12,
    year: 1,
  };
  const year = amount * perYear[period];
  return {
    hour: year / perYear.hour,
    day: year / perYear.day,
    week: year / perYear.week,
    month: year / 12,
    year,
  };
}

export function payReadout(inputs: Inputs): Readout {
  const pay = convertPay(inputs);
  const money = (value: number) => formatFixed(value, 2);
  const hours = inputs.weeksPerYear * inputs.daysPerWeek * inputs.hoursPerDay;
  return {
    summary: { tone: 'info', text: s.summary(money(pay.year), money(pay.hour)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.annual, value: money(pay.year) },
          { label: s.monthly, value: money(pay.month) },
          { label: s.weekly, value: money(pay.week) },
          { label: s.daily, value: money(pay.day) },
          { label: s.hourly, value: money(pay.hour) },
        ],
      },
      {
        kind: 'rows',
        title: s.basis,
        rows: [{ label: s.hoursAYear, value: s.hoursValue(formatNumber(hours, 2)), mono: true }],
      },
      { kind: 'note', tone: 'neutral', text: s.monthNote },
    ],
  };
}
