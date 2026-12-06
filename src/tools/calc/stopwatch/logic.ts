import { formatClock } from '@/engines/timer-clock';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export const MAX_LAPS = 999;

/**
 * A stopwatch as data. Time is never counted by ticks: while running it is
 * the time banked from earlier runs plus `now − startedAt`.
 */
export type Watch = {
  startedAt: number | null;
  /** Milliseconds banked from runs that have been stopped. */
  banked: number;
  /** Total elapsed time at each lap press, in order. */
  splits: number[];
};

export const INITIAL_WATCH: Watch = { startedAt: null, banked: 0, splits: [] };

export function isRunning(watch: Watch): boolean {
  return watch.startedAt !== null;
}

export function elapsed(watch: Watch, now: number): number {
  return watch.banked + (watch.startedAt === null ? 0 : Math.max(0, now - watch.startedAt));
}

export function startWatch(watch: Watch, now: number): Watch {
  return watch.startedAt === null ? { ...watch, startedAt: now } : watch;
}

export function stopWatch(watch: Watch, now: number): Watch {
  if (watch.startedAt === null) return watch;
  return { ...watch, banked: elapsed(watch, now), startedAt: null };
}

export function lapWatch(watch: Watch, now: number): Watch {
  if (watch.startedAt === null) throw new ToolError(s.notRunning);
  if (watch.splits.length >= MAX_LAPS) throw new ToolError(s.tooManyLaps(MAX_LAPS));
  return { ...watch, splits: [...watch.splits, elapsed(watch, now)] };
}

export type LapRow = {
  index: number;
  lap: number;
  split: number;
  mark: 'fastest' | 'slowest' | null;
};

/** Each lap's own time and running total, with the fastest and slowest marked once there is a choice. */
export function lapRows(splits: readonly number[]): LapRow[] {
  const laps = splits.map((split, index) => split - (splits[index - 1] ?? 0));
  const distinct = new Set(laps).size > 1;
  const fastest = distinct ? Math.min(...laps) : Number.NaN;
  const slowest = distinct ? Math.max(...laps) : Number.NaN;
  return laps.map((lap, index) => ({
    index: index + 1,
    lap,
    split: splits[index] ?? 0,
    mark: lap === fastest ? 'fastest' : lap === slowest ? 'slowest' : null,
  }));
}

export function clockText(ms: number): string {
  return formatClock(ms, { centis: true });
}

const seconds = (ms: number) => (Math.floor(ms) / 1000).toFixed(3);

/** Laps as CSV with clock-style and plain-seconds columns, for spreadsheets. */
export function lapsCsv(splits: readonly number[]): string {
  const rows = lapRows(splits).map((row) =>
    [
      row.index,
      clockText(row.lap),
      clockText(row.split),
      seconds(row.lap),
      seconds(row.split),
    ].join(','),
  );
  return [s.csvHeader, ...rows].join('\r\n') + '\r\n';
}
