import { describe, expect, it } from 'vitest';
import { checkSpec, synthesize } from '@/engines/tone-synth';
import {
  FADE_SECONDS,
  TEST_FREQUENCY,
  levelGain,
  outputLayout,
  speakerAt,
  speakerPlan,
  sweepFrequencyAt,
  sweepTop,
} from './logic';

const peak = (data: Float32Array | undefined) =>
  (data ?? new Float32Array()).reduce((max, value) => Math.max(max, Math.abs(value)), 0);

describe('levelGain', () => {
  it('converts dBFS to amplitude, within the range offered', () => {
    expect(levelGain(-6)).toBeCloseTo(0.501, 3);
    expect(levelGain(-20)).toBeCloseTo(0.1, 9);
    expect(levelGain(-60)).toBeCloseTo(0.001, 9);
    expect(levelGain(0)).toBeCloseTo(levelGain(-6), 9);
    expect(levelGain(-200)).toBeCloseTo(0.001, 9);
    expect(levelGain(Number.NaN)).toBeCloseTo(0.001, 9);
  });
});

describe('speakerPlan', () => {
  it('left sounds only in the left channel, with fades, at the level set', () => {
    const plan = speakerPlan('left', -20, 8000);
    expect(() => checkSpec(plan.spec)).not.toThrow();
    expect(plan.spec.ramp).toBe(FADE_SECONDS);
    const { channels } = synthesize(plan.spec);
    expect(peak(channels[0])).toBeGreaterThan(0.09);
    expect(peak(channels[0])).toBeLessThanOrEqual(0.1 + 1e-6);
    expect(peak(channels[1])).toBe(0);
    // Starts from silence: the first sample of a faded tone is zero.
    expect(channels[0]?.[0]).toBe(0);
    expect(plan.segments).toEqual([{ from: 0, to: plan.seconds, speaker: 'left' }]);
    expect(plan.spec.channels[0]?.tones[0]?.frequency).toBe(TEST_FREQUENCY);
  });

  it('right sounds only in the right channel; both in both, alike', () => {
    const right = synthesize(speakerPlan('right', -20, 8000).spec).channels;
    expect(peak(right[0])).toBe(0);
    expect(peak(right[1])).toBeGreaterThan(0.09);
    const both = synthesize(speakerPlan('both', -20, 8000).spec).channels;
    expect(both[0]).toEqual(both[1]);
    expect(peak(both[0])).toBeGreaterThan(0.09);
  });

  it('alternates left and right, never both at once', () => {
    const plan = speakerPlan('alternate', -20, 8000);
    expect(() => checkSpec(plan.spec)).not.toThrow();
    expect(plan.segments.map((segment) => segment.speaker)).toEqual(
      Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? 'left' : 'right')),
    );
    const { channels } = synthesize(plan.spec);
    const [left, right] = channels;
    for (let index = 0; index < (left?.length ?? 0); index++) {
      expect(Math.abs(left?.[index] ?? 0) > 0 && Math.abs(right?.[index] ?? 0) > 0).toBe(false);
    }
    // The segments cover the sound without gaps.
    plan.segments.forEach((segment, index) => {
      const next = plan.segments[index + 1];
      if (next) expect(next.from).toBeCloseTo(segment.to, 9);
    });
    expect(plan.segments.at(-1)?.to).toBeCloseTo(plan.seconds, 9);
  });

  it('sweeps from 20 Hz to 20 kHz on both channels at 48 kHz, lower at low rates', () => {
    const plan = speakerPlan('sweep', -30, 48_000);
    expect(plan.sweep).toMatchObject({ from: 20, to: 20_000 });
    expect(() => checkSpec(plan.spec)).not.toThrow();
    expect(sweepFrequencyAt(plan, 0)).toBeCloseTo(20, 9);
    expect(sweepFrequencyAt(plan, plan.seconds)).toBeCloseTo(20_000, 6);
    // Log sweep: half way is the geometric mean, 632 Hz.
    expect(sweepFrequencyAt(plan, plan.seconds / 2)).toBeCloseTo(Math.sqrt(20 * 20_000), 6);
    expect(sweepFrequencyAt(plan, -5)).toBeCloseTo(20, 9);
    expect(sweepFrequencyAt(speakerPlan('left', -30, 48_000), 1)).toBeNull();
    expect(sweepTop(44_100)).toBe(20_000);
    expect(sweepTop(32_000)).toBe(14_720);
    expect(sweepTop(96_000)).toBe(20_000);
    expect(() => checkSpec(speakerPlan('sweep', -30, 22_050).spec)).not.toThrow();
  });
});

describe('speakerAt', () => {
  it('finds the speaker at a time, and nothing outside the sound', () => {
    const plan = speakerPlan('alternate', -20, 8000);
    expect(speakerAt(plan.segments, 0)).toBe('left');
    expect(speakerAt(plan.segments, 1.1)).toBe('left');
    expect(speakerAt(plan.segments, 1.25)).toBe('right');
    expect(speakerAt(plan.segments, 2.6)).toBe('left');
    expect(speakerAt(plan.segments, -0.1)).toBeNull();
    expect(speakerAt(plan.segments, plan.seconds)).toBeNull();
    expect(speakerAt([], 1)).toBeNull();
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

const peakIn = (data: Float32Array | undefined, from: number, to: number) =>
  peak((data ?? new Float32Array()).subarray(Math.max(0, from), to));

describe('the sounds, rendered and measured', () => {
  const rate = 48_000;
  const beeps = [
    [0, 0.7],
    [0.95, 1.65],
    [1.9, 2.6],
  ] as const;

  it('each beep is 440 Hz on the named channel only, fading in and out, silent between', () => {
    for (const pattern of ['left', 'right'] as const) {
      const { channels } = synthesize(speakerPlan(pattern, -24, rate).spec);
      const [sounding, quiet] = pattern === 'left' ? channels : [channels[1], channels[0]];
      expect(quiet?.every((value) => value === 0)).toBe(true);
      const data = sounding ?? new Float32Array();
      const gain = levelGain(-24);
      // A raised-cosine fade reaches 2.45 % of full level a tenth of the way in.
      const edge = gain * 0.5 * (1 - Math.cos(Math.PI / 10)) + 1e-6;
      const tenth = Math.floor(FADE_SECONDS * rate * 0.1);
      for (const [start, end] of beeps) {
        const from = Math.round(start * rate);
        const to = Math.round(end * rate);
        expect(measuredFrequency(data, from + 0.1 * rate, to - 0.1 * rate, rate)).toBeCloseTo(
          TEST_FREQUENCY,
          1,
        );
        expect(Math.abs(data[from] ?? 1)).toBeLessThan(1e-6);
        expect(peakIn(data, from, from + tenth)).toBeLessThanOrEqual(edge);
        expect(peakIn(data, to - tenth, to)).toBeLessThanOrEqual(edge);
        expect(peakIn(data, from, to)).toBeCloseTo(gain, 3);
      }
      expect(peakIn(data, Math.round(0.7 * rate) + 1, Math.round(0.95 * rate) - 1)).toBe(0);
      expect(peakIn(data, Math.round(1.65 * rate) + 1, Math.round(1.9 * rate) - 1)).toBe(0);
      expect(Math.abs(data.at(-1) ?? 1)).toBeLessThan(1e-3);
    }
  });

  it('never goes above −6 dBFS (a peak of 0.501), and starts at −24 dBFS (0.063)', () => {
    for (const pattern of ['left', 'right', 'both', 'alternate', 'sweep'] as const) {
      const { channels } = synthesize(speakerPlan(pattern, 0, 8000).spec);
      for (const channel of channels) expect(peak(channel)).toBeLessThanOrEqual(0.5012);
    }
    expect(peak(synthesize(speakerPlan('both', -24, 8000).spec).channels[0])).toBeCloseTo(
      0.0631,
      3,
    );
  });

  it('the sweep rises in octaves from 20 Hz to under half of 8, 44.1, 48 and 96 kHz', () => {
    for (const sampleRate of [8000, 44_100, 48_000, 96_000]) {
      const plan = speakerPlan('sweep', -24, sampleRate);
      const top = sweepTop(sampleRate);
      expect(top).toBeLessThan(sampleRate / 2);
      expect(top).toBe(Math.min(20_000, Math.floor(sampleRate * 0.46)));
      let previous = 0;
      for (let step = 0; step <= 300; step++) {
        const frequency = sweepFrequencyAt(plan, (plan.seconds * step) / 300) ?? 0;
        expect(frequency).toBeGreaterThan(previous);
        expect(frequency).toBeLessThan(sampleRate / 2);
        previous = frequency;
      }
      expect(previous).toBeCloseTo(top, 6);
    }
  });

  it('the rendered sweep is where the octave rule puts it, and is not folded at 8 kHz', () => {
    const plan = speakerPlan('sweep', -24, rate);
    const { channels } = synthesize(plan.spec);
    const data = channels[0] ?? new Float32Array();
    expect(channels[1]).toEqual(channels[0]);
    // A quarter of the way in, a log sweep is at 20 × 1000^¼ ≈ 112 Hz; a linear one would be at 5 kHz.
    for (const share of [0.25, 0.5, 0.75]) {
      const at = Math.round(plan.seconds * share * rate);
      const expected = 20 * (20_000 / 20) ** share;
      const measured = measuredFrequency(data, at - 0.05 * rate, at + 0.05 * rate, rate);
      expect(Math.abs(measured / expected - 1)).toBeLessThan(0.01);
    }
    const low = speakerPlan('sweep', -24, 8000);
    const lowData = synthesize(low.spec).channels[0] ?? new Float32Array();
    const end = lowData.length;
    // The last tenth of a second, before the fade: close to 3,680 Hz, not its fold at 4,320 Hz.
    const measured = measuredFrequency(lowData, end - 800, end - 300, 8000);
    expect(measured).toBeGreaterThan(3500);
    expect(measured).toBeLessThan(3690);
  });
});

describe('outputLayout', () => {
  it('reads the channel count the browser reports', () => {
    expect(outputLayout(1)).toBe('mono');
    expect(outputLayout(2)).toBe('stereo');
    expect(outputLayout(6)).toBe('surround');
    expect(outputLayout(32)).toBe('surround');
    expect(outputLayout(0)).toBe('unreported');
    expect(outputLayout(Number.NaN)).toBe('unreported');
  });
});
