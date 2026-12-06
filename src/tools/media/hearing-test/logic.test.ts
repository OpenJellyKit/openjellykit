import { describe, expect, it } from 'vitest';
import { checkSpec, synthesize } from '@/engines/tone-synth';
import {
  TEST_FREQUENCIES,
  firstIndex,
  hearingReadout,
  levelGain,
  nextIndex,
  offeredFrequencies,
  summarise,
  toneSpec,
  type Answer,
} from './logic';
import meta from './meta';
import { s } from './strings';

const answersOf = (entries: Array<[number, Answer]>) => new Map<number, Answer>(entries);

describe('TEST_FREQUENCIES', () => {
  it('spans 20 Hz to 20 kHz, rising, denser at the top', () => {
    expect(TEST_FREQUENCIES[0]).toBe(20);
    expect(TEST_FREQUENCIES.at(-1)).toBe(20_000);
    for (let index = 1; index < TEST_FREQUENCIES.length; index++) {
      expect(TEST_FREQUENCIES[index] ?? 0).toBeGreaterThan(TEST_FREQUENCIES[index - 1] ?? 0);
    }
    // The top octave, where hearing usually ends, holds more tones than any other octave.
    const inOctave = (low: number) =>
      TEST_FREQUENCIES.filter((frequency) => frequency >= low && frequency <= low * 2).length;
    for (let low = 20; low < 10_000; low *= 2) expect(inOctave(low)).toBeLessThan(inOctave(10_000));
  });
});

describe('offeredFrequencies', () => {
  it('offers everything until the sample rate is known, and at 44.1 and 48 kHz', () => {
    expect(offeredFrequencies(null).offered).toEqual(TEST_FREQUENCIES);
    expect(offeredFrequencies(44_100).leftOut).toEqual([]);
    expect(offeredFrequencies(48_000).offered).toEqual(TEST_FREQUENCIES);
  });

  it('leaves out every tone at or above half the sample rate', () => {
    expect(offeredFrequencies(32_000)).toEqual({
      offered: TEST_FREQUENCIES.filter((frequency) => frequency < 16_000),
      leftOut: [16_000, 17_000, 18_000, 19_000, 20_000],
    });
    // Exactly half is left out too: a tone there cannot be represented.
    expect(offeredFrequencies(40_000).leftOut).toEqual([20_000]);
    expect(offeredFrequencies(8000).offered.at(-1)).toBe(2000);
  });

  it('every offered tone can be made at that rate', () => {
    for (const rate of [8000, 22_050, 32_000, 44_100, 48_000, 96_000]) {
      for (const frequency of offeredFrequencies(rate).offered) {
        expect(() => checkSpec(toneSpec(frequency, -30, rate))).not.toThrow();
      }
    }
  });
});

describe('toneSpec', () => {
  it('a two-second sine on both channels at the level set, starting and ending silent', () => {
    const spec = toneSpec(1000, -20, 8000);
    expect(spec.seconds).toBe(2);
    const { channels } = synthesize(spec);
    expect(channels[0]).toEqual(channels[1]);
    const left = channels[0] ?? new Float32Array();
    const peak = left.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    expect(peak).toBeCloseTo(0.1, 3);
    expect(left[0]).toBe(0);
    expect(Math.abs(left.at(-1) ?? 1)).toBeLessThan(1e-3);
  });

  it('keeps the level within the range offered', () => {
    expect(levelGain(-12)).toBeCloseTo(0.251, 3);
    expect(levelGain(0)).toBeCloseTo(levelGain(-12), 9);
    expect(levelGain(-90)).toBeCloseTo(0.001, 9);
    expect(levelGain(Number.NaN)).toBeCloseTo(0.001, 9);
  });
});

describe('nextIndex', () => {
  const offered = [100, 1000, 10_000];
  it('moves to the next unanswered tone, wrapping round', () => {
    expect(nextIndex(offered, answersOf([[100, 'heard']]), 0)).toBe(1);
    expect(nextIndex(offered, answersOf([[10_000, 'heard']]), 1)).toBe(0);
    expect(
      nextIndex(
        offered,
        answersOf([
          [1000, 'heard'],
          [10_000, 'heard'],
        ]),
        0,
      ),
    ).toBe(0);
  });

  it('when everything is answered, moves one on and stops at the end', () => {
    const all = answersOf(offered.map((frequency) => [frequency, 'heard']));
    expect(nextIndex(offered, all, 0)).toBe(1);
    expect(nextIndex(offered, all, 2)).toBe(2);
  });
});

describe('summarise and hearingReadout', () => {
  const offered = offeredFrequencies(48_000).offered;

  it('nothing answered', () => {
    expect(summarise(offered, new Map())).toEqual({
      lowest: null,
      highest: null,
      answered: 0,
      heard: 0,
      gaps: [],
    });
    expect(hearingReadout(offered, new Map()).summary?.text).toBe(
      'No answers yet. Play the first tone to begin.',
    );
  });

  it('the lowest and highest heard, with gaps between them', () => {
    const answers = answersOf([
      [20, 'notHeard'],
      [30, 'heard'],
      [50, 'heard'],
      [1000, 'heard'],
      [8000, 'notHeard'],
      [15_000, 'heard'],
      [16_000, 'notHeard'],
    ]);
    expect(summarise(offered, answers)).toEqual({
      lowest: 30,
      highest: 15_000,
      answered: 7,
      heard: 4,
      gaps: [8000],
    });
    const readout = hearingReadout(offered, answers);
    expect(readout.summary?.text).toBe(
      'You heard tones from 30 Hz to 15,000 Hz on this device, at this volume (7 of 22 tones answered).',
    );
    const [stats, gaps, table] = readout.sections;
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '30 Hz',
      '15,000 Hz',
      '7 of 22',
    ]);
    expect(gaps?.kind === 'note' && gaps.text).toMatch(
      /^Not heard although tones on both sides were: 8,000 Hz\./,
    );
    expect(table?.kind === 'table' && table.rows.slice(0, 3)).toEqual([
      ['20 Hz', 'Not heard'],
      ['30 Hz', 'Heard'],
      ['50 Hz', 'Heard'],
    ]);
    expect(table?.kind === 'table' && table.rows[3]).toEqual(['100 Hz', 'Not tested yet']);
  });

  it('answered but nothing heard', () => {
    const answers = answersOf([
      [20, 'notHeard'],
      [30, 'notHeard'],
    ]);
    expect(hearingReadout(offered, answers).summary?.text).toBe(
      'You did not hear any of the 2 tones answered so far. Check that sound is on and the right output is chosen.',
    );
  });

  it('ignores answers for tones this output does not offer', () => {
    const narrow = offeredFrequencies(32_000).offered;
    const answers = answersOf([
      [1000, 'heard'],
      [18_000, 'heard'],
    ]);
    expect(summarise(narrow, answers)).toMatchObject({ highest: 1000, answered: 1 });
  });
});

/**
 * The frequency of a steady stretch of samples, from the interpolated times of its first and
 * last upward zero crossings and the whole cycles between them.
 */
function measuredFrequency(data: Float32Array, from: number, to: number, rate: number): number {
  let first = -1;
  let last = -1;
  let cycles = 0;
  for (let index = Math.max(1, from); index < to; index++) {
    const before = data[index - 1] ?? 0;
    const after = data[index] ?? 0;
    if (before < 0 && after >= 0) {
      const at = index - 1 + before / (before - after);
      if (first < 0) first = at;
      else cycles++;
      last = at;
    }
  }
  return (cycles * rate) / (last - first);
}

const rmsOf = (data: Float32Array) =>
  Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);

const peakOf = (data: Float32Array) =>
  data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);

describe('every tone, rendered and measured', () => {
  it('is at the frequency labelled, at one level, with smooth fades, at 44.1 and 48 kHz', () => {
    const gain = levelGain(-30);
    // A raised-cosine fade reaches 2.45 % of full level a tenth of the way in.
    const edge = gain * 0.5 * (1 - Math.cos(Math.PI / 10)) + 1e-6;
    for (const rate of [44_100, 48_000]) {
      const { offered, leftOut } = offeredFrequencies(rate);
      expect(leftOut).toEqual([]);
      const tenth = Math.floor(0.05 * rate * 0.1);
      for (const frequency of offered) {
        const spec = toneSpec(frequency, -30, rate);
        expect(spec.ramp).toBe(0.05);
        const { channels } = synthesize(spec);
        expect(channels[1]).toEqual(channels[0]);
        const data = channels[0] ?? new Float32Array();
        const measured = measuredFrequency(data, 0.1 * rate, 1.9 * rate, rate);
        expect(Math.abs(measured / frequency - 1)).toBeLessThan(1e-3);
        // Equal nominal level: the same RMS for every tone (a sampled peak reads low near half the rate).
        expect(
          Math.abs(rmsOf(data.subarray(0.5 * rate, 1.5 * rate)) / (gain / Math.SQRT2) - 1),
        ).toBeLessThan(0.005);
        expect(peakOf(data)).toBeLessThanOrEqual(gain + 1e-6);
        // No click: silent at both ends, and quiet through the first and last tenth of each fade.
        expect(Math.abs(data[0] ?? 1)).toBeLessThan(1e-6);
        expect(Math.abs(data.at(-1) ?? 1)).toBeLessThan(gain * 1e-3);
        expect(peakOf(data.subarray(0, tenth))).toBeLessThanOrEqual(edge);
        expect(peakOf(data.subarray(data.length - tenth))).toBeLessThanOrEqual(edge);
      }
    }
  });

  it('at the loudest level offered, peaks at −12 dBFS (0.251); the default is −30 (0.032)', () => {
    const loud = synthesize(toneSpec(1000, 0, 8000)).channels[0] ?? new Float32Array();
    expect(peakOf(loud)).toBeLessThanOrEqual(0.2512);
    const quiet = synthesize(toneSpec(1000, -30, 8000)).channels[0] ?? new Float32Array();
    expect(peakOf(quiet)).toBeCloseTo(0.0316, 3);
  });

  it('nothing at or above half the sample rate at any rate an output may run at', () => {
    for (const rate of [8000, 11_025, 16_000, 22_050, 32_000, 44_100, 48_000, 96_000]) {
      const { offered, leftOut } = offeredFrequencies(rate);
      expect([...offered, ...leftOut].sort((a, b) => a - b)).toEqual([...TEST_FREQUENCIES]);
      for (const frequency of offered) {
        expect(frequency).toBeLessThan(rate / 2);
        expect(() => checkSpec(toneSpec(frequency, -30, rate))).not.toThrow();
      }
      for (const frequency of leftOut) expect(frequency).toBeGreaterThanOrEqual(rate / 2);
    }
  });
});

describe('firstIndex', () => {
  it('starts at 1,000 Hz, the tone the volume is set by, at every rate', () => {
    expect(TEST_FREQUENCIES[firstIndex(TEST_FREQUENCIES)]).toBe(1000);
    for (const rate of [8000, 32_000, 44_100]) {
      const { offered } = offeredFrequencies(rate);
      expect(offered[firstIndex(offered)]).toBe(1000);
    }
    expect(firstIndex([20, 30])).toBe(0);
  });
});

describe('what the page claims', () => {
  it('does not take one level for one loudness, names the device as a limit, and diagnoses nothing', () => {
    const faq = meta.faq.map((entry) => `${entry.q} ${entry.a}`);
    const copy = [meta.description, meta.intro, ...(meta.howItWorks ?? []), ...faq, s.honesty];
    const text = copy.join(' ');
    expect(text).not.toMatch(/like with like/);
    expect(text).toMatch(/does not sound equally loud/);
    expect(s.honesty).toMatch(/sound processing/);
    expect(text).not.toMatch(/your hearing is|\bage\b|diagnos|accurate|normal hearing/i);
    expect(text).toMatch(/not a medical (hearing )?test/i);
  });
});
