import { deviceClock, parseDateTime, type LocalClock } from '@/engines/calendar-date';
import { splitSpan } from '@/engines/time-span';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { LANGUAGES, type Inputs } from './options';
import { s } from './strings';

export type Unit = 'second' | 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year';

const DAY = 86_400_000;

/** Average lengths: a month is 1/12 of a Gregorian year, a year 365.2425 days. */
export const UNIT_MS: Record<Unit, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: DAY,
  week: 7 * DAY,
  month: (365.2425 / 12) * DAY,
  year: 365.2425 * DAY,
};

/** Each unit is used while the rounded amount stays below this; then the next unit takes over. */
const AUTO_LIMIT: [Unit, number][] = [
  ['second', 60],
  ['minute', 60],
  ['hour', 24],
  ['day', 7],
  ['week', 5],
  ['month', 12],
  ['year', Infinity],
];

/** Rounds half away from zero, so the past and the future round alike, and never gives "-0". */
const roundAmount = (value: number) => Math.sign(value) * Math.round(Math.abs(value)) || 0;

/** The unit and whole amount that describe a length of time (signed: negative is the past). */
export function pickUnit(diffMs: number, unit: Inputs['unit']): { unit: Unit; value: number } {
  if (unit !== 'auto') return { unit, value: roundAmount(diffMs / UNIT_MS[unit]) };
  for (const [candidate, limit] of AUTO_LIMIT) {
    const value = roundAmount(diffMs / UNIT_MS[candidate]);
    if (Math.abs(value) < limit) return { unit: candidate, value };
  }
  // Unreachable: the last limit is Infinity. An identifier for Intl, not language.
  // eslint-disable-next-line toolbox/no-hardcoded-strings
  return { unit: 'year', value: roundAmount(diffMs / UNIT_MS.year) };
}

export function phrase(
  value: number,
  unit: Unit,
  options: { locale?: string; numeric: Inputs['numeric']; style: Inputs['style'] },
): string {
  if (typeof Intl.RelativeTimeFormat !== 'function') throw new ToolError(s.noRelativeTime);
  return new Intl.RelativeTimeFormat(options.locale, {
    numeric: options.numeric,
    style: options.style,
  }).format(value, unit);
}

export type Environment = { nowMs: number; clock: LocalClock };

export function browserEnvironment(): Environment {
  return { nowMs: Date.now(), clock: deviceClock };
}

const MIN_MS = -62_135_596_800_000; // 0001-01-01T00:00:00Z
const MAX_MS = 253_402_300_799_999; // 9999-12-31T23:59:59.999Z

function readMoment(text: string, readAs: Inputs['readAs'], env: Environment): number {
  const trimmed = text.trim();
  const ms = /^[+-]?\d{1,11}$/.test(trimmed)
    ? Number(trimmed) * 1000
    : parseDateTime(trimmed, readAs, env.nowMs, env.clock).ms;
  if (ms < MIN_MS || ms > MAX_MS) throw new ToolError(s.outOfRange);
  return ms;
}

export function relativeTime(inputs: Inputs, env: Environment = browserEnvironment()) {
  const target = readMoment(inputs.target, inputs.readAs, env);
  const base = inputs.base.trim() ? readMoment(inputs.base, inputs.readAs, env) : env.nowMs;
  const diffMs = target - base;
  return { target, base, diffMs, ...pickUnit(diffMs, inputs.unit) };
}

export function calculate(inputs: Inputs, env: Environment = browserEnvironment()): Readout {
  const result = relativeTime(inputs, env);
  const locale = inputs.locale === 'browser' ? undefined : inputs.locale;
  const options = { numeric: inputs.numeric, style: inputs.style };
  const text = phrase(result.value, result.unit, { ...options, locale });
  const p = splitSpan(result.diffMs);
  const exact = s.exactValue(p.days, p.hours, p.minutes, p.seconds);
  const direction = result.diffMs > 0 ? s.future : result.diffMs < 0 ? s.past : s.same;
  return {
    summary: { tone: 'info', text },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.phrase, value: text },
          { label: s.exact, value: exact },
          { label: s.direction, value: direction },
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.lengthsNote },
      {
        kind: 'table',
        title: s.inLanguages,
        columns: [s.languageColumn, s.phraseColumn],
        rows: Object.entries(LANGUAGES).map(([code, name]) => [
          name,
          phrase(result.value, result.unit, { ...options, locale: code }),
        ]),
      },
      {
        kind: 'rows',
        title: s.moments,
        rows: [
          { label: s.targetUtc, value: new Date(result.target).toISOString(), mono: true },
          { label: s.baseUtc, value: new Date(result.base).toISOString(), mono: true },
        ],
      },
    ],
  };
}
