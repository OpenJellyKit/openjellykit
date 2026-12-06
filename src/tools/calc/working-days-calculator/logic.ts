import {
  countWorkdays,
  formatDate,
  fromDayNumber,
  isoWeekday,
  longDate,
  parseDate,
  toDayNumber,
  weekdayName,
  weekendDays,
  type CalendarDate,
} from '@/engines/calendar-date';
import { isToolError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { countryHolidays, type Country, type Holiday } from './holidays';
import { MAX_HOLIDAY_TEXT, type Inputs } from './options';
import { s } from './strings';

/** Reads the person's own list: one date per line, an optional name after it. */
export function parseHolidayList(text: string): Holiday[] {
  const out: Holiday[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const [, first = '', rest = ''] = /^(\S+)\s*(.*)$/.exec(line) ?? [];
    let date: CalendarDate;
    try {
      date = parseDate(first);
    } catch (error) {
      if (!isToolError(error)) throw error;
      throw new ToolError(s.badLine(index + 1, line), { detail: error.message });
    }
    out.push({ date, name: rest.trim() });
  });
  return out;
}

export type HolidayEntry = { day: number; name: string; onWeekend: boolean };

export type WorkingDays = {
  from: CalendarDate;
  to: CalendarDate;
  backwards: boolean;
  workdays: number;
  calendarDays: number;
  weekendDays: number;
  holidaysOff: number;
  holidays: HolidayEntry[];
};

export function workingDays(inputs: Inputs): WorkingDays {
  const start = parseDate(inputs.start);
  const end = parseDate(inputs.end);
  const own = parseHolidayList(inputs.holidays);
  const backwards = toDayNumber(end) < toDayNumber(start);
  const [from, to] = backwards ? [end, start] : [start, end];
  const first = toDayNumber(from);
  const last = toDayNumber(to) - (inputs.includeEnd ? 0 : 1);
  const weekend = weekendDays(inputs.weekend);

  const byDay = new Map<number, string>();
  if (inputs.country !== 'none') {
    for (const holiday of countryHolidays(inputs.country, first, last)) {
      byDay.set(toDayNumber(holiday.date), holiday.name);
    }
  }
  for (const holiday of own) {
    const day = toDayNumber(holiday.date);
    if (day < first || day > last) continue;
    byDay.set(day, holiday.name || byDay.get(day) || '');
  }

  const counts = countWorkdays(first, last, weekend, new Set(byDay.keys()));
  const holidays = [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .map(([day, name]) => ({
      day,
      name,
      onWeekend: weekend.has(isoWeekday(fromDayNumber(day))),
    }));
  return {
    from,
    to,
    backwards,
    workdays: counts.workdays,
    calendarDays: counts.calendarDays,
    weekendDays: counts.weekendDays,
    holidaysOff: counts.holidays,
    holidays,
  };
}

/**
 * The chosen country's holidays for the period, as lines for the person's own
 * list, followed by what the list already holds. Undefined when there is
 * nothing to copy or the result would not fit in the list.
 */
export function holidayListText(inputs: Inputs): string | undefined {
  if (inputs.country === 'none') return undefined;
  try {
    const a = toDayNumber(parseDate(inputs.start));
    const b = toDayNumber(parseDate(inputs.end));
    const lines = countryHolidays(inputs.country as Country, Math.min(a, b), Math.max(a, b)).map(
      (holiday) => `${formatDate(holiday.date)} ${holiday.name}`,
    );
    if (!lines.length) return undefined;
    const existing = inputs.holidays.trim();
    const text = [...lines, ...(existing ? [existing] : [])].join('\n');
    return text.length <= MAX_HOLIDAY_TEXT ? text : undefined;
  } catch (error) {
    if (isToolError(error)) return undefined;
    throw error;
  }
}

/** A table renders every row it is given; beyond this the rest are summarised. */
const MAX_TABLE_ROWS = 300;

const COUNTRY_NOTE: Record<Country, string> = {
  us: s.usNote,
  gb: s.observedNote,
  de: s.deNote,
  fr: s.frNote,
};

export function calculate(inputs: Inputs, locale?: string): Readout {
  const result = workingDays(inputs);
  const count = s.workingDaysCount(result.workdays);
  const from = longDate(result.from, locale);
  const to = longDate(result.to, locale);
  const notes: ReadoutSection[] = [];
  if (inputs.country !== 'none') {
    notes.push({ kind: 'note', tone: 'neutral', text: COUNTRY_NOTE[inputs.country] });
    if (inputs.country !== 'gb')
      notes.push({ kind: 'note', tone: 'neutral', text: s.observedNote });
  }
  const shown = result.holidays.slice(0, MAX_TABLE_ROWS);
  const table: ReadoutSection[] = shown.length
    ? [
        {
          kind: 'table',
          title: s.holidaysInPeriod,
          columns: [s.date, s.day, s.name, s.effect],
          rows: shown.map((holiday) => {
            const date = fromDayNumber(holiday.day);
            return [
              formatDate(date),
              weekdayName(date, locale),
              holiday.name || s.unnamed,
              holiday.onWeekend ? s.onWeekend : s.takenOff,
            ];
          }),
        },
      ]
    : [];
  if (result.holidays.length > shown.length) {
    table.push({
      kind: 'note',
      tone: 'info',
      text: s.moreHolidays(shown.length, result.holidays.length),
    });
  }
  return {
    summary: {
      tone: 'info',
      text: result.backwards ? s.summaryBackwards(count, from, to) : s.summary(count, from, to),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.workingDays, value: formatNumber(result.workdays, 0) },
          { label: s.calendarDays, value: formatNumber(result.calendarDays, 0) },
          { label: s.weekendDays, value: formatNumber(result.weekendDays, 0) },
          { label: s.holidaysOff, value: formatNumber(result.holidaysOff, 0) },
        ],
      },
      ...table,
      ...notes,
    ],
  };
}
