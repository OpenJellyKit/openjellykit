import type { AudioOp, WavBitDepth, WavOutput } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * Parses "90", "12.5", "1:30", "1:02:03.25" into seconds.
 * Returns null for an empty string. Throws for anything unreadable.
 */
export function parseTimecode(text: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  if (!/^\d+(?::\d{1,2}){0,2}(?:\.\d+)?$/.test(value)) {
    throw new ToolError(s.isNotATime(text.trim()), {
      detail: s.writeSeconds90Minutes,
    });
  }
  const parts = value.split(':').map(Number);
  if (parts.length > 1 && parts.slice(1).some((part) => part >= 60)) {
    throw new ToolError(s.isNotATime(text.trim()), {
      detail: s.minutesAndSecondsMust,
    });
  }
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** 83.5 -> "1:23.5". Trailing zeros and an empty fraction are dropped. */
export function formatTimecode(totalSeconds: number): string {
  // Round once, up front, so 59.9996 becomes 1:00 rather than 0:60.
  const millis = Math.round(Math.max(0, totalSeconds) * 1000);
  const hours = Math.floor(millis / 3_600_000);
  const minutes = Math.floor((millis % 3_600_000) / 60_000);
  const seconds = (millis % 60_000) / 1000;
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

const BIT_DEPTH: Record<Options['format'], WavBitDepth> = { wav: '16', wav24: '24', wav32f: '32f' };

export type TrimPlan = {
  ops: AudioOp[];
  output: WavOutput;
  /** What to call the download. */
  downloadName: string;
  start: number;
  /** Null when trimming to the end of the file. */
  end: number | null;
};

/**
 * Works out the cut. `duration` (seconds), when the browser could measure
 * it, catches a start past the end before anything is decoded; the engine
 * checks again against the decoded audio.
 */
export function planTrim(fileName: string, options: Options, duration?: number): TrimPlan {
  const start = parseTimecode(options.start) ?? 0;
  const end = parseTimecode(options.end);

  if (end !== null && end <= start) {
    throw new ToolError(s.theEndTimeMust);
  }
  if (duration !== undefined && Number.isFinite(duration) && duration > 0 && start >= duration) {
    throw new ToolError(s.theStartTimeIs, {
      detail: s.thisFileIsLong(formatTimecode(duration)),
    });
  }
  if (start === 0 && end === null) {
    throw new ToolError(s.nothingToTrim, { detail: s.setAStartTime });
  }

  return {
    ops: [{ op: 'trim', start, end }],
    output: { bitDepth: BIT_DEPTH[options.format] },
    downloadName: code`${baseName(fileName) || 'audio'}-trimmed.wav`,
    start,
    end,
  };
}
