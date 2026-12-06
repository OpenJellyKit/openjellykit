import {
  addDays,
  addMonths,
  addWorkdays,
  dayOfYear,
  formatDate,
  formatIsoWeek,
  isLeapYear,
  longDate,
  parseDate,
  toDayNumber,
  weekdayName,
  weekendDays,
  type CalendarDate,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Shifted = {
  start: CalendarDate;
  result: CalendarDate;
  /** True when the day of the month did not exist in the target month. */
  clamped: boolean;
};

/** Moves a date by a whole number of days, weeks, months, years or business days. */
export function shiftDate(inputs: Inputs): Shifted {
  const start = parseDate(inputs.start);
  if (!Number.isInteger(inputs.amount) || inputs.amount < 0) {
    throw new ToolError(s.wholeNumber, { detail: s.wholeNumberHint });
  }
  const amount = inputs.direction === 'subtract' ? -inputs.amount : inputs.amount;
  let result: CalendarDate;
  switch (inputs.unit) {
    case 'days':
      result = addDays(start, amount);
      break;
    case 'weeks':
      result = addDays(start, amount * 7);
      break;
    case 'months':
      result = addMonths(start, amount);
      break;
    case 'years':
      result = addMonths(start, amount * 12);
      break;
    case 'business-days':
      result = addWorkdays(start, amount, weekendDays(inputs.weekend));
      break;
  }
  const clamped = (inputs.unit === 'months' || inputs.unit === 'years') && result.day !== start.day;
  return { start, result, clamped };
}

const AMOUNT_TEXT: Record<Inputs['unit'], (count: number) => string> = {
  days: s.amountDays,
  weeks: s.amountWeeks,
  months: s.amountMonths,
  years: s.amountYears,
  'business-days': s.amountBusinessDays,
};

export function calculate(inputs: Inputs, locale?: string): Readout {
  const { start, result, clamped } = shiftDate(inputs);
  const amount = AMOUNT_TEXT[inputs.unit](inputs.amount);
  const sentence = inputs.direction === 'subtract' ? s.before : s.after;
  const gap = Math.abs(toDayNumber(result) - toDayNumber(start));
  const notes: ReadoutSection[] = [];
  if (clamped) notes.push({ kind: 'note', tone: 'info', text: s.clamped(start.day) });
  if (inputs.unit === 'business-days') {
    notes.push({ kind: 'note', tone: 'neutral', text: s.businessNote });
  }
  return {
    summary: {
      tone: 'info',
      text: sentence(amount, longDate(start, locale), longDate(result, locale)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.date, value: formatDate(result) },
          { label: s.weekday, value: weekdayName(result, locale) },
          { label: s.calendarDays, value: formatNumber(gap, 0) },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.fullDate, value: longDate(result, locale), copy: true },
          { label: s.isoWeek, value: formatIsoWeek(result), mono: true, copy: true },
          {
            label: s.dayOfYear,
            value: s.dayOfYearValue(dayOfYear(result), isLeapYear(result.year) ? 366 : 365),
          },
        ],
      },
    ],
  };
}
