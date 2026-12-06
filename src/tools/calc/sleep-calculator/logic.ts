import { DAY, HOUR, MINUTE, parseTimeOfDay } from '@/engines/time-span';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const CYCLE_COUNTS = [3, 4, 5, 6] as const;

export type Suggestion = {
  cycles: number;
  /** Time asleep, in milliseconds. */
  sleepMs: number;
  /** The suggested clock time, in milliseconds after midnight (0 up to a day). */
  time: number;
};

const wrap = (ms: number) => ((ms % DAY) + DAY) % DAY;

function checkedMinutes(value: number, min: number, max: number, message: string): number {
  if (!Number.isFinite(value) || value < min || value > max) throw new ToolError(message);
  return value;
}

/**
 * Bedtimes that end a whole number of cycles at the wake-up time, or wake-up
 * times that end one after the bedtime, in clock order through the night.
 */
export function suggestions(inputs: Inputs): Suggestion[] {
  const fallAsleep = checkedMinutes(inputs.fallAsleep, 0, 120, s.fallAsleepRange) * MINUTE;
  const cycle = checkedMinutes(inputs.cycle, 60, 120, s.cycleRange) * MINUTE;
  if (inputs.mode === 'wake') {
    const wake = parseTimeOfDay(inputs.wakeAt);
    return [...CYCLE_COUNTS].reverse().map((cycles) => ({
      cycles,
      sleepMs: cycles * cycle,
      time: wrap(wake - cycles * cycle - fallAsleep),
    }));
  }
  const bed = parseTimeOfDay(inputs.bedAt);
  return CYCLE_COUNTS.map((cycles) => ({
    cycles,
    sleepMs: cycles * cycle,
    time: wrap(bed + fallAsleep + cycles * cycle),
  }));
}

export function formatClock(ms: number, clock: Inputs['clock']): string {
  const totalMinutes = Math.round(wrap(ms) / MINUTE) % (24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = String(totalMinutes % 60).padStart(2, '0');
  if (clock === '12') return s.clock12Value(hours % 12 || 12, minutes, hours >= 12);
  return s.clock24Value(String(hours).padStart(2, '0'), minutes);
}

export function formatLength(ms: number): string {
  const totalMinutes = Math.round(ms / MINUTE);
  return s.sleepLength(Math.floor(totalMinutes / 60), totalMinutes % 60);
}

export function calculate(inputs: Inputs): Readout {
  const list = suggestions(inputs);
  const five = list.find((entry) => entry.cycles === 5) as Suggestion;
  const six = list.find((entry) => entry.cycles === 6) as Suggestion;
  const wakeMode = inputs.mode === 'wake';
  const time = (entry: Suggestion) => formatClock(entry.time, inputs.clock);
  const length = formatLength(five.sleepMs);
  return {
    summary: {
      tone: 'ok',
      text: wakeMode ? s.summaryBed(time(five), length) : s.summaryWake(time(five), length),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          {
            label: wakeMode ? s.bestBedtime : s.bestWake,
            value: time(five),
            hint: s.hintCycles(length),
          },
          {
            label: wakeMode ? s.longerBedtime : s.longerWake,
            value: time(six),
            hint: s.hintCycles(formatLength(six.sleepMs)),
          },
        ],
      },
      {
        kind: 'table',
        title: wakeMode ? s.tableTitleBed : s.tableTitleWake,
        columns: [
          wakeMode ? s.columnBed : s.columnWake,
          s.columnCycles,
          s.columnSleep,
          s.columnAdvice,
        ],
        numeric: [1],
        rows: list.map((entry) => [
          time(entry),
          String(entry.cycles),
          formatLength(entry.sleepMs),
          entry.sleepMs >= 7 * HOUR ? s.yes : s.no,
        ]),
      },
      { kind: 'note', tone: 'info', text: s.disclaimer },
    ],
  };
}
