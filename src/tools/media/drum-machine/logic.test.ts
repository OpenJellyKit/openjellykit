import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  INSTRUMENTS,
  KITS,
  MAX_BARS,
  PRESETS,
  STEPS,
  applyFilter,
  barSeconds,
  biquad,
  checkRequest,
  emptyPattern,
  fileName,
  liveTempo,
  noiseSource,
  panGains,
  patternFrom,
  presetPattern,
  rebaseBar,
  renderPattern,
  stepSeconds,
  stepTime,
  synthesizeHit,
  synthesizeKit,
  type RenderRequest,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const BASE: RenderRequest = {
  pattern: patternFrom({ kick: 'x...............' }),
  kit: 'analog',
  bpm: 120,
  swing: 50,
  bars: 1,
  sampleRate: 48_000,
  loop: false,
  volume: 1,
};

function firstSound(channel: Float32Array, from = 0): number {
  for (let n = from; n < channel.length; n += 1) if (Math.abs(channel[n] ?? 0) > 1e-6) return n;
  return -1;
}

describe('timing', () => {
  it('has sixteenth-note steps', () => {
    expect(stepSeconds(120)).toBe(0.125);
    expect(barSeconds(120)).toBe(2);
    expect(barSeconds(60)).toBe(4);
  });

  it('swings every second step', () => {
    expect(stepTime(0, 120, 50)).toBe(0);
    expect(stepTime(1, 120, 50)).toBeCloseTo(0.125, 12);
    expect(stepTime(1, 120, 60)).toBeCloseTo(0.15, 12);
    expect(stepTime(1, 120, 75)).toBeCloseTo(0.1875, 12);
    expect(stepTime(2, 120, 75)).toBeCloseTo(0.25, 12);
    expect(stepTime(15, 120, 50)).toBeCloseTo(1.875, 12);
  });
});

describe('tempo changes while playing', () => {
  it('keeps the last playable tempo while a number is half typed', () => {
    const current = { bpm: 110, swing: 50 };
    for (const bpm of [0, -5, 1, 12, 301, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(liveTempo({ bpm, swing: 50 }, current)).toEqual(current);
    }
    expect(liveTempo({ bpm: 120, swing: 80 }, current)).toEqual(current);
    expect(liveTempo({ bpm: 120, swing: 60 }, current)).toEqual({ bpm: 120, swing: 60 });
  });

  it('never books a step before the one already booked when the tempo jumps', () => {
    for (const [from, to] of [
      [
        { bpm: 110, swing: 50 },
        { bpm: 300, swing: 50 },
      ],
      [
        { bpm: 300, swing: 75 },
        { bpm: 40, swing: 50 },
      ],
      [
        { bpm: 90, swing: 66 },
        { bpm: 180, swing: 75 },
      ],
    ] as const) {
      for (let step = 1; step < STEPS; step += 1) {
        const booked = 10 + stepTime(step - 1, from.bpm, from.swing);
        const next = 10 + stepTime(step, from.bpm, from.swing);
        const barStart = rebaseBar(10, step, from, to);
        expect(barStart + stepTime(step, to.bpm, to.swing)).toBeCloseTo(next, 9);
        expect(barStart + stepTime(step, to.bpm, to.swing)).toBeGreaterThan(booked);
      }
    }
  });
});

describe('patterns', () => {
  it('reads rows of x and dots', () => {
    const pattern = patternFrom({ snare: '....x.......x...' });
    expect(pattern).toHaveLength(INSTRUMENTS.length);
    expect(pattern.every((row) => row.length === STEPS)).toBe(true);
    expect(pattern[1]?.flatMap((on, step) => (on ? [step] : []))).toEqual([4, 12]);
    expect(emptyPattern().flat().some(Boolean)).toBe(false);
  });

  it('has a beat in every preset', () => {
    for (const preset of PRESETS) {
      const pattern = presetPattern(preset);
      expect(pattern.flat().some(Boolean)).toBe(true);
      expect(() => checkRequest({ ...BASE, pattern })).not.toThrow();
    }
  });
});

describe('sounds', () => {
  it.each(KITS)('%s kit: every hit is finite, peaks at its level and ends in silence', (kit) => {
    const hits = synthesizeKit(kit, 44_100);
    for (const instrument of INSTRUMENTS) {
      const hit = hits[instrument];
      expect(hit.length).toBeGreaterThan(100);
      let peak = 0;
      for (const value of hit) {
        expect(Number.isFinite(value)).toBe(true);
        peak = Math.max(peak, Math.abs(value));
      }
      expect(peak).toBeGreaterThan(0.2);
      expect(peak).toBeLessThanOrEqual(0.9 + 1e-6);
      expect(Math.abs(hit[hit.length - 1] ?? 1)).toBe(0);
    }
  });

  it('is the same every time', () => {
    expect(synthesizeHit('snare', 'analog', 48_000)).toEqual(
      synthesizeHit('snare', 'analog', 48_000),
    );
  });

  it('makes a kick whose energy is low and a hat whose energy is high', () => {
    const kick = synthesizeHit('kick', 'analog', 48_000);
    const hat = synthesizeHit('closedHat', 'analog', 48_000);
    const crossings = (samples: Float32Array) => {
      let count = 0;
      for (let n = 1; n < samples.length; n += 1) {
        if ((samples[n - 1] ?? 0) < 0 !== (samples[n] ?? 0) < 0) count += 1;
      }
      return count / (samples.length / 48_000);
    };
    expect(crossings(kick)).toBeLessThan(400);
    expect(crossings(hat)).toBeGreaterThan(8000);
  });

  it('filters: a lowpass passes DC and a highpass blocks it', () => {
    const ones = () => new Float32Array(4800).fill(1);
    expect(applyFilter(ones(), biquad('lowpass', 1000, 0.707, 48_000)).at(-1)).toBeCloseTo(1, 4);
    expect(applyFilter(ones(), biquad('highpass', 1000, 0.707, 48_000)).at(-1)).toBeCloseTo(0, 4);
  });

  it('noise stays within -1 and 1 and repeats for a seed', () => {
    const a = noiseSource(5);
    const b = noiseSource(5);
    for (let i = 0; i < 1000; i += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(Math.abs(value)).toBeLessThanOrEqual(1);
    }
  });
});

describe('render', () => {
  it('is exactly the bars long, plus the last hit’s tail when not looping', () => {
    const looped = renderPattern({ ...BASE, loop: true, bars: 2 });
    expect(looped.channels[0].length).toBe(2 * 2 * 48_000);
    const open = renderPattern({ ...BASE, bars: 2 });
    expect(open.channels[0].length).toBeGreaterThan(2 * 2 * 48_000);
  });

  it('puts each hit on the sample nearest its step, swung', () => {
    const pattern = patternFrom({ rim: '.x..............' });
    const straight = renderPattern({ ...BASE, pattern });
    expect(firstSound(straight.channels[0])).toBe(Math.round(0.125 * 48_000) + 1);
    const swung = renderPattern({ ...BASE, pattern, swing: 60 });
    expect(firstSound(swung.channels[0])).toBe(Math.round(0.15 * 48_000) + 1);
  });

  it('repeats the bar, and counts the hits', () => {
    const render = renderPattern({
      ...BASE,
      pattern: patternFrom({ rim: 'x...............' }),
      bars: 3,
    });
    expect(render.hits).toBe(3);
    const second = firstSound(render.channels[0], 2 * 48_000 - 10);
    expect(second).toBe(2 * 48_000 + 1);
  });

  it('wraps the tail of the last hit onto the start in a loop', () => {
    const pattern = patternFrom({ openHat: '...............x' });
    const looped = renderPattern({ ...BASE, pattern, loop: true });
    expect(Math.abs(looped.channels[0][10] ?? 0)).toBeGreaterThan(0);
    const open = renderPattern({ ...BASE, pattern });
    expect(open.channels[0][10]).toBe(0);
  });

  it('lets a closed hat choke a ringing open hat', () => {
    const choked = renderPattern({
      ...BASE,
      pattern: patternFrom({ openHat: 'x...............', closedHat: '..x.............' }),
    });
    const free = renderPattern({ ...BASE, pattern: patternFrom({ openHat: 'x...............' }) });
    // 20 ms after the closed hat (at 0.25 s) the open hat has gone and only the short closed hat rings.
    const at = Math.round(0.4 * 48_000);
    expect(Math.abs(free.channels[1][at] ?? 0)).toBeGreaterThan(1e-4);
    expect(choked.channels[1][at]).toBe(0);
  });

  it('pans with constant power', () => {
    const [left, right] = panGains(0);
    expect(left).toBeCloseTo(Math.SQRT1_2, 12);
    expect(right).toBeCloseTo(Math.SQRT1_2, 12);
    expect(panGains(-1)[1]).toBeCloseTo(0, 12);
    expect(panGains(1)[0]).toBeCloseTo(0, 12);
    const [l, r] = panGains(0.3);
    expect(l * l + r * r).toBeCloseTo(1, 12);
    expect(panGains(5)).toEqual(panGains(1));
  });

  it('turns the mix down rather than clip when everything hits at once', () => {
    const all = patternFrom(Object.fromEntries(INSTRUMENTS.map((name) => [name, 'x'.repeat(16)])));
    const render = renderPattern({ ...BASE, pattern: all });
    expect(render.limited).toBe(true);
    for (const channel of render.channels) {
      for (const value of channel) expect(Math.abs(value)).toBeLessThanOrEqual(0.98 + 1e-6);
    }
    const quiet = renderPattern({ ...BASE, volume: 0.5 });
    expect(quiet.limited).toBe(false);
    expect(quiet.gain).toBe(0.5);
  });

  it('renders the longest file allowed', () => {
    const render = renderPattern({
      ...BASE,
      bpm: 300,
      bars: MAX_BARS,
      sampleRate: 44_100,
      loop: true,
    });
    expect(render.channels[0].length).toBe(Math.round(MAX_BARS * barSeconds(300) * 44_100));
  });
});

describe('checks', () => {
  it('refuses what it cannot render, in words', () => {
    expect(() => checkRequest({ ...BASE, bpm: 20 })).toThrow(new ToolError(s.badBpm(40, 300)));
    expect(() => checkRequest({ ...BASE, bpm: Number.NaN })).toThrow(ToolError);
    expect(() => checkRequest({ ...BASE, swing: 80 })).toThrow(new ToolError(s.badSwing(50, 75)));
    expect(() => checkRequest({ ...BASE, bars: 0 })).toThrow(new ToolError(s.badBars(MAX_BARS)));
    expect(() => checkRequest({ ...BASE, bars: 1.5 })).toThrow(new ToolError(s.badBars(MAX_BARS)));
    expect(() => checkRequest({ ...BASE, bpm: 40, bars: 128 })).toThrow(
      new ToolError(s.tooLong(10)),
    );
    expect(() => checkRequest({ ...BASE, sampleRate: 22_050 })).toThrow(new ToolError(s.badRate));
    expect(() => checkRequest({ ...BASE, pattern: emptyPattern() })).toThrow(
      new ToolError(s.emptyPattern),
    );
    expect(() => checkRequest({ ...BASE, kit: '__proto__' as never })).toThrow(
      new ToolError(s.badKit),
    );
  });

  it('agrees with the option fields', () => {
    expect(fields.bars.max).toBe(MAX_BARS);
    expect(fields.kit.options.map((option) => option.value)).toEqual([...KITS]);
    expect(() =>
      checkRequest({
        ...BASE,
        bpm: fields.bpm.default,
        swing: fields.swing.default,
        bars: fields.bars.default,
      }),
    ).not.toThrow();
  });

  it('names the file after the tempo and length', () => {
    expect(fileName(120.4, 8)).toBe('drums-120bpm-8bars.wav');
  });
});
