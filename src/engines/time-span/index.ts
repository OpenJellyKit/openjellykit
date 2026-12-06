/**
 * Time-span engine: lengths of time in whole milliseconds, read from the ways
 * people write them (1h 30m, 1:30:00, 90 min, PT1H30M) and written back out.
 *
 * Used by the duration calculator and the time calculator. Integers throughout,
 * so adding many spans never drifts the way floating-point hours would.
 */
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

/** About 31,700 years: far beyond any real span, well inside exact integers. */
export const MAX_SPAN_MS = 1e15;

export type BareUnit = 'seconds' | 'minutes' | 'hours';

const BARE_UNIT_MS: Record<BareUnit, number> = { seconds: SECOND, minutes: MINUTE, hours: HOUR };

const UNIT_MS = new Map<string, number>([
  ...['w', 'wk', 'wks', 'week', 'weeks'].map((u) => [u, WEEK] as const),
  ...['d', 'day', 'days'].map((u) => [u, DAY] as const),
  ...['h', 'hr', 'hrs', 'hour', 'hours'].map((u) => [u, HOUR] as const),
  ...['m', 'min', 'mins', 'minute', 'minutes'].map((u) => [u, MINUTE] as const),
  ...['s', 'sec', 'secs', 'second', 'seconds'].map((u) => [u, SECOND] as const),
  ...['ms', 'msec', 'msecs', 'millisecond', 'milliseconds'].map((u) => [u, 1] as const),
]);

const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
const CLOCK = /^(\d+):(\d{1,2})(?::(\d{1,2})(?:[.,](\d{1,3}))?)?$/;
const PLAIN = new RegExp(`^${NUMBER}$`);
const ISO = new RegExp(
  `^P(?:(${NUMBER})W)?(?:(${NUMBER})D)?(?:T(?=\\d)(?:(${NUMBER})H)?(?:(${NUMBER})M)?(?:(${NUMBER})S)?)?$`,
  'i',
);
const ISO_CALENDAR = /^P[^T]*[YM]/i;
const UNIT_PART = /(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)/y;
const SEPARATOR = /(?:\s|,|\+|\band\b)*/y;

const toNumber = (text: string) => Number(text.replace(',', '.'));

function checked(ms: number): number {
  if (!Number.isFinite(ms) || Math.abs(ms) > MAX_SPAN_MS) throw new ToolError(s.tooLong);
  return ms;
}

function parseUnits(text: string): number | undefined {
  let total = 0;
  let index = 0;
  let parts = 0;
  while (index < text.length) {
    SEPARATOR.lastIndex = index;
    SEPARATOR.exec(text);
    index = SEPARATOR.lastIndex;
    if (index >= text.length) break;
    UNIT_PART.lastIndex = index;
    const match = UNIT_PART.exec(text);
    if (!match) return undefined;
    const [, amount = '', unit = ''] = match;
    const size = UNIT_MS.get(unit.toLowerCase());
    if (size === undefined) throw new ToolError(s.unknownUnit(unit), { detail: s.unknownUnitHint });
    total += Math.round(toNumber(amount) * size);
    index = UNIT_PART.lastIndex;
    parts += 1;
  }
  return parts > 0 ? total : undefined;
}

/**
 * Reads one length of time and returns it in milliseconds. Accepts units
 * (2h 15m, 1.5 hours, 3d4h), a clock (1:30 is an hour and a half, 1:30:15.5
 * adds seconds), ISO 8601 (PT1H30M, P2DT3H, P1W) and a bare number, read in
 * `bareUnit`. A leading minus makes it negative.
 */
export function parseDuration(input: string, bareUnit: BareUnit = 'seconds'): number {
  const trimmed = input.trim();
  if (!trimmed) throw new ToolError(s.enterDuration);
  const sign = trimmed.startsWith('-') || trimmed.startsWith('−') ? -1 : 1;
  const text = trimmed.replace(/^[-−+]\s*/, '');
  const fail = () => new ToolError(s.notADuration(trimmed), { detail: s.durationHint });

  if (PLAIN.test(text)) return checked(sign * Math.round(toNumber(text) * BARE_UNIT_MS[bareUnit]));

  const clock = CLOCK.exec(text);
  if (clock) {
    const [, h = '0', m = '0', sec = '0', fraction = ''] = clock;
    if (Number(m) > 59 || Number(sec) > 59) {
      throw new ToolError(s.clockPart(trimmed), { detail: s.clockPartHint });
    }
    const ms =
      Number(h) * HOUR +
      Number(m) * MINUTE +
      Number(sec) * SECOND +
      Number(fraction.padEnd(3, '0'));
    return checked(sign * ms);
  }

  if (/^P/i.test(text)) {
    if (ISO_CALENDAR.test(text)) {
      throw new ToolError(s.calendarUnits, { detail: s.calendarUnitsHint });
    }
    const iso = ISO.exec(text);
    if (!iso || text.length < 3 || /T$/i.test(text)) throw fail();
    const sizes = [WEEK, DAY, HOUR, MINUTE, SECOND];
    let total = 0;
    sizes.forEach((size, index) => {
      const value = iso[index + 1];
      if (value !== undefined) total += Math.round(toNumber(value) * size);
    });
    return checked(sign * total);
  }

  const units = parseUnits(text);
  if (units === undefined) throw fail();
  return checked(sign * units);
}

export type SpanParts = {
  sign: 1 | -1;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  milliseconds: number;
};

export function splitSpan(ms: number): SpanParts {
  const sign = ms < 0 ? -1 : 1;
  let rest = Math.abs(Math.round(ms));
  const days = Math.floor(rest / DAY);
  rest -= days * DAY;
  const hours = Math.floor(rest / HOUR);
  rest -= hours * HOUR;
  const minutes = Math.floor(rest / MINUTE);
  rest -= minutes * MINUTE;
  const seconds = Math.floor(rest / SECOND);
  return { sign, days, hours, minutes, seconds, milliseconds: rest - seconds * SECOND };
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** 1:30:00, 26:05:09.250, -0:00:30. Hours keep counting past 24. */
export function formatClock(ms: number): string {
  const p = splitSpan(ms);
  const hours = p.days * 24 + p.hours;
  const fraction = p.milliseconds ? `.${pad(p.milliseconds, 3)}` : '';
  return `${p.sign < 0 ? '-' : ''}${hours}:${pad(p.minutes)}:${pad(p.seconds)}${fraction}`;
}

/**
 * ISO 8601 duration in hours, minutes and seconds (PT26H5M9.25S). Days are left
 * out on purpose: a calendar day is not always 24 hours. ISO 8601 has no
 * negative durations; a leading minus is the common extension.
 */
export function formatIsoDuration(ms: number): string {
  const p = splitSpan(ms);
  const hours = p.days * 24 + p.hours;
  const seconds = p.milliseconds
    ? `${p.seconds}.${pad(p.milliseconds, 3).replace(/0+$/, '')}`
    : String(p.seconds);
  let body = '';
  if (hours) body += `${hours}H`;
  if (p.minutes) body += `${p.minutes}M`;
  if (p.seconds || p.milliseconds) body += `${seconds}S`;
  return `${p.sign < 0 ? '-' : ''}PT${body || '0S'}`;
}

const TIME_OF_DAY =
  /^(\d{1,2})(?::(\d{2})(?::(\d{2})(?:[.,](\d{1,3}))?)?)?\s*([ap])?\.?\s*(?:m\.?)?$/i;

/** Reads 14:30, 14:30:15, 2:30 pm, 2pm or 12 a.m. as milliseconds after midnight. */
export function parseTimeOfDay(input: string): number {
  const text = input.trim();
  if (!text) throw new ToolError(s.enterTime);
  const fail = () => new ToolError(s.notATime(text), { detail: s.timeHint });
  const match = TIME_OF_DAY.exec(text);
  if (!match) throw fail();
  const [, h = '', m, sec, fraction = '', meridiem] = match;
  // A bare number with no colon and no am/pm is too ambiguous to read.
  if (m === undefined && meridiem === undefined) throw fail();
  // "2:30 m" is not a time; the optional m only follows a or p.
  if (meridiem === undefined && /m\.?$/i.test(text)) throw fail();
  let hour = Number(h);
  const minute = Number(m ?? 0);
  const second = Number(sec ?? 0);
  if (minute > 59 || second > 59) throw fail();
  if (meridiem) {
    if (hour < 1 || hour > 12) throw fail();
    hour = (hour % 12) + (meridiem.toLowerCase() === 'p' ? 12 : 0);
  } else if (hour > 23) {
    throw fail();
  }
  return hour * HOUR + minute * MINUTE + second * SECOND + Number(fraction.padEnd(3, '0'));
}

export type ClockTime = {
  /** Whole days moved from the starting day: -1 is the day before, 1 the day after. */
  dayOffset: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
};

/** Where a count of milliseconds from midnight lands on the clock, and on which day. */
export function clockTime(msFromMidnight: number): ClockTime {
  const dayOffset = Math.floor(msFromMidnight / DAY);
  const p = splitSpan(msFromMidnight - dayOffset * DAY);
  return {
    dayOffset,
    hour: p.hours,
    minute: p.minutes,
    second: p.seconds,
    millisecond: p.milliseconds,
  };
}
