import {
  addDays,
  countWorkdays,
  diffCalendar,
  formatDate,
  longDate,
  parseDate,
  toDayNumber,
  weekendDays,
  type CalendarDate,
} from '@/engines/calendar-date';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type DateDifference = {
  /** -1 when the end date is before the start date. */
  sign: 1 | -1;
  years: number;
  months: number;
  days: number;
  totalMonths: number;
  totalDays: number;
  businessDays: number;
  earlier: CalendarDate;
  later: CalendarDate;
};

/**
 * The span between two dates. With `includeEnd` the later date counts as a
 * whole day, so the span runs to the end of it.
 */
export function dateDifference(inputs: Inputs): DateDifference {
  const start = parseDate(inputs.start);
  const end = parseDate(inputs.end);
  const backwards = toDayNumber(end) < toDayNumber(start);
  const [earlier, later] = backwards ? [end, start] : [start, end];
  const stop = inputs.includeEnd ? addDays(later, 1) : later;
  const span = diffCalendar(earlier, stop);
  const business = countWorkdays(
    toDayNumber(earlier),
    toDayNumber(stop) - 1,
    weekendDays(inputs.weekend),
  );
  return {
    sign: backwards ? -1 : 1,
    years: span.years,
    months: span.months,
    days: span.days,
    totalMonths: span.totalMonths,
    totalDays: span.totalDays,
    businessDays: business.workdays,
    earlier,
    later,
  };
}

const whole = (value: number) => formatNumber(value, 0);

export function calculate(inputs: Inputs, locale?: string): Readout {
  const result = dateDifference(inputs);
  const span = s.span(result.years, result.months, result.days);
  const days = s.days(result.totalDays);
  const weeks = Math.floor(result.totalDays / 7);
  return {
    summary: {
      tone: 'info',
      text:
        result.totalMonths === 0
          ? result.sign < 0
            ? s.summaryDaysBackwards(days)
            : s.summaryDays(days)
          : result.sign < 0
            ? s.summaryBackwards(span, days)
            : s.summary(span, days),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.totalDays, value: whole(result.totalDays) },
          { label: s.yearsMonthsDays, value: span },
          { label: s.weeksAndDays, value: s.weeksDays(weeks, result.totalDays % 7) },
          { label: s.businessDays, value: whole(result.businessDays), hint: s.businessDaysHint },
        ],
      },
      {
        kind: 'rows',
        title: s.otherUnits,
        rows: [
          { label: s.totalMonths, value: whole(result.totalMonths), mono: true, copy: true },
          {
            label: s.totalWeeks,
            value: formatNumber(result.totalDays / 7, 2),
            mono: true,
            copy: true,
          },
          { label: s.hours, value: whole(result.totalDays * 24), mono: true, copy: true },
          { label: s.minutes, value: whole(result.totalDays * 1440), mono: true, copy: true },
          { label: s.seconds, value: whole(result.totalDays * 86_400), mono: true, copy: true },
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.clockNote },
      {
        kind: 'rows',
        title: s.theDates,
        rows: [
          {
            label: s.from,
            value: longDate(result.earlier, locale),
            hint: formatDate(result.earlier),
          },
          {
            label: inputs.includeEnd ? s.lastCounted : s.to,
            value: longDate(result.later, locale),
            hint: formatDate(result.later),
          },
        ],
      },
    ],
  };
}
