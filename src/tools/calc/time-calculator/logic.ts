import {
  clockTime,
  DAY,
  formatClock,
  formatIsoDuration,
  HOUR,
  MINUTE,
  parseDuration,
  parseTimeOfDay,
  SECOND,
  type ClockTime,
} from '@/engines/time-span';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export function formatTime(time: ClockTime, clock12: boolean): string {
  const format = clock12 ? s.time12 : s.time24;
  return format(time.hour, time.minute, time.second, time.millisecond);
}

export function dayLabel(offset: number): string {
  if (offset === 0) return s.sameDay;
  if (offset === 1) return s.nextDay;
  if (offset === -1) return s.previousDay;
  return offset > 0 ? s.daysLater(offset) : s.daysEarlier(-offset);
}

/** A time of day moved by a duration: where the clock lands, and on which day. */
export function shiftTime(start: string, amount: string, subtract: boolean): ClockTime {
  const from = parseTimeOfDay(start);
  const by = parseDuration(amount, 'minutes');
  return clockTime(from + (subtract ? -by : by));
}

/**
 * The length of time from one time of day to the next. An end before the start
 * is read as the next day, as with a night shift.
 */
export function timeBetween(start: string, end: string): { ms: number; overnight: boolean } {
  const from = parseTimeOfDay(start);
  const to = parseTimeOfDay(end);
  return to >= from
    ? { ms: to - from, overnight: false }
    : { ms: to + DAY - from, overnight: true };
}

function shiftReadout(inputs: Inputs): Readout {
  const subtract = inputs.operation === 'subtract';
  const result = shiftTime(inputs.start, inputs.amount, subtract);
  const startTime = clockTime(parseTimeOfDay(inputs.start));
  const by = parseDuration(inputs.amount, 'minutes');
  const text = formatTime(result, inputs.clock12);
  const day = dayLabel(result.dayOffset);
  const summary = subtract ? s.shiftSummaryMinus : s.shiftSummary;
  return {
    summary: {
      tone: 'info',
      text: summary(formatTime(startTime, inputs.clock12), formatClock(by), text, day),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.resultTime, value: text },
          { label: s.day, value: day },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.clockTimes, value: formatTime(result, false), mono: true, copy: true },
          { label: s.clock12Times, value: formatTime(result, true), mono: true, copy: true },
        ],
      },
    ],
  };
}

function betweenReadout(inputs: Inputs): Readout {
  const { ms, overnight } = timeBetween(inputs.start, inputs.end);
  const start = formatTime(clockTime(parseTimeOfDay(inputs.start)), inputs.clock12);
  const end = formatTime(clockTime(parseTimeOfDay(inputs.end)), inputs.clock12);
  const notes: ReadoutSection[] = overnight
    ? [{ kind: 'note', tone: 'info', text: s.overnight }]
    : [];
  return {
    summary: { tone: 'info', text: s.betweenSummary(start, end, formatClock(ms)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: formatClock(ms) },
          { label: s.decimalHours, value: formatNumber(ms / HOUR, 4) },
          { label: s.totalMinutes, value: formatNumber(ms / MINUTE, 3) },
          { label: s.totalSeconds, value: formatNumber(ms / SECOND, 3) },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.details,
        rows: [{ label: s.iso, value: formatIsoDuration(ms), mono: true, copy: true }],
      },
    ],
  };
}

export function calculate(inputs: Inputs): Readout {
  return inputs.mode === 'between' ? betweenReadout(inputs) : shiftReadout(inputs);
}
