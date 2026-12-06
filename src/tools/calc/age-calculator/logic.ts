import {
  addYears,
  diffCalendar,
  formatDate,
  localDate,
  longDate,
  MAX_YEAR,
  parseDate,
  toDayNumber,
  weekdayName,
  type CalendarDate,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Age = {
  birth: CalendarDate;
  on: CalendarDate;
  years: number;
  months: number;
  days: number;
  totalMonths: number;
  totalDays: number;
  /** Undefined when the next birthday would fall after the year 9999. */
  next?: { date: CalendarDate; inDays: number; turning: number };
  isBirthday: boolean;
};

export function age(inputs: Inputs, today: CalendarDate): Age {
  const birth = parseDate(inputs.birth);
  const on = inputs.asOf.trim() ? parseDate(inputs.asOf) : today;
  if (toDayNumber(birth) > toDayNumber(on)) {
    throw new ToolError(s.bornAfter, { detail: s.bornAfterHint });
  }
  const span = diffCalendar(birth, on);
  const isBirthday = span.months === 0 && span.days === 0;
  const turning = span.years + 1;
  let next: Age['next'];
  if (birth.year + turning <= MAX_YEAR) {
    const date = addYears(birth, turning);
    next = { date, inDays: toDayNumber(date) - toDayNumber(on), turning };
  }
  return {
    birth,
    on,
    years: span.years,
    months: span.months,
    days: span.days,
    totalMonths: span.totalMonths,
    totalDays: span.totalDays,
    next,
    isBirthday,
  };
}

const whole = (value: number) => formatNumber(value, 0);

export function calculate(
  inputs: Inputs,
  today: CalendarDate = localDate(Date.now()),
  locale?: string,
): Readout {
  const result = age(inputs, today);
  const span = s.span(result.years, result.months, result.days);
  const notes: ReadoutSection[] = [];
  if (result.birth.month === 2 && result.birth.day === 29) {
    notes.push({ kind: 'note', tone: 'info', text: s.leapDay });
  }
  return {
    summary: {
      tone: result.isBirthday ? 'ok' : 'info',
      text: result.isBirthday ? s.summaryBirthday(span, result.years) : s.summary(span),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.years, value: whole(result.years) },
          result.next
            ? {
                label: s.nextBirthday,
                value: s.inDays(result.next.inDays),
                hint: s.turning(longDate(result.next.date, locale), result.next.turning),
              }
            : { label: s.nextBirthday, value: s.noNextBirthday },
          { label: s.totalDays, value: whole(result.totalDays) },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.exactAge,
        rows: [
          { label: s.yearsMonthsDays, value: span, copy: true },
          { label: s.totalMonths, value: whole(result.totalMonths), mono: true, copy: true },
          {
            label: s.totalWeeks,
            value: s.weeksDays(Math.floor(result.totalDays / 7), result.totalDays % 7),
          },
          { label: s.totalHours, value: whole(result.totalDays * 24), mono: true },
          {
            label: s.born,
            value: weekdayName(result.birth, locale),
            hint: formatDate(result.birth),
          },
        ],
      },
    ],
  };
}
