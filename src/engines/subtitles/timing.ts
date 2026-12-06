import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** A cue time as written in SRT, WebVTT or ASS: optional hours, minutes, seconds, a fraction. */
export const TIME_PATTERN = String.raw`(?:\d{1,6}:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,9})?`;

const TIME = new RegExp(`^(?:(\\d{1,6}):)?(\\d{1,2}):(\\d{1,2})(?:[.,](\\d{1,9}))?$`);

/** `start --> end` and whatever follows it (WebVTT cue settings). */
export const TIMING_LINE = new RegExp(`^\\s*(${TIME_PATTERN})\\s*-->\\s*(${TIME_PATTERN})(.*)$`);

/** Ten thousand hours: far beyond any film, well inside exact integers. */
export const MAX_TIME_MS = 10_000 * 3_600_000;

export type TimeStyle = 'srt' | 'vtt' | 'ass';

/** Reads one subtitle time (00:01:02,500 · 01:02.500 · 0:01:02.50) as whole milliseconds. */
export function parseTimestamp(text: string): number | null {
  const match = TIME.exec(text.trim());
  if (!match) return null;
  const [, hours = '0', minutes = '0', seconds = '0', fraction = ''] = match;
  const ms = fraction ? Math.round(Number(`0.${fraction}`) * 1000) : 0;
  return (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000 + ms;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/**
 * Writes milliseconds as each format expects: SRT `00:01:02,500`, WebVTT `00:01:02.500`,
 * ASS `0:01:02.50` (centiseconds, rounded). Negative times are written as zero.
 */
export function formatTimestamp(ms: number, style: TimeStyle): string {
  const whole = Math.max(0, Math.round(ms));
  if (style === 'ass') {
    const cs = Math.round(whole / 10);
    const hours = Math.floor(cs / 360_000);
    const minutes = Math.floor(cs / 6000) % 60;
    const seconds = Math.floor(cs / 100) % 60;
    return `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(cs % 100, 2)}`;
  }
  const hours = Math.floor(whole / 3_600_000);
  const minutes = Math.floor(whole / 60_000) % 60;
  const seconds = Math.floor(whole / 1000) % 60;
  const separator = style === 'srt' ? ',' : '.';
  return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}${separator}${pad(whole % 1000, 3)}`;
}

const SECONDS = /^(\d+(?:[.,]\d+)?|[.,]\d+)s?$/i;

/**
 * Reads a time a person typed, signed: seconds (`2.5`, `-1,25`, `90s`) or a clock time
 * (`-00:00:01,200`, `1:02.5`). Returns milliseconds.
 */
export function parseTimeInput(text: string): number {
  const trimmed = text.trim().replace(/\s+/g, '');
  if (trimmed === '') throw new ToolError(s.emptyTime);
  const sign = /^[-−]/.test(trimmed) ? -1 : 1;
  const body = trimmed.replace(/^[-+−]/, '');
  let ms: number | null = null;
  const seconds = SECONDS.exec(body);
  if (seconds?.[1]) ms = Math.round(Number(seconds[1].replace(',', '.')) * 1000);
  else ms = parseTimestamp(body);
  if (ms === null || !Number.isFinite(ms)) throw new ToolError(s.badTime(text.trim()));
  if (ms > MAX_TIME_MS) throw new ToolError(s.timeTooLarge);
  return sign * ms === 0 ? 0 : sign * ms;
}

export type TimeMap = (ms: number) => number;

/** Moves every time by the same amount. */
export function offsetMap(offsetMs: number): TimeMap {
  return (ms) => ms + offsetMs;
}

export type SyncPoints = { from1: number; to1: number; from2: number; to2: number };

/**
 * The straight line through two sync points: a time now at `from1` moves to `to1`, one at
 * `from2` to `to2`, and every other time in proportion. Fixes both a constant delay and a
 * drift (a file made for 25 fps played at 23.976).
 */
export function syncPointMap(points: SyncPoints): { map: TimeMap; scale: number; offset: number } {
  const { from1, to1, from2, to2 } = points;
  if (from1 === from2) throw new ToolError(s.samePoints);
  const scale = (to2 - to1) / (from2 - from1);
  if (!(scale > 0)) throw new ToolError(s.reversed);
  const offset = to1 - from1 * scale;
  return { map: (ms) => offset + ms * scale, scale, offset };
}
