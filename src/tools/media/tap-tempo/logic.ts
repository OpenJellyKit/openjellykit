import { clamp, formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import {
  MAX_AVERAGED,
  MAX_RESET_SECONDS,
  MIN_AVERAGED,
  MIN_GAP_MS,
  MIN_RESET_SECONDS,
} from './limits';
import type { Inputs } from './options';
import { s } from './strings';

/**
 * The taps of the current run: the most recent times, in milliseconds on a
 * monotonic clock (`performance.now()`), and how many taps the run has had.
 */
export type TapSeries = { readonly times: readonly number[]; readonly count: number };

export const NO_TAPS: TapSeries = { times: [], count: 0 };

/** Taps per run kept in memory: enough for the largest average offered. */
const KEPT = MAX_AVERAGED;

/** The pause after which the next tap starts a new run, in milliseconds. */
export function resetMs(inputs: Pick<Inputs, 'resetAfter'>): number {
  const seconds = Number.isFinite(inputs.resetAfter) ? inputs.resetAfter : MIN_RESET_SECONDS;
  return clamp(seconds, MIN_RESET_SECONDS, MAX_RESET_SECONDS) * 1000;
}

/** How many taps the tempo is averaged over, kept within the stated range. */
export function averagedOver(inputs: Pick<Inputs, 'averaged'>): number {
  const count = Number.isFinite(inputs.averaged) ? Math.round(inputs.averaged) : MIN_AVERAGED;
  return clamp(count, MIN_AVERAGED, MAX_AVERAGED);
}

/**
 * Adds a tap made at `now`. A tap after a pause longer than `pauseMs`, or one
 * whose time is earlier than the last (a clock that was reset), starts a new
 * run. A tap within `MIN_GAP_MS` of the last is the same tap registered
 * twice and is ignored.
 */
export function addTap(series: TapSeries, now: number, pauseMs: number): TapSeries {
  if (!Number.isFinite(now)) return series;
  const last = series.times.at(-1);
  if (last === undefined || now < last || now - last > pauseMs) return { times: [now], count: 1 };
  if (now - last < MIN_GAP_MS) return series;
  return { times: [...series.times, now].slice(-KEPT), count: series.count + 1 };
}

/**
 * When a tap happened: the event's own time stamp, on the clock of
 * `performance.now()`, so that a busy page does not move the beat to when its
 * handler ran. A stamp that is missing or not on that clock gives `now`.
 */
export function tapTime(stamp: number, now: number): number {
  return Number.isFinite(stamp) && stamp > 0 && stamp <= now ? stamp : now;
}

/** True once the pause after the last tap is long enough that the next tap starts again. */
export function hasLapsed(series: TapSeries, now: number, pauseMs: number): boolean {
  const last = series.times.at(-1);
  return last !== undefined && now - last > pauseMs;
}

export type Tempo = {
  /** Beats a minute from the mean interval, unrounded. */
  bpm: number;
  /** Mean time between the taps used, in milliseconds. */
  intervalMs: number;
  /** Taps the mean is taken over (at most the number asked for). */
  used: number;
  /** Taps in the run so far. */
  count: number;
  /** Standard deviation of those intervals, in milliseconds. */
  deviationMs: number;
  /** The deviation as a share of the mean interval (0.02 is 2 %). */
  spread: number;
};

/**
 * The tempo of the last `averaged` taps: 60,000 divided by the mean interval
 * between them. The mean of consecutive intervals is the span from the first
 * to the last tap divided by their number. Null until there are two taps.
 */
export function tempoOf(series: TapSeries, averaged: number): Tempo | null {
  const times = series.times.slice(-Math.max(2, averaged));
  const first = times[0];
  const last = times.at(-1);
  if (times.length < 2 || first === undefined || last === undefined || last <= first) return null;
  const intervals = times.length - 1;
  const intervalMs = (last - first) / intervals;
  let squares = 0;
  for (let index = 1; index < times.length; index++) {
    const gap = (times[index] ?? 0) - (times[index - 1] ?? 0);
    squares += (gap - intervalMs) ** 2;
  }
  const deviationMs = Math.sqrt(squares / intervals);
  return {
    bpm: 60_000 / intervalMs,
    intervalMs,
    used: times.length,
    count: series.count,
    deviationMs,
    spread: deviationMs / intervalMs,
  };
}

export type Steadiness = 'steady' | 'fair' | 'uneven' | 'unknown';

/**
 * A word for how even the taps were. Two taps make one interval, which says
 * nothing about evenness. Within 3 % is about what a practised hand keeps;
 * past 8 % the tempo shown is a rough guide.
 */
export function steadinessOf(tempo: Tempo): Steadiness {
  if (tempo.used < 3) return 'unknown';
  if (tempo.spread <= 0.03) return 'steady';
  if (tempo.spread <= 0.08) return 'fair';
  return 'uneven';
}

const STEADINESS_WORDS: Record<Steadiness, string> = {
  steady: s.steady,
  fair: s.fair,
  uneven: s.uneven,
  unknown: s.unknownSteadiness,
};

/** The readout for the current run: what the calculator shell shows. */
export function tapReadout(series: TapSeries, inputs: Inputs, lapsed: boolean): Readout {
  const averaged = averagedOver(inputs);
  const pauseSeconds = formatNumber(resetMs(inputs) / 1000, 1);
  const tempo = tempoOf(series, averaged);
  const how = s.how(averaged, pauseSeconds);
  if (!tempo) {
    return {
      summary: { tone: 'info', text: series.count === 1 ? s.oneTap : s.noTaps },
      sections: [{ kind: 'note', tone: 'neutral', text: how }],
    };
  }
  const bpm = formatFixed(tempo.bpm, 1);
  const steadiness = steadinessOf(tempo);
  return {
    // The summary is a live region: while taps arrive it stays the same, so a screen reader is
    // not given a new figure on every tap; the tempo is announced once, at the pause.
    summary: { tone: 'ok', text: lapsed ? s.summary(bpm, tempo.count) : s.counting },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.bpm, value: bpm },
          { label: s.rounded, value: formatNumber(Math.round(tempo.bpm), 0) },
          { label: s.interval, value: s.milliseconds(formatNumber(tempo.intervalMs, 1)) },
          { label: s.tapsCounted, value: formatNumber(tempo.count, 0) },
        ],
      },
      {
        kind: 'rows',
        rows: [
          {
            label: s.steadiness,
            value: STEADINESS_WORDS[steadiness],
            hint:
              steadiness === 'unknown'
                ? undefined
                : s.spread(formatNumber(tempo.deviationMs, 1), formatNumber(tempo.spread * 100, 1)),
          },
          { label: s.averagedOverLabel, value: s.tapsUsed(tempo.used) },
        ],
      },
      { kind: 'note', tone: lapsed ? 'info' : 'neutral', text: lapsed ? s.lapsed : how },
    ],
  };
}
