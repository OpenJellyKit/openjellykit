import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/stopwatch', {
  title: 'Stopwatch',
  elapsed: 'Elapsed time',
  start: 'Start',
  stop: 'Stop',
  lap: 'Lap',
  reset: 'Reset',
  lapsTitle: 'Laps',
  lapCount: (count: number) => pluralize(count, 'lap'),
  noLaps: 'No laps yet',
  noLapsHint: 'Press Lap while the stopwatch runs to record a split.',
  columnLap: 'Lap',
  columnLapTime: 'Lap time',
  columnSplit: 'Split (total)',
  columnNote: 'Note',
  fastest: 'Fastest',
  slowest: 'Slowest',
  download: 'Download CSV',
  csvHeader: 'Lap,Lap time,Split time,Lap seconds,Split seconds',
  tooManyLaps: (max: number) =>
    `A session holds up to ${max} laps. Download them and reset to keep going.`,
  notRunning: 'Start the stopwatch before recording a lap.',
  running: 'Running.',
  stopped: (time: string) => `Stopped at ${time}.`,
  lapped: (index: number, time: string) => `Lap ${index}: ${time}.`,
  precision:
    'Timed with the browser’s high-resolution clock and shown to a hundredth of a second. Your reaction time on the button is the real limit.',
});
