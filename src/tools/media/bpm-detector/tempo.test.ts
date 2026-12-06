import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_RATE,
  analyseRhythm,
  autocorrelate,
  compareTempos,
  estimateTempo,
  frameSizes,
  onsetEnvelope,
  tapTempo,
} from './tempo';

/** A small repeatable noise source. */
function noise(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 4294967296) * 2 - 1;
  };
}

type Hit = { at: number; kind: 'kick' | 'snare' | 'hat' };

/** Synthesised drums at the given times: a falling sine kick, a noisy snare, a short hat. */
export function drums(hits: Hit[], seconds: number, rate = ANALYSIS_RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  const random = noise(42);
  for (const hit of hits) {
    const start = Math.round(hit.at * rate);
    const length = Math.round((hit.kind === 'hat' ? 0.04 : 0.2) * rate);
    let phase = 0;
    for (let i = 0; i < length && start + i < out.length; i += 1) {
      const t = i / rate;
      let value: number;
      if (hit.kind === 'kick') {
        phase += (2 * Math.PI * (50 + 100 * Math.exp(-t / 0.03))) / rate;
        value = 0.8 * Math.sin(phase) * Math.exp(-t / 0.08);
      } else if (hit.kind === 'snare') {
        value = 0.4 * random() * Math.exp(-t / 0.05);
      } else {
        value = 0.15 * random() * Math.exp(-t / 0.01);
      }
      out[start + i] = (out[start + i] ?? 0) + value;
    }
  }
  return out;
}

/** Kick on every beat, snare on 2 and 4, hats on the off-beats. */
function groove(bpm: number, seconds: number, offset = 0.1): Float32Array {
  const beat = 60 / bpm;
  const hits: Hit[] = [];
  for (let i = 0; offset + i * beat < seconds; i += 1) {
    const at = offset + i * beat;
    hits.push({ at, kind: 'kick' });
    if (i % 2 === 1) hits.push({ at, kind: 'snare' });
    hits.push({ at: at + beat / 2, kind: 'hat' });
  }
  return drums(hits, seconds);
}

function tempoOf(samples: Float32Array, min = 80, max = 160, rate = ANALYSIS_RATE) {
  const rhythm = analyseRhythm({ sampleRate: rate, channels: [samples] });
  return estimateTempo(rhythm.acf, rhythm.frameRate, min, max);
}

describe('tempo estimate', () => {
  it.each([90, 100, 120, 128, 140, 155.5])('finds %s BPM in a drum groove', (bpm) => {
    const estimate = tempoOf(groove(bpm, 30));
    expect(estimate).not.toBeNull();
    expect(Math.abs((estimate?.bpm ?? 0) - bpm)).toBeLessThan(0.3);
    expect(estimate?.clarity ?? 0).toBeGreaterThan(0.3);
  });

  it('settles octave doubt by the range chosen', () => {
    const music = groove(120, 30);
    expect(Math.abs((tempoOf(music, 60, 120)?.bpm ?? 0) - 60)).toBeLessThan(0.3);
    expect(Math.abs((tempoOf(music, 100, 200)?.bpm ?? 0) - 120)).toBeLessThan(0.3);
  });

  it('finds a tempo from kicks alone, and at 44.1 kHz', () => {
    const beat = 60 / 174;
    const hits: Hit[] = [];
    for (let i = 0; i * beat < 20; i += 1) hits.push({ at: i * beat, kind: 'kick' });
    expect(Math.abs((tempoOf(drums(hits, 20), 120, 240)?.bpm ?? 0) - 174)).toBeLessThan(0.3);
    const hi = drums(hits, 20, 44_100);
    expect(Math.abs((tempoOf(hi, 120, 240, 44_100)?.bpm ?? 0) - 174)).toBeLessThan(0.3);
  });

  it('finds nothing in silence or a steady tone, and reports little clarity in noise', () => {
    expect(tempoOf(new Float32Array(ANALYSIS_RATE * 10))).toBeNull();
    const tone = Float32Array.from({ length: ANALYSIS_RATE * 10 }, (_, n) =>
      Math.sin((2 * Math.PI * 440 * n) / ANALYSIS_RATE),
    );
    expect(tempoOf(tone)).toBeNull();
    const random = noise(9);
    const hiss = Float32Array.from({ length: ANALYSIS_RATE * 20 }, () => 0.3 * random());
    const estimate = tempoOf(hiss);
    expect(estimate === null || estimate.clarity < 0.08).toBe(true);
  });

  it('finds the beat of a very quiet recording (-40 dB)', () => {
    const quiet = groove(120, 20).map((value) => value * 0.01);
    expect(Math.abs((tempoOf(quiet)?.bpm ?? 0) - 120)).toBeLessThan(0.3);
  });

  it('keeps to the range, including its edges', () => {
    const estimate = tempoOf(groove(128, 20), 80, 160);
    expect(estimate?.bpm ?? 0).toBeGreaterThanOrEqual(80);
    expect(estimate?.bpm ?? 0).toBeLessThan(160);
    expect(estimateTempo(new Float64Array(10), 86, 100, 100)).toBeNull();
  });
});

describe('tempo estimate on other grooves', () => {
  it('finds a syncopated rock beat (kick on 1 and the and of 3, snare on 2 and 4)', () => {
    const bpm = 97.3;
    const beat = 60 / bpm;
    const hits: Hit[] = [];
    for (let bar = 0; bar * 4 * beat < 30; bar += 1) {
      const at = 0.05 + bar * 4 * beat;
      hits.push({ at, kind: 'kick' }, { at: at + 2.5 * beat, kind: 'kick' });
      hits.push({ at: at + beat, kind: 'snare' }, { at: at + 3 * beat, kind: 'snare' });
      for (let eighth = 0; eighth < 8; eighth += 1) {
        hits.push({ at: at + (eighth * beat) / 2, kind: 'hat' });
      }
    }
    const estimate = tempoOf(drums(hits, 30), 80, 160);
    expect(Math.abs((estimate?.bpm ?? 0) - bpm)).toBeLessThan(0.3);
  });

  it('finds a tempo in a long stereo file whose channels differ', () => {
    const left = groove(132, 90);
    const right = new Float32Array(left.length);
    const rhythm = analyseRhythm({ sampleRate: ANALYSIS_RATE, channels: [left, right] });
    const estimate = estimateTempo(rhythm.acf, rhythm.frameRate, 100, 200);
    expect(Math.abs((estimate?.bpm ?? 0) - 132)).toBeLessThan(0.3);
  });
});

describe('envelope', () => {
  it('chooses a window of about 46 ms', () => {
    expect(frameSizes(22_050)).toEqual({ window: 1024, hop: 256 });
    expect(frameSizes(48_000)).toEqual({ window: 2048, hop: 512 });
    expect(frameSizes(96_000)).toEqual({ window: 4096, hop: 1024 });
  });

  it('is empty for audio shorter than one window, and its autocorrelation too', () => {
    const envelope = onsetEnvelope(new Float32Array(100), ANALYSIS_RATE);
    expect(envelope.values.length).toBe(0);
    expect(autocorrelate(envelope).length).toBe(0);
  });

  it('peaks where the drums hit', () => {
    const envelope = onsetEnvelope(drums([{ at: 1, kind: 'kick' }], 2), ANALYSIS_RATE);
    let best = 0;
    envelope.values.forEach((value, index) => {
      if (value > (envelope.values[best] ?? 0)) best = index;
    });
    expect(Math.abs(best / envelope.frameRate - 1)).toBeLessThan(0.05);
  });

  it('analyses at most ten minutes', () => {
    const rhythm = analyseRhythm({ sampleRate: 1000, channels: [new Float32Array(1000 * 700)] });
    expect(rhythm.seconds).toBe(700);
    expect(rhythm.analysedSeconds).toBe(600);
  });
});

describe('tap tempo', () => {
  it('needs two taps, then follows the line through them', () => {
    let state = tapTempo([], 1000);
    expect(state.bpm).toBeNull();
    state = tapTempo(state.taps, 1500);
    expect(state.bpm).toBeCloseTo(120, 6);
    state = tapTempo(state.taps, 2000);
    expect(state.bpm).toBeCloseTo(120, 6);
  });

  it('smooths uneven taps and starts again after a pause', () => {
    let taps: number[] = [];
    let bpm: number | null = null;
    for (const time of [0, 480, 1010, 1490, 2000, 2510]) ({ taps, bpm } = tapTempo(taps, time));
    expect(Math.abs((bpm ?? 0) - 120)).toBeLessThan(2);
    ({ taps, bpm } = tapTempo(taps, 9000));
    expect(taps).toEqual([9000]);
    expect(bpm).toBeNull();
  });

  it('keeps only the latest taps', () => {
    let taps: number[] = [];
    for (let i = 0; i < 40; i += 1) taps = tapTempo(taps, i * 400).taps;
    expect(taps.length).toBe(16);
  });

  it('ignores a tap that does not move forward', () => {
    const state = tapTempo([1000], 1000);
    expect(state.taps).toEqual([1000]);
  });

  it('relates a tapped tempo to the estimate', () => {
    expect(compareTempos(120, 121)).toBe('agree');
    expect(compareTempos(120, 60.5)).toBe('half');
    expect(compareTempos(120, 238)).toBe('double');
    expect(compareTempos(120, 90)).toBe('differ');
  });
});
