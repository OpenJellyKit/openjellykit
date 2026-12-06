import { describe, expect, it } from 'vitest';
import {
  elapsed,
  INITIAL_WATCH,
  isRunning,
  lapRows,
  lapsCsv,
  lapWatch,
  MAX_LAPS,
  startWatch,
  stopWatch,
  type Watch,
} from './logic';

describe('watch', () => {
  it('banks time across stops and starts', () => {
    let watch = startWatch(INITIAL_WATCH, 1000);
    expect(isRunning(watch)).toBe(true);
    expect(elapsed(watch, 3500.25)).toBe(2500.25);
    watch = stopWatch(watch, 4000);
    expect(isRunning(watch)).toBe(false);
    expect(elapsed(watch, 999_999)).toBe(3000);
    watch = startWatch(watch, 10_000);
    expect(elapsed(watch, 10_500)).toBe(3500);
  });

  it('ignores repeated presses and a clock that steps back', () => {
    const running = startWatch(INITIAL_WATCH, 100);
    expect(startWatch(running, 500)).toBe(running);
    expect(stopWatch(INITIAL_WATCH, 5)).toBe(INITIAL_WATCH);
    expect(elapsed(running, 50)).toBe(0);
  });

  it('records laps as running totals', () => {
    let watch = startWatch(INITIAL_WATCH, 0);
    watch = lapWatch(watch, 61_230);
    watch = lapWatch(watch, 120_000);
    expect(watch.splits).toEqual([61_230, 120_000]);
  });

  it('refuses a lap while stopped and past the cap', () => {
    expect(() => lapWatch(INITIAL_WATCH, 5)).toThrow('Start the stopwatch before recording a lap.');
    const full: Watch = {
      startedAt: 0,
      banked: 0,
      splits: Array.from({ length: MAX_LAPS }, (_, i) => i),
    };
    expect(() => lapWatch(full, 5000)).toThrow('A session holds up to 999 laps.');
  });
});

describe('laps', () => {
  it('marks the fastest and slowest only when they differ', () => {
    expect(lapRows([10_000, 19_000, 30_500])).toEqual([
      { index: 1, lap: 10_000, split: 10_000, mark: null },
      { index: 2, lap: 9_000, split: 19_000, mark: 'fastest' },
      { index: 3, lap: 11_500, split: 30_500, mark: 'slowest' },
    ]);
    expect(lapRows([5000, 10_000]).map((row) => row.mark)).toEqual([null, null]);
    expect(lapRows([7000]).map((row) => row.mark)).toEqual([null]);
    expect(lapRows([])).toEqual([]);
  });

  it('exports CSV with clock and seconds columns', () => {
    expect(lapsCsv([61_234.9, 3_725_010])).toBe(
      'Lap,Lap time,Split time,Lap seconds,Split seconds\r\n' +
        '1,01:01.23,01:01.23,61.234,61.234\r\n' +
        '2,1:01:03.77,1:02:05.01,3663.775,3725.010\r\n',
    );
    expect(lapsCsv([])).toBe('Lap,Lap time,Split time,Lap seconds,Split seconds\r\n');
  });

  it('handles a full session quickly', () => {
    const splits = Array.from({ length: MAX_LAPS }, (_, i) => (i + 1) * 1234.5);
    expect(lapRows(splits)).toHaveLength(MAX_LAPS);
    expect(lapsCsv(splits).split('\r\n')).toHaveLength(MAX_LAPS + 2);
  });
});
