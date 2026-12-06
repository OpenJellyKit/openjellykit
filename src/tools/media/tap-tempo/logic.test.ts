import { describe, expect, it } from 'vitest';
import {
  NO_TAPS,
  addTap,
  averagedOver,
  hasLapsed,
  resetMs,
  steadinessOf,
  tapReadout,
  tapTime,
  tempoOf,
  type TapSeries,
} from './logic';

const PAUSE = 2000;

function tapAll(times: readonly number[], pause = PAUSE, from: TapSeries = NO_TAPS): TapSeries {
  return times.reduce((series, time) => addTap(series, time, pause), from);
}

const every = (start: number, gap: number, count: number) =>
  Array.from({ length: count }, (_, index) => start + index * gap);

describe('tempoOf', () => {
  it('gives 120.0 for taps exactly 500 ms apart', () => {
    const tempo = tempoOf(tapAll(every(1000, 500, 8)), 8);
    expect(tempo?.bpm).toBe(120);
    expect(tempo?.intervalMs).toBe(500);
    expect(tempo?.deviationMs).toBe(0);
    expect(tempo?.count).toBe(8);
  });

  it('works from two taps', () => {
    expect(tempoOf(tapAll([0, 600]), 8)?.bpm).toBe(100);
  });

  it('gives nothing from one tap or none', () => {
    expect(tempoOf(NO_TAPS, 8)).toBeNull();
    expect(tempoOf(tapAll([1234]), 8)).toBeNull();
  });

  it('known answers at other tempos', () => {
    expect(tempoOf(tapAll(every(0, 1000, 4)), 4)?.bpm).toBe(60);
    expect(tempoOf(tapAll(every(0, 250, 4)), 4)?.bpm).toBe(240);
    // 60,000 / 461.538… = 130
    expect(tempoOf(tapAll(every(0, 60_000 / 130, 6)), 6)?.bpm).toBeCloseTo(130, 9);
  });

  it('averages only the last N taps', () => {
    // Four taps at 1,000 ms, then four at 500 ms: the last four are all 500 ms apart.
    const series = tapAll([0, 1000, 2000, 3000, 3500, 4000, 4500]);
    expect(tempoOf(series, 4)?.bpm).toBe(120);
    expect(tempoOf(series, 4)?.used).toBe(4);
    // Over all seven: span 4,500 ms over 6 gaps = 750 ms = 80 BPM.
    expect(tempoOf(series, 7)?.bpm).toBe(80);
    expect(tempoOf(series, 32)?.used).toBe(7);
  });

  it('measures the spread of the gaps', () => {
    // Gaps 480 and 520: mean 500, deviation 20 (4 %).
    const tempo = tempoOf(tapAll([0, 480, 1000]), 8);
    expect(tempo?.bpm).toBe(120);
    expect(tempo?.deviationMs).toBeCloseTo(20, 9);
    expect(tempo?.spread).toBeCloseTo(0.04, 9);
  });

  it('works with high-resolution clock readings far from zero', () => {
    const start = 987_654_321.123;
    const tempo = tempoOf(tapAll(every(start, 500, 5)), 8);
    expect(tempo?.bpm).toBeCloseTo(120, 6);
  });
});

describe('addTap', () => {
  it('starts again after a pause longer than the setting', () => {
    const series = tapAll([0, 500, 1000, 3001]);
    expect(series.count).toBe(1);
    expect(tempoOf(series, 8)).toBeNull();
    expect(tapAll([0, 500, 1000, 3000]).count).toBe(4);
  });

  it('starts again when the clock goes backwards', () => {
    const series = tapAll([5000, 5500, 100]);
    expect(series).toEqual({ times: [100], count: 1 });
  });

  it('ignores a tap registered twice within 40 ms', () => {
    const series = tapAll([0, 500, 520, 1000]);
    expect(series.count).toBe(3);
    expect(tempoOf(series, 8)?.bpm).toBe(120);
    expect(tapAll([0, 0]).count).toBe(1);
  });

  it('ignores a time that is not a number', () => {
    expect(tapAll([0, Number.NaN, 500]).count).toBe(2);
  });

  it('keeps memory bounded on a very long run', () => {
    const series = tapAll(every(0, 500, 10_000));
    expect(series.count).toBe(10_000);
    expect(series.times.length).toBeLessThanOrEqual(32);
    expect(tempoOf(series, 32)?.bpm).toBe(120);
  });
});

describe('hasLapsed', () => {
  it('is true only after the pause', () => {
    const series = tapAll([0, 500]);
    expect(hasLapsed(series, 2500, PAUSE)).toBe(false);
    expect(hasLapsed(series, 2501, PAUSE)).toBe(true);
    expect(hasLapsed(NO_TAPS, 10_000, PAUSE)).toBe(false);
  });
});

describe('options', () => {
  it('keeps them within range', () => {
    expect(averagedOver({ averaged: 1 })).toBe(2);
    expect(averagedOver({ averaged: 99 })).toBe(32);
    expect(averagedOver({ averaged: Number.NaN })).toBe(2);
    expect(averagedOver({ averaged: 7.6 })).toBe(8);
    expect(resetMs({ resetAfter: 2 })).toBe(2000);
    expect(resetMs({ resetAfter: 0.1 })).toBe(1000);
    expect(resetMs({ resetAfter: 60 })).toBe(10_000);
  });
});

describe('steadinessOf', () => {
  it('needs three taps', () => {
    const two = tempoOf(tapAll([0, 500]), 8);
    expect(two && steadinessOf(two)).toBe('unknown');
  });

  it('grades the spread', () => {
    const steady = tempoOf(tapAll([0, 500, 1000, 1500]), 8);
    const fair = tempoOf(tapAll([0, 470, 1000]), 8); // gaps 470, 530: 6 %
    const uneven = tempoOf(tapAll([0, 400, 1000]), 8); // gaps 400, 600: 20 %
    expect(steady && steadinessOf(steady)).toBe('steady');
    expect(fair && steadinessOf(fair)).toBe('fair');
    expect(uneven && steadinessOf(uneven)).toBe('uneven');
  });
});

describe('tapReadout', () => {
  const inputs = { averaged: 8, resetAfter: 2 };

  it('asks for taps until there are two', () => {
    expect(tapReadout(NO_TAPS, inputs, false).summary?.text).toBe(
      'Tap at least twice to get a tempo.',
    );
    expect(tapReadout(tapAll([0]), inputs, false).summary?.text).toBe(
      'One tap so far. Keep tapping.',
    );
  });

  it('shows the tempo to one decimal, rounded, the gap and the count', () => {
    const readout = tapReadout(tapAll([0, 480, 1000]), inputs, false);
    expect(readout.summary?.text).toBe(
      'Counting your taps. The tempo below follows each one and is announced when you pause.',
    );
    const [stats, rows, note] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '120.0',
      '120',
      '500 ms',
      '3',
    ]);
    expect(rows?.kind === 'rows' && rows.rows[0]?.hint).toBe(
      'Your gaps varied by 20 ms on average (4 % of the gap).',
    );
    expect(note?.kind === 'note' && note.text).toContain('last 8 taps');
    expect(note?.kind === 'note' && note.text).toContain('longer than 2 seconds');
  });

  it('rounds half up and shows a fraction', () => {
    // 60,000 / 465 = 129.03…
    const readout = tapReadout(tapAll([0, 465]), inputs, false);
    const [stats] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value).slice(0, 2)).toEqual([
      '129.0',
      '129',
    ]);
  });

  it('says when the next tap starts again', () => {
    const readout = tapReadout(tapAll([0, 500]), inputs, true);
    expect(readout.sections.at(-1)).toMatchObject({
      kind: 'note',
      text: expect.stringMatching(/^Paused/),
    });
  });
});

describe('known answers, worked out by hand', () => {
  it('jittered taps: the mean gap, not the last gap', () => {
    // Gaps 510, 480, 515, 495: the span 2,000 ms over 4 gaps is 500 ms, so 120.0.
    const tempo = tempoOf(tapAll([0, 510, 990, 1505, 2000]), 8);
    expect(tempo?.bpm).toBeCloseTo(120, 9);
    expect(tempo?.intervalMs).toBeCloseTo(500, 9);
    // Deviations 10, −20, 15, −5: √((100 + 400 + 225 + 25) / 4) = 13.69 ms.
    expect(tempo?.deviationMs).toBeCloseTo(Math.sqrt(750 / 4), 9);
    const [stats] = tapReadout(
      tapAll([0, 510, 990, 1505, 2000]),
      { averaged: 8, resetAfter: 2 },
      false,
    ).sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value).slice(0, 2)).toEqual([
      '120.0',
      '120',
    ]);
  });

  it('averages over 2 and over 32 taps, the bounds offered', () => {
    // The last two taps are 400 ms apart: 150.0. Averaged over all, the gaps 500 × 9 and 400.
    const taps = [...every(0, 500, 10), 4900];
    expect(tempoOf(tapAll(taps), 2)?.bpm).toBeCloseTo(150, 9);
    expect(tempoOf(tapAll(taps), 32)?.bpm).toBeCloseTo(60_000 / (4900 / 10), 9);
    // Forty taps 500 ms apart, then one 250 ms later: 32 taps span 30 × 500 + 250 ms.
    const long = tapAll([...every(0, 500, 40), 19_750], PAUSE);
    expect(tempoOf(long, 32)?.used).toBe(32);
    expect(tempoOf(long, 32)?.bpm).toBeCloseTo(60_000 / (15_250 / 31), 9);
    expect(tempoOf(long, 32)?.count).toBe(41);
  });

  it('a pause of ten seconds starts again at the longest setting, and not at a hair less', () => {
    const pause = resetMs({ resetAfter: 10 });
    expect(pause).toBe(10_000);
    expect(tapAll([0, 500, 10_500], pause).count).toBe(3);
    expect(tapAll([0, 500, 10_501], pause).count).toBe(1);
    expect(tapAll([0, 500, 10_501], resetMs({ resetAfter: 20 })).count).toBe(1);
  });

  it('two taps 40 ms apart are two taps; 39.9 ms apart, one', () => {
    expect(tapAll([0, 40]).count).toBe(2);
    expect(tempoOf(tapAll([0, 40]), 8)?.bpm).toBe(1500);
    expect(tapAll([0, 39.9]).count).toBe(1);
  });

  it('rounds the whole number half up and the decimal to one place', () => {
    // 60,000 / 401 = 149.625…: 149.6, rounded 150.
    const [stats] = tapReadout(tapAll([0, 401]), { averaged: 8, resetAfter: 2 }, false).sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value).slice(0, 2)).toEqual([
      '149.6',
      '150',
    ]);
  });
});

describe('what a screen reader hears', () => {
  const inputs = { averaged: 8, resetAfter: 2 };

  it('the summary, which is announced, stays the same from tap to tap and gives the tempo on a pause', () => {
    const texts = [2, 3, 4, 9].map(
      (count) => tapReadout(tapAll(every(0, 500, count)), inputs, false).summary?.text,
    );
    expect(new Set(texts).size).toBe(1);
    expect(texts[0]).not.toMatch(/\d/);
    expect(tapReadout(tapAll(every(0, 500, 9)), inputs, true).summary?.text).toBe(
      '120.0 beats per minute from 9 taps',
    );
  });
});

describe('tapTime', () => {
  it('takes the event’s own stamp, and now where the stamp is missing or on another clock', () => {
    expect(tapTime(1234.5, 2000)).toBe(1234.5);
    expect(tapTime(2000, 2000)).toBe(2000);
    expect(tapTime(0, 2000)).toBe(2000);
    expect(tapTime(Number.NaN, 2000)).toBe(2000);
    // A stamp in milliseconds since 1970 is not on the page's clock.
    expect(tapTime(1_765_000_000_000, 2000)).toBe(2000);
  });
});
