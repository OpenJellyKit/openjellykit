import { SILENCE_DB, type Level } from '@/engines/media-capture';
import { formatDuration, formatFixed } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Exponential time weighting, as sound level meters define Fast and Slow. */
export const TIME_CONSTANT_MS: Record<Options['response'], number> = { fast: 125, slow: 1000 };
/** The history graph covers this long, one point per step. */
export const HISTORY_MS = 60_000;
export const HISTORY_STEP_MS = 100;
export const HISTORY_POINTS = HISTORY_MS / HISTORY_STEP_MS;
/** The bottom of the bar and of the graph. Rooms rarely read lower on a real microphone. */
export const FLOOR_DB = -80;
/** A sample peak at or above this is treated as reaching full scale. */
export const CLIP_DB = -0.1;
/**
 * Longest stretch between two readings that counts towards the average. A
 * hidden tab stops the readings; that time was not measured, so it is not
 * averaged in.
 */
export const MAX_GAP_MS = 250;

const toPower = (db: number) => (db <= SILENCE_DB || !Number.isFinite(db) ? 0 : 10 ** (db / 10));
const toDb = (power: number) =>
  power > 0 && Number.isFinite(power) ? Math.max(SILENCE_DB, 10 * Math.log10(power)) : SILENCE_DB;

export type LevelSnapshot = {
  /** The time-weighted level now, in dBFS. */
  current: number;
  /** Highest single-sample peak since the peak was last reset, in dBFS. */
  peak: number;
  /** Lowest and highest time-weighted level since the start. */
  minimum: number;
  maximum: number;
  /** Energy average of the level since the start (what a meter calls Leq), in dBFS. */
  average: number;
  /** Time measured, gaps excluded. */
  durationMs: number;
  /** A peak reached full scale since the peak was last reset. */
  clipped: boolean;
  /** One time-weighted level every HISTORY_STEP_MS, oldest first, at most HISTORY_POINTS. */
  history: number[];
};

/**
 * The running figures of one measuring session, fed with the microphone's
 * raw block levels. Pure: time is passed in, in milliseconds.
 */
export class LevelSession {
  private power: number | null = null;
  private lastAt = 0;
  private peak = SILENCE_DB;
  private clipped = false;
  private minimum = Infinity;
  private maximum = -Infinity;
  private energy = 0;
  private durationMs = 0;
  private history: number[] = [];
  private nextHistoryAt = 0;

  constructor(private timeConstantMs: number = TIME_CONSTANT_MS.fast) {}

  setTimeConstant(ms: number): void {
    this.timeConstantMs = ms;
  }

  push(level: Level, now: number): void {
    const block = toPower(level.rmsDb);
    if (this.power === null) {
      this.power = block;
      this.nextHistoryAt = now;
    } else {
      const elapsed = Math.max(0, now - this.lastAt);
      const weight = 1 - Math.exp(-elapsed / this.timeConstantMs);
      this.power += (block - this.power) * weight;
      const counted = Math.min(elapsed, MAX_GAP_MS);
      this.energy += this.power * counted;
      this.durationMs += counted;
      // After a gap, start the graph again from now rather than fill it with copies.
      if (now - this.nextHistoryAt > HISTORY_STEP_MS * 5) this.nextHistoryAt = now;
    }
    this.lastAt = now;
    const current = toDb(this.power);
    this.minimum = Math.min(this.minimum, current);
    this.maximum = Math.max(this.maximum, current);
    if (Number.isFinite(level.peakDb)) {
      this.peak = Math.max(this.peak, level.peakDb);
      if (level.peakDb >= CLIP_DB) this.clipped = true;
    }
    if (now >= this.nextHistoryAt) {
      this.history.push(current);
      if (this.history.length > HISTORY_POINTS) this.history.shift();
      this.nextHistoryAt += HISTORY_STEP_MS;
    }
  }

  snapshot(): LevelSnapshot | null {
    if (this.power === null) return null;
    const current = toDb(this.power);
    return {
      current,
      peak: this.peak,
      minimum: this.minimum,
      maximum: this.maximum,
      average: this.durationMs > 0 ? toDb(this.energy / this.durationMs) : current,
      durationMs: this.durationMs,
      clipped: this.clipped,
      history: [...this.history],
    };
  }

  resetPeak(): void {
    this.peak = SILENCE_DB;
    this.clipped = false;
  }

  reset(): void {
    this.power = null;
    this.lastAt = 0;
    this.minimum = Infinity;
    this.maximum = -Infinity;
    this.energy = 0;
    this.durationMs = 0;
    this.history = [];
    this.nextHistoryAt = 0;
    this.resetPeak();
  }
}

/** "−23.4" with a true minus sign; one decimal. */
export function signedDb(db: number): string {
  const text = formatFixed(Math.abs(db), 1);
  return db < 0 && text !== formatFixed(0, 1) ? code`−${text}` : text;
}

/** "−23.4 dBFS", or "Silent" at the floor. */
export function levelText(db: number): string {
  if (!(db > SILENCE_DB)) return s.silent;
  return s.dbfs(signedDb(db));
}

/** Where a level sits between FLOOR_DB (0) and full scale (1). */
export function levelFraction(db: number): number {
  if (!Number.isFinite(db) || db <= FLOOR_DB) return 0;
  if (db >= 0) return 1;
  return (db - FLOOR_DB) / -FLOOR_DB;
}

/**
 * The history as SVG polyline points in a `width` × `height` box: the newest
 * reading at the right edge, a full minute across, 0 dBFS at the top.
 */
export function historyPoints(history: readonly number[], width: number, height: number): string {
  const step = width / (HISTORY_POINTS - 1);
  const start = width - (history.length - 1) * step;
  return history
    .map((db, index) => {
      const x = start + index * step;
      const y = (1 - levelFraction(db)) * height;
      return code`${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

/** The graph in words, for people who cannot see it. */
export function historySummary(history: readonly number[]): string {
  const last = history[history.length - 1];
  if (last === undefined) return s.historyAltEmpty;
  let low = Infinity;
  let high = -Infinity;
  for (const db of history) {
    low = Math.min(low, db);
    high = Math.max(high, db);
  }
  const seconds = Math.max(1, Math.round((history.length * HISTORY_STEP_MS) / 1000));
  return s.historyAlt(seconds, levelText(low), levelText(high), levelText(last));
}

/** "0:42" for a time in milliseconds. */
export function durationText(ms: number): string {
  return formatDuration(Math.max(0, ms) / 1000);
}

type ProcessingSettings = {
  autoGainControl?: boolean;
  noiseSuppression?: boolean;
  /** Newer browsers may name a mode ("all", "remote-only") instead of true. */
  echoCancellation?: boolean | string;
};

/** The sound processing the browser kept on although it was asked to turn it off, in words. */
export function processingKept(settings: ProcessingSettings): string[] {
  const kept: string[] = [];
  if (settings.autoGainControl === true) kept.push(s.autoGain);
  if (settings.noiseSuppression === true) kept.push(s.noiseSuppression);
  const echo = settings.echoCancellation;
  if (echo === true || (typeof echo === 'string' && echo !== '')) kept.push(s.echoCancellation);
  return kept;
}

/** The warning for processing a browser would not turn off, or null when all of it is off. */
export function processingWarning(settings: ProcessingSettings): string | null {
  const kept = processingKept(settings);
  if (kept.length === 0) return null;
  return s.processingKept(new Intl.ListFormat('en', { type: 'conjunction' }).format(kept));
}
