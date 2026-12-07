import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { s } from './strings';

export type TimestampUnit = 'seconds' | 'milliseconds' | 'microseconds' | 'nanoseconds';

export type ParsedInstant = {
  /** Milliseconds since the Unix epoch. */
  ms: number;
  /**
   * How the input was understood. `date-utc` and `date-local` are ISO dates
   * with no offset, whose zone was implied; `date` is every other date.
   */
  source: TimestampUnit | 'date' | 'date-utc' | 'date-local';
};

/*
 * ECMAScript reads its ISO format in two ways when no offset is written: a date
 * alone is midnight UTC, a date with a time is local. Other formats are left to
 * the browser, so nothing is claimed about them.
 */
const ISO_DATE_ALONE = /^(?:[+-]\d{6}|\d{4})-\d{2}(?:-\d{2})?$/;
const ISO_TIME_WITHOUT_OFFSET =
  /^(?:[+-]\d{6}|\d{4})(?:-\d{2}){0,2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const ISO_SPACE_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})(?:T|\s+)(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?:\s*([Zz]|[+-]\d{2}:?\d{2}))?$/;
/** A nanosecond timestamp within JavaScript's Date range has at most 22 digits. */
const MAX_TIMESTAMP_DIGITS = 25;

function dateSource(text: string): ParsedInstant['source'] {
  if (ISO_DATE_ALONE.test(text)) return 'date-utc';
  if (ISO_TIME_WITHOUT_OFFSET.test(text)) return 'date-local';
  return 'date';
}

/** Reads a Unix timestamp (any common precision) or a date string. */
export function parseInstant(input: string, nowMs: number = Date.now()): ParsedInstant {
  const text = input.trim();
  if (!text) throw new ToolError(s.enterATimestampOrA);
  if (/^now$/i.test(text)) return { ms: nowMs, source: 'date' };

  if (/^[+-]?\d+(\.\d+)?$/.test(text)) {
    const digits = text.replace(/^[+-]/, '').split('.')[0]?.length ?? 0;
    if (digits > MAX_TIMESTAMP_DIGITS) throw new ToolError(s.thatMomentIsOutside);
    const value = Number(text);
    let parsed: ParsedInstant;
    if (digits <= 11) parsed = { ms: value * 1000, source: 'seconds' };
    else if (digits <= 14) parsed = { ms: value, source: 'milliseconds' };
    else if (digits <= 17) parsed = { ms: value / 1000, source: 'microseconds' };
    else
      parsed = {
        ms: Number(BigInt(text.split('.')[0] ?? '0') / 1_000_000n),
        source: 'nanoseconds',
      };
    return check(parsed);
  }

  const normalized = text.replace(
    ISO_SPACE_DATE_TIME,
    (_, date: string, time: string, offset?: string) =>
      `${date}T${time}${offset ? offset.toUpperCase() : ''}`,
  );
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) {
    throw new ToolError(s.thatCouldNotBe, {
      detail: s.tryANumberSuch,
    });
  }
  return check({ ms, source: dateSource(normalized) });
}

/** The range a JavaScript Date can represent: ±100,000,000 days from the epoch. */
const MAX_MS = 8.64e15;

function assertRepresentable(ms: number): void {
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_MS) {
    throw new ToolError(s.thatMomentIsOutside);
  }
}

function check(parsed: ParsedInstant): ParsedInstant {
  assertRepresentable(parsed.ms);
  return parsed;
}

const pad = (value: number, length = 2) =>
  String(Math.trunc(Math.abs(value))).padStart(length, '0');

/** "+02:00" for an offset of 120 minutes east of UTC. */
export function formatOffset(minutesEast: number): string {
  const sign = minutesEast < 0 ? '-' : '+';
  return `${sign}${pad(minutesEast / 60)}:${pad(minutesEast % 60)}`;
}

/** A year as toISOString writes it: four digits, or a sign and six outside 0000 to 9999. */
function isoYear(year: number): string {
  if (year >= 0 && year <= 9999) return pad(year, 4);
  return `${year < 0 ? '-' : '+'}${pad(year, 6)}`;
}

/** ISO 8601 with a numeric offset, e.g. 2026-01-01T02:00:00+02:00. */
export function isoWithOffset(ms: number, minutesEast: number): string {
  // Local time is the instant moved by the offset, which at either end of the
  // range is a moment no Date can hold.
  const shifted = ms + minutesEast * 60_000;
  assertRepresentable(shifted);
  // Cut at the fraction rather than at a fixed length: the year is six digits
  // and a sign outside 0000 to 9999.
  const local = new Date(shifted).toISOString().replace(/\.\d{3}Z$/, '');
  return `${local}${formatOffset(minutesEast)}`;
}

const DAYS = [s.sunday, s.monday, s.tuesday, s.wednesday, s.thursday, s.friday, s.saturday];

const DAY_MS = 86_400_000;

/** Days before the first of each month, in a year that is not a leap year. */
const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/*
 * The two functions below count from the calendar fields of the instant itself.
 * Rebuilding dates from a year with Date.UTC goes wrong twice: it reads years
 * 0 to 99 as 1900 to 1999, and 1 January of the earliest year a Date can hold
 * is itself out of range.
 */

export function dayOfYear(ms: number): number {
  const date = new Date(ms);
  const month = date.getUTCMonth();
  const leapDay = month > 1 && isLeapYear(date.getUTCFullYear()) ? 1 : 0;
  return (DAYS_BEFORE_MONTH[month] ?? 0) + date.getUTCDate() + leapDay;
}

/** ISO 8601 week number and week-year, computed in UTC. */
export function isoWeek(ms: number): { year: number; week: number } {
  // A week belongs to the year its Thursday falls in.
  const thursday = ms + (4 - (new Date(ms).getUTCDay() || 7)) * DAY_MS;
  return {
    year: new Date(thursday).getUTCFullYear(),
    week: Math.ceil(dayOfYear(thursday) / 7),
  };
}

export function relative(ms: number, nowMs: number): string {
  const diff = ms - nowMs;
  const seconds = Math.abs(diff) / 1000;
  const steps: [number, (count: number) => string][] = [
    [31_556_952, s.years],
    [2_629_746, s.months],
    [86_400, s.days],
    [3600, s.hours],
    [60, s.minutes],
    [1, s.seconds],
  ];
  for (const [size, unit] of steps) {
    if (seconds >= size) {
      const text = unit(Math.floor(seconds / size));
      return diff >= 0 ? s.inTime(text) : s.ago(text);
    }
  }
  return s.now;
}

const SOURCE_TEXT: Record<ParsedInstant['source'], string> = {
  seconds: s.readAsAUnix,
  milliseconds: s.readAsAUnix3,
  microseconds: s.readAsAUnix4,
  nanoseconds: s.readAsAUnix2,
  date: s.readAsADate,
  'date-utc': s.readAsADateUtc,
  'date-local': s.readAsADateLocal,
};

export type TimestampEnvironment = {
  nowMs: number;
  /** Minutes east of UTC at the given instant. */
  offsetAt: (ms: number) => number;
  /** IANA name of the local zone, when known. */
  zoneName?: string;
};

export function browserEnvironment(): TimestampEnvironment {
  return {
    nowMs: Date.now(),
    offsetAt: (ms) => -new Date(ms).getTimezoneOffset(),
    zoneName: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function timestampReadout(
  input: string,
  environment: TimestampEnvironment = browserEnvironment(),
): Readout {
  const { ms, source } = parseInstant(input, environment.nowMs);
  const date = new Date(ms);
  const offset = environment.offsetAt(ms);
  const week = isoWeek(ms);
  const seconds = Math.floor(ms / 1000);
  return {
    summary: {
      tone: 'info',
      text: s.thatIs(SOURCE_TEXT[source], relative(ms, environment.nowMs)),
    },
    sections: [
      {
        kind: 'rows',
        title: s.unixTime,
        rows: [
          { label: s.secondsLabel, value: String(seconds), mono: true, copy: true },
          { label: s.milliseconds, value: String(Math.trunc(ms)), mono: true, copy: true },
        ],
      },
      {
        kind: 'rows',
        title: 'UTC',
        rows: [
          { label: 'ISO 8601', value: date.toISOString(), mono: true, copy: true },
          {
            label: 'RFC 2822',
            value: date.toUTCString().replace('GMT', '+0000'),
            mono: true,
            copy: true,
          },
          { label: s.day, value: s.dayOfTheYear(DAYS[date.getUTCDay()], dayOfYear(ms)) },
          { label: s.isoWeek, value: `${isoYear(week.year)}-W${pad(week.week)}`, mono: true },
        ],
      },
      {
        kind: 'rows',
        title: environment.zoneName ? s.yourTimeZone2(environment.zoneName) : s.yourTimeZone,
        rows: [
          { label: 'ISO 8601', value: isoWithOffset(ms, offset), mono: true, copy: true },
          { label: s.utcOffset, value: formatOffset(offset), mono: true },
        ],
      },
    ],
  };
}
