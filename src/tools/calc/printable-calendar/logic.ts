import {
  daysInMonth,
  MAX_YEAR,
  MIN_YEAR,
  monthGrid,
  monthName,
  weekdayNames,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import { charCount } from '@/lib/text';
import type { Options } from './options';
import { s } from './strings';

export const MAX_EVENTS = 500;
export const MAX_EVENT_LENGTH = 80;

/** One line of the events list. Without a year it comes back every year. */
export type CalendarEvent = { year?: number; month: number; day: number; text: string };

const WEEK_START: Record<Options['weekStart'], number> = { monday: 1, sunday: 7, saturday: 6 };

const EVENT_LINE = /^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})(?:\s+(.*))?$/;

/** Reads the events list. Blank lines and lines starting with # are skipped. */
export function parseEvents(text: string): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const number = index + 1;
    const match = EVENT_LINE.exec(line);
    if (!match) {
      const shown = [...line].slice(0, 30).join('');
      throw new ToolError(s.badLine(number, shown), { detail: s.badLineDetail });
    }
    const [, y, m = '', d = '', rest = ''] = match;
    const year = y === undefined ? undefined : Number(y);
    const month = Number(m);
    const day = Number(d);
    if (year !== undefined && (year < MIN_YEAR || year > MAX_YEAR)) {
      throw new ToolError(s.badYear);
    }
    // A yearly event on 29 February is allowed: it appears in leap years.
    const longest = month >= 1 && month <= 12 ? daysInMonth(year ?? 2000, month) : 0;
    if (day < 1 || day > longest) {
      throw new ToolError(s.noSuchDay(number, line.split(/\s/)[0] ?? line));
    }
    const label = rest.trim();
    if (!label) throw new ToolError(s.noText(number));
    if (charCount(label) > MAX_EVENT_LENGTH) {
      throw new ToolError(s.textTooLong(number, MAX_EVENT_LENGTH));
    }
    events.push({ year, month, day, text: label });
    if (events.length > MAX_EVENTS) throw new ToolError(s.tooManyEvents(MAX_EVENTS));
  }
  return events;
}

export type DayCell = { day: number; events: string[] };

export type MonthSheet = {
  month: number;
  title: string;
  /** The ISO week of each row and its seven cells; null outside the month. */
  weeks: { isoWeek: number; cells: (DayCell | null)[] }[];
};

export type CalendarSheet = {
  title: string;
  weekdays: string[];
  weekdaysShort: string[];
  months: MonthSheet[];
  /** Events that fall on this calendar, in date order, for the list under a year view. */
  listed: { month: number; day: number; text: string }[];
  /** How many events in the list fall outside the months shown. */
  outside: number;
};

export function buildCalendar(
  options: Options,
  events: readonly CalendarEvent[],
  locale?: string,
): CalendarSheet {
  const year = Math.trunc(options.year);
  if (!(year >= MIN_YEAR && year <= MAX_YEAR)) throw new ToolError(s.badYear);
  const weekStart = WEEK_START[options.weekStart];
  const months =
    options.view === 'month'
      ? [Math.min(12, Math.max(1, Math.trunc(Number(options.month)) || 1))]
      : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const shown = new Set(months);

  const byDay = new Map<string, string[]>();
  const listed: CalendarSheet['listed'] = [];
  let outside = 0;
  for (const event of events) {
    const fits =
      (event.year === undefined || event.year === year) &&
      shown.has(event.month) &&
      event.day <= daysInMonth(year, event.month);
    if (!fits) {
      outside += 1;
      continue;
    }
    const key = `${event.month}-${event.day}`;
    const list = byDay.get(key) ?? [];
    list.push(event.text);
    byDay.set(key, list);
    listed.push({ month: event.month, day: event.day, text: event.text });
  }
  listed.sort((a, b) => a.month - b.month || a.day - b.day);

  const sheets = months.map((month): MonthSheet => ({
    month,
    title:
      options.view === 'month'
        ? s.monthTitle(monthName(month, locale), year)
        : monthName(month, locale),
    weeks: monthGrid(year, month, weekStart).map((row) => ({
      isoWeek: row.isoWeek,
      cells: row.days.map((day) =>
        day === null ? null : { day, events: byDay.get(`${month}-${day}`) ?? [] },
      ),
    })),
  }));

  return {
    title: options.view === 'month' ? (sheets[0]?.title ?? '') : s.yearTitle(year),
    weekdays: weekdayNames(weekStart, locale, 'long'),
    weekdaysShort: weekdayNames(weekStart, locale, 'narrow'),
    months: sheets,
    listed,
    outside,
  };
}
