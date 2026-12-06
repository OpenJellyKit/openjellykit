import {
  deviceClock,
  formatIsoWeek,
  formatOrdinalDate,
  parseDateTime,
  type LocalClock,
} from '@/engines/calendar-date';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

export type Environment = {
  nowMs: number;
  /** Minutes east of UTC on the device at the given instant. */
  offsetAt: (ms: number) => number;
  /** IANA name of the device's zone, when known. */
  zoneName?: string;
  clock: LocalClock;
};

export function browserEnvironment(): Environment {
  return {
    nowMs: Date.now(),
    offsetAt: (ms) => -new Date(ms).getTimezoneOffset(),
    zoneName: Intl.DateTimeFormat().resolvedOptions().timeZone,
    clock: deviceClock,
  };
}

export type Source = 'seconds' | 'milliseconds' | 'written' | 'local' | 'utc' | 'now';

const DAY_MS = 86_400_000;

/** Reads a Unix timestamp (seconds or milliseconds) or an ISO style date and time. */
export function readInstant(
  input: string,
  readAs: Inputs['readAs'],
  env: Environment,
): { ms: number; source: Source } {
  const text = input.trim();
  if (/^[+-]?\d+(\.\d+)?$/.test(text)) {
    const digits = text.replace(/^[+-]/, '').split('.')[0]?.length ?? 0;
    if (digits > 14) throw new ToolError(s.numberTooLong, { detail: s.numberTooLongHint });
    const value = Number(text);
    return digits <= 11
      ? { ms: Math.round(value * 1000), source: 'seconds' }
      : { ms: Math.round(value), source: 'milliseconds' };
  }
  if (/^now$/i.test(text)) return { ms: env.nowMs, source: 'now' };
  const parsed = parseDateTime(text, readAs, env.nowMs, env.clock);
  return { ms: parsed.ms, source: parsed.zoneSource === 'written' ? 'written' : readAs };
}

const pad = (value: number, length = 2) =>
  String(Math.trunc(Math.abs(value))).padStart(length, '0');

function offsetText(minutesEast: number, colon: boolean): string {
  const sign = minutesEast < 0 ? '-' : '+';
  return `${sign}${pad(minutesEast / 60)}${colon ? ':' : ''}${pad(minutesEast % 60)}`;
}

/** The calendar and clock fields of an instant as seen at an offset from UTC. */
function wall(ms: number, minutesEast: number) {
  const date = new Date(ms + minutesEast * 60_000);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    millisecond: date.getUTCMilliseconds(),
    weekday: date.getUTCDay(),
  };
}

// RFC 2822 and HTTP dates use these English abbreviations as fixed protocol tokens.
const DAY_NAMES = code`Sun Mon Tue Wed Thu Fri Sat`.split(' ');
const MONTH_NAMES = code`Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec`.split(' ');

export type Formats = {
  iso: string;
  isoUtc: string;
  isoBasic: string;
  rfc3339: string;
  rfc2822: string;
  http: string;
  unixSeconds: string;
  unixMs: string;
  weekDate: string;
  ordinal: string;
  spreadsheet: string;
};

/** Every machine format of one instant, in UTC (offset 0) or at the given offset. */
export function machineFormats(ms: number, minutesEast: number): Formats {
  const w = wall(ms, minutesEast);
  const u = wall(ms, 0);
  if (w.year < 1 || w.year > 9999 || u.year < 1 || u.year > 9999) {
    throw new ToolError(s.outOfRange);
  }
  const date = `${pad(w.year, 4)}-${pad(w.month)}-${pad(w.day)}`;
  const time = `${pad(w.hour)}:${pad(w.minute)}:${pad(w.second)}`;
  const fraction = w.millisecond ? `.${pad(w.millisecond, 3)}` : '';
  const zone = minutesEast === 0 ? 'Z' : offsetText(minutesEast, true);
  const utcTime = `${pad(u.hour)}:${pad(u.minute)}:${pad(u.second)}`;
  const calendar = { year: w.year, month: w.month, day: w.day };
  const serial = (ms + minutesEast * 60_000) / DAY_MS + 25_569;
  return {
    iso: `${date}T${time}${fraction}${zone}`,
    isoUtc: `${pad(u.year, 4)}-${pad(u.month)}-${pad(u.day)}T${utcTime}.${pad(u.millisecond, 3)}Z`,
    isoBasic: code`${date.replaceAll('-', '')}T${time.replaceAll(':', '')}${minutesEast === 0 ? 'Z' : offsetText(minutesEast, false)}`,
    rfc3339: `${date}T${time}${fraction}${zone}`,
    rfc2822: code`${DAY_NAMES[w.weekday]}, ${w.day} ${MONTH_NAMES[w.month - 1]} ${pad(w.year, 4)} ${time} ${offsetText(minutesEast, false)}`,
    http: code`${DAY_NAMES[u.weekday]}, ${pad(u.day)} ${MONTH_NAMES[u.month - 1]} ${pad(u.year, 4)} ${utcTime} GMT`,
    unixSeconds: String(Math.floor(ms / 1000)),
    unixMs: String(ms),
    weekDate: formatIsoWeek(calendar),
    ordinal: formatOrdinalDate(calendar),
    spreadsheet: String(Math.round(serial * 1e8) / 1e8),
  };
}

const SOURCE_TEXT: Record<Exclude<Source, 'local'>, string> = {
  seconds: s.readAsSeconds,
  milliseconds: s.readAsMilliseconds,
  written: s.readWithZone,
  utc: s.readInUtc,
  now: s.readNow,
};

export function calculate(inputs: Inputs, env: Environment = browserEnvironment()): Readout {
  const { ms, source } = readInstant(inputs.value, inputs.readAs, env);
  if (!Number.isFinite(ms)) throw new ToolError(s.outOfRange);
  const showUtc = inputs.showIn === 'utc';
  const offset = showUtc ? 0 : env.offsetAt(ms);
  const f = machineFormats(ms, offset);
  const zoneName = showUtc ? s.utc : (env.zoneName ?? s.local);
  if (typeof Intl.DateTimeFormat !== 'function') throw new ToolError(s.noIntl);
  const locale = inputs.locale === 'browser' ? undefined : inputs.locale;
  const styles = [
    ['full', s.full],
    ['long', s.long],
    ['medium', s.medium],
    ['short', s.short],
  ] as const;
  return {
    summary: {
      tone: 'info',
      text: source === 'local' ? s.readInLocal(env.zoneName ?? s.local) : SOURCE_TEXT[source],
    },
    sections: [
      {
        kind: 'rows',
        title: s.zoneTitle(zoneName),
        rows: [
          { label: s.iso, value: f.iso, mono: true, copy: true },
          { label: s.rfc3339, value: f.rfc3339, mono: true, copy: true },
          { label: s.rfc2822, value: f.rfc2822, mono: true, copy: true },
          { label: s.isoBasic, value: f.isoBasic, mono: true, copy: true },
          { label: s.weekDate, value: f.weekDate, mono: true, copy: true },
          { label: s.ordinal, value: f.ordinal, mono: true, copy: true },
          {
            label: s.spreadsheet,
            value: f.spreadsheet,
            mono: true,
            copy: true,
            hint: s.spreadsheetHint,
          },
        ],
      },
      {
        kind: 'rows',
        title: s.localeFormats,
        rows: styles.map(([style, label]) => ({
          label,
          value: new Intl.DateTimeFormat(locale, {
            dateStyle: style,
            timeStyle: style === 'full' ? 'long' : style,
            timeZone: showUtc ? 'UTC' : undefined,
          }).format(ms),
          copy: true,
        })),
      },
      {
        kind: 'rows',
        title: s.standards,
        rows: [
          { label: s.unixSeconds, value: f.unixSeconds, mono: true, copy: true },
          { label: s.unixMs, value: f.unixMs, mono: true, copy: true },
          { label: s.isoUtc, value: f.isoUtc, mono: true, copy: true },
          { label: s.http, value: f.http, mono: true, copy: true },
        ],
      },
    ],
  };
}
