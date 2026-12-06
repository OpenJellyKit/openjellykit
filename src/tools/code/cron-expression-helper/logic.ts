import { ToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

const loadParser = lazyLib(() => import('cron-parser'));
const loadDescriber = lazyLib(() => import('cronstrue'));

const MACROS = new Set([
  '@yearly',
  '@annually',
  '@monthly',
  '@weekly',
  '@daily',
  '@midnight',
  '@hourly',
]);

export type Shape = { kind: 'macro' } | { kind: 'fields'; parts: string[]; seconds: boolean };

/** Checks the overall shape before any library is loaded, so typos get a plain answer. */
export function shapeOf(expression: string): Shape {
  const value = expression.trim();
  if (value === '') throw new ToolError(s.empty);
  const lower = value.toLowerCase();
  if (lower === '@reboot') throw new ToolError(s.reboot);
  if (MACROS.has(lower)) return { kind: 'macro' };
  const parts = value.split(/\s+/);
  if (parts.length !== 5 && parts.length !== 6) throw new ToolError(s.fieldCount(parts.length));
  return { kind: 'fields', parts, seconds: parts.length === 6 };
}

/** Replaces one of the five standard fields (0 = minute … 4 = day of week). */
export function withField(expression: string, index: number, value: string): string {
  const parts = expression.trim().split(/\s+/).filter(Boolean);
  const seconds = parts.length === 6;
  const base = parts.length === 5 || seconds ? parts : ['*', '*', '*', '*', '*'];
  const next = [...base];
  next[index + (seconds ? 1 : 0)] = value.replace(/\s+/g, '') || '*';
  return next.join(' ');
}

function libraryMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^Error:\s*/, '');
}

export type Schedule = {
  expression: string;
  description: string;
  runs: Date[];
  shape: Shape;
};

export type ScheduleOptions = {
  /** IANA zone, or undefined for the device's own. */
  zone?: string;
  count: number;
  use24: boolean;
  now?: Date;
};

const HORIZON_MS = 5 * 366 * 24 * 3600 * 1000;

export function zoneIsKnown(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export async function computeSchedule(
  expression: string,
  options: ScheduleOptions,
  signal?: AbortSignal,
): Promise<Schedule> {
  const shape = shapeOf(expression);
  const value = expression.trim();
  if (options.zone && !zoneIsKnown(options.zone)) throw new ToolError(s.badZone(options.zone));
  const [{ CronExpressionParser }, describer] = await Promise.all([loadParser(), loadDescriber()]);
  signal?.throwIfAborted();

  let description: string;
  let iterator: ReturnType<typeof CronExpressionParser.parse>;
  try {
    description = describer.default.toString(value, {
      use24HourTimeFormat: options.use24,
      throwExceptionOnParseError: true,
    });
    iterator = CronExpressionParser.parse(value, {
      currentDate: options.now ?? new Date(),
      tz: options.zone,
    });
  } catch (error) {
    if (/Invalid explicit day of month/i.test(libraryMessage(error))) throw new ToolError(s.never);
    throw new ToolError(s.invalid, { detail: libraryMessage(error) });
  }

  const start = (options.now ?? new Date()).getTime();
  const runs: Date[] = [];
  const count = Math.max(1, Math.min(50, Math.floor(options.count)));
  while (runs.length < count) {
    let next: Date;
    try {
      next = iterator.next().toDate();
    } catch {
      break;
    }
    if (next.getTime() - start > HORIZON_MS) break;
    runs.push(next);
  }
  if (runs.length === 0) throw new ToolError(s.never);
  return { expression: value, description, runs, shape };
}

/** "Mon, 9 Mar 2026, 09:30" in the zone, with seconds for six-field expressions. */
export function formatRun(
  date: Date,
  zone: string | undefined,
  use24: boolean,
  seconds: boolean,
): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
    hourCycle: use24 ? 'h23' : 'h12',
  }).format(date);
}

export function formatUtc(date: Date, seconds: boolean): string {
  const iso = date.toISOString();
  return code`${iso.slice(0, 10)} ${iso.slice(11, seconds ? 19 : 16)}`;
}

const FIELD_INFO = [
  { label: s.minute, allowed: s.allowedMinute },
  { label: s.hour, allowed: s.allowedHour },
  { label: s.dayOfMonth, allowed: s.allowedDayOfMonth },
  { label: s.month, allowed: s.allowedMonth },
  { label: s.dayOfWeek, allowed: s.allowedDayOfWeek },
];

export function scheduleReadout(
  schedule: Schedule,
  zoneName: string,
  zone: string | undefined,
  options: Pick<ScheduleOptions, 'count' | 'use24'>,
): Readout {
  const seconds = schedule.shape.kind === 'fields' && schedule.shape.seconds;
  const sections: ReadoutSection[] = [];
  if (schedule.shape.kind === 'fields') {
    const parts = schedule.shape.parts;
    const offset = seconds ? 1 : 0;
    const info = seconds
      ? [{ label: s.second, allowed: s.allowedSecond }, ...FIELD_INFO]
      : FIELD_INFO;
    sections.push({
      kind: 'table',
      title: s.fields,
      columns: [s.field, s.value, s.allowed],
      rows: info.map((entry, index) => [entry.label, parts[index] ?? '', entry.allowed]),
    });
    const dom = parts[2 + offset];
    const dow = parts[4 + offset];
    if (dom !== undefined && dow !== undefined && !/^[*?]$/.test(dom) && !/^[*?]$/.test(dow)) {
      sections.push({ kind: 'note', tone: 'info', text: s.dayOrNote });
    }
  }
  sections.push({
    kind: 'table',
    title: s.nextRuns(zoneName),
    columns: [s.index, s.when, s.utc],
    rows: schedule.runs.map((run, index) => [
      String(index + 1),
      formatRun(run, zone, options.use24, seconds),
      formatUtc(run, seconds),
    ]),
    numeric: [0],
  });
  if (schedule.runs.length < options.count) {
    sections.push({ kind: 'note', tone: 'info', text: s.fewer(schedule.runs.length) });
  }
  return { summary: { tone: 'ok', text: schedule.description }, sections };
}
