/**
 * Time-zone arithmetic on top of the browser's own IANA database (Intl).
 *
 * Instants are milliseconds since the Unix epoch. A "wall time" is what a clock
 * on the wall in a zone shows. Offsets are kept in milliseconds because many
 * zones had offsets with seconds in them before standard time was adopted.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type CalendarDate = { year: number; month: number; day: number };
export type ClockTime = { hour: number; minute: number };
export type WallTime = CalendarDate &
  ClockTime & {
    second: number;
    /** 0 is Sunday. */
    weekday: number;
  };

export const UTC = 'UTC';
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY_MS = 24 * HOUR;

/** Milliseconds for a wall time read as if it were UTC. Date.UTC maps years 0–99 to 1900–1999. */
export function utcMs(year: number, month: number, day: number, hour = 0, minute = 0, second = 0) {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        era: 'short',
      });
    } catch {
      throw new ToolError(s.unknownZone(zone), { detail: s.zoneHint });
    }
    formatters.set(zone, formatter);
  }
  return formatter;
}

export function isValidZone(zone: string): boolean {
  if (!zone) return false;
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

/** The zone this device is set to, or UTC when the browser will not say. */
export function localZone(): string {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isValidZone(zone) ? zone : UTC;
  } catch {
    return UTC;
  }
}

/**
 * Every zone the browser knows, sorted, with UTC first. Browsers without
 * `Intl.supportedValuesOf` (older Safari) get UTC and the device's own zone;
 * any other valid name can still be used where a tool accepts typed names.
 */
export function supportedZones(): string[] {
  const intl = Intl as typeof Intl & { supportedValuesOf?: (key: string) => string[] };
  let zones: string[] = [];
  try {
    zones = intl.supportedValuesOf?.('timeZone') ?? [];
  } catch {
    zones = [];
  }
  const set = new Set(zones.filter((zone) => zone !== UTC && zone !== 'Etc/UTC'));
  const local = localZone();
  if (local !== UTC) set.add(local);
  return [UTC, ...[...set].sort()];
}

/** What a wall clock in `zone` shows at `instant`. */
export function wallTime(zone: string, instant: number): WallTime {
  const parts = formatterFor(zone).formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  let year = Number(read('year'));
  if (read('era').startsWith('B')) year = 1 - year;
  const month = Number(read('month'));
  const day = Number(read('day'));
  return {
    year,
    month,
    day,
    hour: Number(read('hour')) % 24,
    minute: Number(read('minute')),
    second: Number(read('second')),
    weekday: new Date(utcMs(year, month, day)).getUTCDay(),
  };
}

/** How far `zone` is ahead of UTC at `instant`, in milliseconds. */
export function offsetMs(zone: string, instant: number): number {
  const wall = wallTime(zone, instant);
  const whole = Math.floor(instant / 1000) * 1000;
  return utcMs(wall.year, wall.month, wall.day, wall.hour, wall.minute, wall.second) - whole;
}

export type Resolved = {
  instant: number;
  /**
   * `exact`: the wall time happens once. `gap`: the clocks skipped it (spring
   * forward), so the instant is the moment it would have been, which the clocks
   * show as later. `ambiguous`: it happened twice (fall back); `instant` is the
   * first and `later` the second.
   */
  kind: 'exact' | 'gap' | 'ambiguous';
  later?: number;
};

/** The instant at which a wall clock in `zone` shows the given date and time. */
export function wallToInstant(zone: string, date: CalendarDate, time: ClockTime): Resolved {
  const wall = utcMs(date.year, date.month, date.day, time.hour, time.minute);
  const before = offsetMs(zone, wall - DAY_MS);
  const after = offsetMs(zone, wall + DAY_MS);
  const candidates = [...new Set([before, after])]
    .map((offset) => wall - offset)
    .filter((instant) => offsetMs(zone, instant) === wall - instant)
    .sort((a, b) => a - b);
  const [first, second] = candidates;
  if (first === undefined) return { instant: wall - before, kind: 'gap' };
  if (second !== undefined) return { instant: first, kind: 'ambiguous', later: second };
  return { instant: first, kind: 'exact' };
}

/** "UTC+05:30", "UTC−03:00", "UTC". Rounded to the minute. */
export function formatOffset(offset: number): string {
  const minutes = Math.round(offset / MINUTE);
  if (minutes === 0) return UTC;
  const sign = minutes > 0 ? '+' : '−';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${UTC}${sign}${hh}:${mm}`;
}

/** "+5:30 h", "−3 h", "0 h": a difference between two offsets, for people. */
export function formatDifference(difference: number): string {
  const minutes = Math.round(difference / MINUTE);
  const sign = minutes > 0 ? '+' : minutes < 0 ? '−' : '';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return rest === 0 ? `${sign}${hours} h` : `${sign}${hours}:${String(rest).padStart(2, '0')} h`;
}

/** The place in a zone id, readable: "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function zoneCity(zone: string): string {
  const last = zone.split('/').pop() ?? zone;
  return last.replace(/_/g, ' ');
}

/** "Buenos Aires (America/Argentina)" style label for menus. */
export function zoneLabel(zone: string): string {
  const slash = zone.lastIndexOf('/');
  if (slash < 0) return zone;
  return `${zoneCity(zone)} (${zone.slice(0, slash).replace(/_/g, ' ')})`;
}

const pad = (value: number, width = 2) => String(value).padStart(width, '0');

/** "2026-07-01". */
export function formatDate(date: CalendarDate): string {
  return `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`;
}

/** "09:05". */
export function formatTime(time: ClockTime): string {
  return `${pad(time.hour)}:${pad(time.minute)}`;
}

/** Reads "2026-07-01" (also with / or . between the parts). */
export function parseDate(text: string): CalendarDate {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.enterADate, { detail: s.dateShape });
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (!match) throw new ToolError(s.notADate(trimmed), { detail: s.dateShape });
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 1000) throw new ToolError(s.yearRange);
  const check = new Date(utcMs(year, month, day));
  if (
    month < 1 ||
    month > 12 ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCFullYear() !== year
  ) {
    throw new ToolError(s.noSuchDay(trimmed));
  }
  return { year, month, day };
}

/** Reads "14:30", "9:05" or "0930" on a 24-hour clock. */
export function parseTime(text: string): ClockTime {
  const trimmed = text.trim();
  if (!trimmed) throw new ToolError(s.enterATime, { detail: s.timeShape });
  const match = /^(\d{1,2}):?(\d{2})$/.exec(trimmed);
  if (!match) throw new ToolError(s.notATime(trimmed), { detail: s.timeShape });
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new ToolError(s.notATime(trimmed), { detail: s.timeShape });
  return { hour, minute };
}

/** Whole calendar days from one date to another (negative when `b` is earlier). */
export function daysBetween(a: CalendarDate, b: CalendarDate): number {
  return Math.round((utcMs(b.year, b.month, b.day) - utcMs(a.year, a.month, a.day)) / DAY_MS);
}

/*
 * Clock changes and zone names. Everything below is read from the browser's
 * own time-zone data, never from a table of rules, so it is as current as the
 * browser and knows about zones that have dropped or adopted daylight saving.
 */

/** A moment at which a zone's offset from UTC changes. */
export type ClockChange = {
  /** The first instant (whole second) on the new offset. */
  instant: number;
  offsetBefore: number;
  offsetAfter: number;
  /** What the clocks read as they change, on the old offset (02:00 when they spring forward to 03:00). */
  before: WallTime;
  /** What they read just after, on the new offset. */
  after: WallTime;
};

/** How far `nextClockChange` and `previousClockChange` look by default: a year and a day. */
export const CHANGE_HORIZON_MS = 366 * DAY_MS;

/*
 * Offsets are sampled a week apart and the change is then found to the second
 * by bisection: about 75 lookups for a year, instead of one per day or hour.
 * Two changes less than a week apart that cancel each other out would be missed;
 * daylight saving rules keep their changes months apart.
 */
const SAMPLE_STEP_MS = 7 * DAY_MS;

/**
 * The furthest any search looks, whatever horizon it is given: ten years and
 * ten days, about 520 lookups. A horizon that is not a number counts as none.
 */
export const MAX_CHANGE_HORIZON_MS = 10 * CHANGE_HORIZON_MS;

/*
 * The furthest instant from the epoch, either way, that these functions take:
 * a day inside what a Date can hold (8.64e15 ms), so that the wall time in any
 * zone (offsets reach about ±15 h with old local mean times) is a Date too.
 */
const LAST_INSTANT = 8.64e15 - DAY_MS;

function checkedInstant(instant: number): number {
  if (!Number.isFinite(instant) || Math.abs(instant) > LAST_INSTANT) {
    throw new ToolError(s.outOfRange);
  }
  return instant;
}

const wholeSeconds = (span: number) =>
  Number.isNaN(span)
    ? 0
    : Math.floor(Math.min(Math.max(0, span), MAX_CHANGE_HORIZON_MS) / 1000) * 1000;

function wallAtOffset(instant: number, offset: number): WallTime {
  const date = new Date(instant + offset);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    weekday: date.getUTCDay(),
  };
}

/** The change between `lo` (on one offset) and `hi` (on another), both whole seconds, lo < hi. */
function changeBetween(zone: string, lo: number, hi: number): ClockChange {
  const offsetBefore = offsetMs(zone, lo);
  let a = lo;
  let b = hi;
  while (b - a > 1000) {
    const mid = a + Math.floor((b - a) / 2000) * 1000;
    if (offsetMs(zone, mid) === offsetBefore) a = mid;
    else b = mid;
  }
  const offsetAfter = offsetMs(zone, b);
  return {
    instant: b,
    offsetBefore,
    offsetAfter,
    before: wallAtOffset(b, offsetBefore),
    after: wallAtOffset(b, offsetAfter),
  };
}

/**
 * The first change of `zone`'s offset strictly after `from`, looking no further
 * than `horizon` ahead; `undefined` when the clocks do not change in that time.
 */
export function nextClockChange(
  zone: string,
  from: number,
  horizon = CHANGE_HORIZON_MS,
): ClockChange | undefined {
  const start = Math.floor(checkedInstant(from) / 1000) * 1000;
  const end = Math.min(start + wholeSeconds(horizon), LAST_INSTANT);
  const current = offsetMs(zone, start);
  let previous = start;
  while (previous < end) {
    const sample = Math.min(previous + SAMPLE_STEP_MS, end);
    if (offsetMs(zone, sample) !== current) return changeBetween(zone, previous, sample);
    previous = sample;
  }
  return undefined;
}

/**
 * The last change of `zone`'s offset at or before `from`, looking no further
 * than `horizon` back; `undefined` when there was none in that time.
 */
export function previousClockChange(
  zone: string,
  from: number,
  horizon = CHANGE_HORIZON_MS,
): ClockChange | undefined {
  const start = Math.floor(checkedInstant(from) / 1000) * 1000;
  const end = Math.max(start - wholeSeconds(horizon), -LAST_INSTANT);
  const current = offsetMs(zone, start);
  let later = start;
  while (later > end) {
    const sample = Math.max(later - SAMPLE_STEP_MS, end);
    if (offsetMs(zone, sample) !== current) return changeBetween(zone, sample, later);
    later = sample;
  }
  return undefined;
}

export type DaylightSaving = {
  /**
   * The zone moves its clocks forward for part of the year: within a year
   * either side of the instant, one change went or goes forward and the other
   * back. False for a zone that has never had daylight saving, one that has
   * dropped it, and one whose offset changed once for good.
   */
  observed: boolean;
  /** Daylight (summer) time is in force at the instant. Never true when not observed. */
  inEffect: boolean;
  /** The offset at the instant. */
  offset: number;
  /** The offset outside daylight saving: the same as `offset` unless `inEffect`. */
  standardOffset: number;
  /** The last change at or before the instant, within a year. */
  previous?: ClockChange;
  /** The next change after the instant, within a year. */
  next?: ClockChange;
};

/** Whether `zone` keeps daylight saving time around `instant`, and whether it is in force. */
export function daylightSaving(zone: string, instant: number): DaylightSaving {
  checkedInstant(instant);
  const offset = offsetMs(zone, instant);
  const previous = previousClockChange(zone, instant);
  const next = nextClockChange(zone, instant);
  const direction = (change: ClockChange) => Math.sign(change.offsetAfter - change.offsetBefore);
  const observed =
    previous !== undefined && next !== undefined && direction(previous) === -direction(next);
  const inEffect = observed && next !== undefined && direction(next) < 0;
  return {
    observed,
    inEffect,
    offset,
    standardOffset: inEffect && next ? next.offsetAfter : offset,
    ...(previous ? { previous } : {}),
    ...(next ? { next } : {}),
  };
}

export type ZoneNames = {
  /**
   * The short name in force, such as "CST" or "CEST". Left out when the
   * browser offers only an offset in its place ("GMT-6", "GMT+5:30"), which
   * browsers do for many zones and which differs between them.
   */
  short?: string;
  /** The long name in force, such as "Central Standard Time"; left out when it is only an offset. */
  long?: string;
};

const nameFormatters = new Map<string, Intl.DateTimeFormat | null>();

function zoneNamePart(zone: string, style: 'short' | 'long', locale: string, instant: number) {
  const key = `${locale}\u0000${style}\u0000${zone}`;
  let formatter = nameFormatters.get(key);
  if (formatter === undefined) {
    try {
      formatter = new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: style });
    } catch {
      formatter = null;
    }
    nameFormatters.set(key, formatter);
  }
  const name = formatter
    ?.formatToParts(new Date(instant))
    .find((part) => part.type === 'timeZoneName')
    ?.value.trim();
  // A real name has no digits; "GMT-6", "UTC+05:30" and "+03" are offsets in disguise.
  return name && !/\d/.test(name) ? name : undefined;
}

/** The names of the time `zone` keeps at `instant`, as the browser gives them in `locale`. */
export function zoneNames(zone: string, instant: number, locale = 'en-US'): ZoneNames {
  formatterFor(zone);
  checkedInstant(instant);
  const short = zoneNamePart(zone, 'short', locale, instant);
  const long = zoneNamePart(zone, 'long', locale, instant);
  return { ...(short ? { short } : {}), ...(long ? { long } : {}) };
}
