import { DAY, HOUR, MINUTE, parseDuration, parseTimeOfDay } from '@/engines/time-span';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_SHIFTS = 200;

export type Shift = {
  line: number;
  label: string;
  /** Milliseconds after midnight, after rounding. */
  start: number;
  /** Milliseconds after midnight of the starting day; above a day for an overnight shift. */
  end: number;
  breakMs: number;
  workedMs: number;
  overnight: boolean;
};

const AM_PM = /(\d)\s+([ap])\.?\s*(m\.?)?(?=[\s,;-]|$)/gi;

function rethrow(line: number, error: unknown): never {
  if (error instanceof ToolError) {
    throw new ToolError(s.lineError(line, error.message), { detail: error.detail });
  }
  throw error;
}

/** Reads one line: an optional day label, a time in, a time out and an optional break. */
export function parseShift(text: string, line: number, roundMinutes: number): Shift {
  const match = /^([^\d]*)([\s\S]*)$/.exec(text.trim());
  const label = (match?.[1] ?? '')
    .trim()
    .replace(/[:,;\-–—]+$/, '')
    .trim();
  const rest = (match?.[2] ?? '')
    .replace(/[–—]/g, '-')
    .replace(AM_PM, '$1$2$3')
    .replace(/\bto\b/gi, ' ')
    .replace(/[-,;]/g, ' ')
    .trim();
  const tokens = rest ? rest.split(/\s+/) : [];
  if (tokens.length < 2 || tokens.length > 3) {
    throw new ToolError(s.lineProblem(line, text.trim()), { detail: s.lineHint });
  }
  const [inText = '', outText = '', breakText] = tokens;
  let rawStart: number;
  let rawEnd: number;
  let breakMs = 0;
  try {
    rawStart = parseTimeOfDay(inText);
    rawEnd = parseTimeOfDay(outText);
    if (breakText !== undefined) breakMs = parseDuration(breakText, 'minutes');
  } catch (error) {
    rethrow(line, error);
  }
  if (rawStart === rawEnd) throw new ToolError(s.sameTime(line));
  if (breakMs < 0) throw new ToolError(s.negativeBreak(line));
  const overnight = rawEnd < rawStart;
  const unit = roundMinutes * MINUTE;
  const round = (ms: number) => (unit > 0 ? Math.round(ms / unit) * unit : ms);
  const start = round(rawStart);
  const end = round(rawEnd + (overnight ? DAY : 0));
  const span = end - start;
  if (breakMs > 0 && breakMs >= span) throw new ToolError(s.breakTooLong(line));
  return { line, label, start, end, breakMs, workedMs: span - breakMs, overnight };
}

export function parseShifts(text: string, roundMinutes: number): Shift[] {
  const shifts: Shift[] = [];
  text.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    if (shifts.length >= MAX_SHIFTS) throw new ToolError(s.tooManyShifts(MAX_SHIFTS));
    shifts.push(parseShift(trimmed, index + 1, roundMinutes));
  });
  if (shifts.length === 0) throw new ToolError(s.enterShifts);
  return shifts;
}

export type DayTotal = { label: string; workedMs: number; overtimeMs: number };

export type TimeCard = {
  shifts: Shift[];
  totalMs: number;
  regularMs: number;
  overtimeMs: number;
  days: DayTotal[];
  /** Undefined when no rate was given. */
  pay?: { regular: number; overtime: number; total: number };
};

export function timeCard(inputs: Inputs): TimeCard {
  const roundMinutes = inputs.rounding === 'none' ? 0 : Number(inputs.rounding);
  const shifts = parseShifts(inputs.shifts, roundMinutes);
  const totalMs = shifts.reduce((sum, shift) => sum + shift.workedMs, 0);

  const byDay = new Map<string, DayTotal>();
  shifts.forEach((shift) => {
    // A line without a day is a day of its own, so it never merges with another.
    const key = shift.label ? shift.label.toLowerCase() : `\u0000${shift.line}`;
    const day = byDay.get(key) ?? {
      label: shift.label || s.shiftNumber(shift.line),
      workedMs: 0,
      overtimeMs: 0,
    };
    day.workedMs += shift.workedMs;
    byDay.set(key, day);
  });
  const days = [...byDay.values()];

  let overtimeMs = 0;
  if (inputs.overtime === 'weekly') {
    const threshold = Math.max(0, inputs.weeklyThreshold || 0) * HOUR;
    overtimeMs = Math.max(0, totalMs - threshold);
  } else if (inputs.overtime === 'daily') {
    const threshold = Math.max(0, inputs.dailyThreshold || 0) * HOUR;
    days.forEach((day) => {
      day.overtimeMs = Math.max(0, day.workedMs - threshold);
      overtimeMs += day.overtimeMs;
    });
  }
  const regularMs = totalMs - overtimeMs;

  const rate = Number.isFinite(inputs.rate) ? inputs.rate : 0;
  let pay: TimeCard['pay'];
  if (rate > 0) {
    const multiplier = Number.isFinite(inputs.multiplier) ? inputs.multiplier : 1;
    const regular = (regularMs / HOUR) * rate;
    const overtime = (overtimeMs / HOUR) * rate * multiplier;
    pay = { regular, overtime, total: regular + overtime };
  }
  return { shifts, totalMs, regularMs, overtimeMs, days, pay };
}

/** Hours and minutes, rounded to the nearest minute: 38:45. */
export function hoursMinutes(ms: number): string {
  const minutes = Math.round(ms / MINUTE);
  return s.hm(Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0'));
}

function clock(ms: number): string {
  const minutes = Math.round(ms / MINUTE) % (24 * 60);
  const text = s.hm(Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0'));
  return ms >= DAY ? s.nextDay(text) : text;
}

const money = (value: number) => formatFixed(value, 2);

export function calculate(inputs: Inputs): Readout {
  const card = timeCard(inputs);
  const stats = [
    {
      label: s.total,
      value: hoursMinutes(card.totalMs),
      hint: s.decimalHint(formatFixed(card.totalMs / HOUR, 2)),
    },
  ];
  if (inputs.overtime !== 'none') {
    stats.push(
      {
        label: s.regular,
        value: hoursMinutes(card.regularMs),
        hint: s.decimalHint(formatFixed(card.regularMs / HOUR, 2)),
      },
      {
        label: s.overtimeHours,
        value: hoursMinutes(card.overtimeMs),
        hint: s.decimalHint(formatFixed(card.overtimeMs / HOUR, 2)),
      },
    );
  }
  if (card.pay) {
    stats.push({
      label: s.pay,
      value: money(card.pay.total),
      hint: s.payHint(money(card.pay.regular), money(card.pay.overtime)),
    });
  }

  const sections: ReadoutSection[] = [
    { kind: 'stats', stats },
    {
      kind: 'table',
      title: s.tableTitle,
      columns: [s.columnDay, s.columnIn, s.columnOut, s.columnBreak, s.columnHours],
      numeric: [4],
      rows: card.shifts.map((shift) => [
        shift.label || s.shiftNumber(shift.line),
        clock(shift.start),
        clock(shift.end),
        s.minutes(formatNumber(shift.breakMs / MINUTE, 1)),
        hoursMinutes(shift.workedMs),
      ]),
    },
  ];
  if (inputs.overtime === 'daily') {
    sections.push(
      {
        kind: 'table',
        title: s.daysTitle,
        columns: [s.columnDay, s.columnHours, s.overtimeHours],
        numeric: [1, 2],
        rows: card.days.map((day) => [
          day.label,
          hoursMinutes(day.workedMs),
          hoursMinutes(day.overtimeMs),
        ]),
      },
      { kind: 'note', tone: 'info', text: s.dailyNote },
    );
  }
  if (card.shifts.some((shift) => shift.overnight)) {
    sections.push({ kind: 'note', tone: 'info', text: s.overnightNote });
  }
  return {
    summary: { tone: 'ok', text: s.summary(hoursMinutes(card.totalMs), card.shifts.length) },
    sections,
  };
}
