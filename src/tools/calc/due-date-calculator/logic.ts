import {
  addDays,
  formatDate,
  localDate,
  longDate,
  parseDate,
  toDayNumber,
  type CalendarDate,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** A pregnancy is dated as 280 days (40 weeks) from the first day of the last period. */
export const TERM_DAYS = 280;
/** Progress is shown up to 44 weeks; beyond that the date cannot be a current pregnancy. */
export const MAX_PROGRESS_DAYS = 44 * 7;

/**
 * Days from the entered date back to gestational day 0. A day-3 embryo is
 * transferred at the equivalent of 2 weeks 3 days, a day-5 embryo at 2 weeks 5 days.
 */
function offsetToStart(inputs: Inputs): number {
  switch (inputs.method) {
    case 'conception':
      return -14;
    case 'ivf3':
      return -17;
    case 'ivf5':
      return -19;
    default: {
      const cycle = inputs.cycleLength;
      if (!Number.isFinite(cycle) || cycle < 20 || cycle > 45) throw new ToolError(s.cycleRange);
      // Naegele's rule assumes ovulation on day 14 of a 28-day cycle; a longer cycle moves it later.
      return Math.round(cycle) - 28;
    }
  }
}

function checkedDate(text: string): CalendarDate {
  const date = parseDate(text);
  if (date.year < 1900 || date.year > 2200) throw new ToolError(s.yearRange);
  return date;
}

export type Pregnancy = {
  start: CalendarDate;
  conception: CalendarDate;
  due: CalendarDate;
  on: CalendarDate;
  /** Days from gestational day 0 to `on`; negative before it. */
  elapsedDays: number;
};

export function pregnancy(inputs: Inputs, today: CalendarDate): Pregnancy {
  const entered = checkedDate(inputs.date);
  const on = inputs.asOf.trim() ? checkedDate(inputs.asOf) : today;
  const start = addDays(entered, offsetToStart(inputs));
  return {
    start,
    conception: addDays(start, 14),
    due: addDays(start, TERM_DAYS),
    on,
    elapsedDays: toDayNumber(on) - toDayNumber(start),
  };
}

export function trimester(elapsedDays: number): 1 | 2 | 3 {
  if (elapsedDays < 14 * 7) return 1;
  if (elapsedDays < 28 * 7) return 2;
  return 3;
}

const MILESTONES: readonly [label: string, weeks: number][] = [
  [s.mConception, 2],
  [s.mSecond, 14],
  [s.mThird, 28],
  [s.mEarlyTerm, 37],
  [s.mFullTerm, 39],
  [s.mDue, 40],
  [s.mLateTerm, 41],
  [s.mPostTerm, 42],
];

export function calculate(
  inputs: Inputs,
  today: CalendarDate = localDate(Date.now()),
  locale?: string,
): Readout {
  const p = pregnancy(inputs, today);
  const show = (date: CalendarDate) => longDate(date, locale);
  const stats = [{ label: s.dueDate, value: formatDate(p.due), hint: show(p.due) }];
  const notes: ReadoutSection[] = [];

  if (p.elapsedDays < 0) {
    notes.push({ kind: 'note', tone: 'info', text: s.notStarted });
  } else if (p.elapsedDays > MAX_PROGRESS_DAYS) {
    notes.push({ kind: 'note', tone: 'warn', text: s.longPast });
  } else {
    const remaining = TERM_DAYS - p.elapsedDays;
    const names = [s.trimester1, s.trimester2, s.trimester3];
    stats.push(
      {
        label: s.progress,
        value: s.progressValue(Math.floor(p.elapsedDays / 7), p.elapsedDays % 7),
        hint: s.progressHint(formatDate(p.on)),
      },
      { label: s.trimester, value: names[trimester(p.elapsedDays) - 1] ?? '', hint: '' },
      {
        label: s.toGo,
        value:
          remaining > 0
            ? s.daysToGo(remaining)
            : remaining === 0
              ? s.dueToday
              : s.daysPast(-remaining),
        hint: '',
      },
    );
  }

  return {
    summary: { tone: 'ok', text: s.summary(show(p.due)) },
    sections: [
      { kind: 'stats', stats: stats.map(({ hint, ...rest }) => (hint ? { ...rest, hint } : rest)) },
      {
        kind: 'rows',
        title: s.datesTitle,
        rows: [
          { label: s.startDate, value: formatDate(p.start), hint: s.startHint },
          { label: s.conceptionDate, value: formatDate(p.conception) },
        ],
      },
      {
        kind: 'table',
        title: s.milestonesTitle,
        columns: [s.columnMilestone, s.columnWeek, s.columnDate],
        rows: MILESTONES.map(([label, weeks]) => [
          label,
          s.weekValue(weeks, 0),
          formatDate(addDays(p.start, weeks * 7)),
        ]),
      },
      ...notes,
      { kind: 'note', tone: 'info', text: s.disclaimer },
    ],
  };
}
