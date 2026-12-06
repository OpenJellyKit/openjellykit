import {
  formatClock,
  formatIsoDuration,
  HOUR,
  MAX_SPAN_MS,
  MINUTE,
  parseDuration,
  SECOND,
  splitSpan,
  DAY,
} from '@/engines/time-span';
import { isToolError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_LINES = 300;

export type DurationLine = { line: number; text: string; ms: number; running: number };

export type DurationSum = { totalMs: number; lines: DurationLine[] };

/** Adds up one duration per line; blank lines are skipped. */
export function sumDurations(inputs: Inputs): DurationSum {
  const raw = inputs.entries.split(/\r?\n/);
  const lines: DurationLine[] = [];
  let running = 0;
  raw.forEach((rawLine, index) => {
    const text = rawLine.trim();
    if (!text) return;
    if (lines.length >= MAX_LINES) {
      throw new ToolError(s.tooManyLines(formatNumber(MAX_LINES, 0)));
    }
    let ms: number;
    try {
      ms = parseDuration(text, inputs.bare);
    } catch (error) {
      if (!isToolError(error)) throw error;
      throw new ToolError(s.lineError(index + 1, error.message), { detail: error.detail });
    }
    running += ms;
    lines.push({ line: index + 1, text, ms, running });
  });
  if (!lines.length) throw new ToolError(s.enterDurations);
  if (Math.abs(running) > MAX_SPAN_MS) throw new ToolError(s.totalTooLong);
  return { totalMs: running, lines };
}

function words(ms: number): string {
  const p = splitSpan(ms);
  const text = s.words(p.days, p.hours, p.minutes, p.seconds, p.milliseconds);
  return p.sign < 0 ? s.negative(text) : text;
}

const decimal = (value: number) => formatNumber(value, 6);

export function calculate(inputs: Inputs): Readout {
  const { totalMs, lines } = sumDurations(inputs);
  const clock = formatClock(totalMs);
  return {
    summary: { tone: 'info', text: s.summary(clock, words(totalMs)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.clock, value: clock },
          { label: s.totalHours, value: decimal(totalMs / HOUR) },
          { label: s.totalMinutes, value: decimal(totalMs / MINUTE) },
          { label: s.totalSeconds, value: decimal(totalMs / SECOND) },
        ],
      },
      {
        kind: 'rows',
        title: s.formats,
        rows: [
          {
            label: s.iso,
            value: formatIsoDuration(totalMs),
            mono: true,
            copy: true,
            hint: s.isoHint,
          },
          { label: s.clock, value: clock, mono: true, copy: true },
          { label: s.breakdown, value: words(totalMs), copy: true },
          { label: s.totalDays, value: decimal(totalMs / DAY), mono: true, copy: true },
        ],
      },
      {
        kind: 'table',
        title: s.lines,
        columns: [s.lineColumn, s.inputColumn, s.valueColumn, s.runningColumn],
        rows: lines.map((line) => [
          String(line.line),
          line.text,
          formatClock(line.ms),
          formatClock(line.running),
        ]),
        numeric: [0, 2, 3],
      },
    ],
  };
}
