import { describe, expect, it } from 'vitest';
import { chainOutputShape, runChain } from '@/engines/audio-effects';
import {
  CEILING_DB,
  VOICES,
  describeResult,
  latestPreviewStart,
  outputName,
  pitchSteps,
  previewCaption,
  strengthOf,
  voiceChain,
} from './logic';
import type { Voice } from './options';

const RATE = 16_000;

/** A voice-like test signal: a 150 Hz buzz with harmonics, swelling and fading. */
function voiceLike(seconds: number, amplitude = 0.6): Float32Array {
  return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => {
    const t = i / RATE;
    const swell = Math.sin((Math.PI * t) / seconds);
    let sum = 0;
    for (let h = 1; h <= 8; h += 1) sum += Math.sin(2 * Math.PI * 150 * h * t) / h;
    return amplitude * swell * sum * 0.5;
  });
}

/** Frequency of a pure tone from its upward zero crossings. */
function frequencyOf(channel: Float32Array): number {
  let first = -1;
  let last = -1;
  let count = 0;
  for (let i = Math.floor(channel.length * 0.2); i < channel.length * 0.8; i += 1) {
    const a = channel[i - 1] ?? 0;
    const b = channel[i] ?? 0;
    if (a < 0 && b >= 0) {
      const at = i - 1 + a / (a - b);
      if (first < 0) first = at;
      else count += 1;
      last = at;
    }
  }
  return (count * RATE) / (last - first);
}

describe('strength and pitch', () => {
  it('maps 0 to 100 onto 3 to 9 semitones', () => {
    expect(pitchSteps(strengthOf({ strength: 0 }))).toBe(3);
    expect(pitchSteps(strengthOf({ strength: 50 }))).toBe(6);
    expect(pitchSteps(strengthOf({ strength: 100 }))).toBe(9);
  });

  it('refuses a strength outside 0 to 100 or not whole', () => {
    for (const strength of [-1, 101, 12.5, Number.NaN]) {
      expect(() => strengthOf({ strength })).toThrow(
        'The strength must be a whole number from 0 to 100.',
      );
    }
  });

  it('refuses an unknown voice', () => {
    expect(() => voiceChain({ voice: 'whisper' as Voice, strength: 50 }, RATE)).toThrow(
      'Choose one of the voices in the list.',
    );
  });
});

describe('voices', () => {
  it('deep and chipmunk move a tone by the promised semitones and keep the length', () => {
    const tone = Float32Array.from(
      { length: RATE },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / RATE),
    );
    const deep = runChain(
      { sampleRate: RATE, channels: [tone] },
      voiceChain({ voice: 'deep', strength: 50 }, RATE),
    );
    expect(deep.audio.channels[0]?.length).toBe(RATE);
    expect(frequencyOf(deep.audio.channels[0] as Float32Array)).toBeCloseTo(440 / 2 ** 0.5, -1);
    const high = runChain(
      { sampleRate: RATE, channels: [tone] },
      voiceChain({ voice: 'chipmunk', strength: 0 }, RATE),
    );
    expect(frequencyOf(high.audio.channels[0] as Float32Array)).toBeCloseTo(440 * 2 ** 0.25, -1);
  });

  it('every voice at every strength: no NaN, inside full scale, the length it predicts', () => {
    const input = { sampleRate: RATE, channels: [voiceLike(1.2, 0.95)] };
    const ceiling = 10 ** (CEILING_DB / 20);
    for (const voice of VOICES) {
      for (const strength of [0, 50, 100]) {
        const chain = voiceChain({ voice, strength }, RATE);
        const { audio, report } = runChain(input, chain);
        const shape = chainOutputShape(
          { frames: input.channels[0]?.length ?? 0, channels: 1 },
          RATE,
          chain,
        );
        expect(report.frames).toBe(shape.frames);
        expect(audio.channels).toHaveLength(voice === 'hall' ? 2 : 1);
        for (const channel of audio.channels) {
          // One assertion per channel, not per sample: thousands of expect() calls are slow.
          expect(channel.every(Number.isFinite)).toBe(true);
          expect(channel.every((value) => Math.abs(value) <= ceiling + 1e-7)).toBe(true);
        }
        expect(report.outputPeak).toBeGreaterThan(0.05);
      }
    }
  });

  it('echo and hall add their tails; the others keep the length', () => {
    const frames = RATE * 2;
    const length = (voice: Voice, strength: number) =>
      chainOutputShape({ frames, channels: 1 }, RATE, voiceChain({ voice, strength }, RATE)).frames;
    expect(length('deep', 100)).toBe(frames);
    expect(length('robot', 100)).toBeGreaterThan(frames); // its short metallic echo rings out
    expect(length('radio', 100)).toBe(frames);
    // Echo at strength 0: 0.15 s, feedback 0.2 -> 1 + ceil(log 0.001 / log 0.2) = 6 repeats.
    expect(length('echo', 0)).toBe(frames + 6 * Math.round(0.15 * RATE));
    // Hall at strength 100: a 5 s reverb time plus 20 ms pre-delay.
    expect(length('hall', 100)).toBe(frames + Math.round(5.02 * RATE));
  });

  it('the old radio cuts the low and high ends', () => {
    const rms = (channel: Float32Array) =>
      Math.sqrt(channel.reduce((sum, v) => sum + v * v, 0) / channel.length);
    const tone = (frequency: number) =>
      Float32Array.from(
        { length: RATE },
        (_, i) => 0.2 * Math.sin((2 * Math.PI * frequency * i) / RATE),
      );
    const through = (frequency: number) =>
      rms(
        runChain(
          { sampleRate: RATE, channels: [tone(frequency)] },
          voiceChain({ voice: 'radio', strength: 50 }, RATE),
        ).audio.channels[0] as Float32Array,
      );
    expect(through(1500) / through(100)).toBeGreaterThan(30);
    expect(through(1500) / through(6500)).toBeGreaterThan(10);
  });

  it('keeps filter corners under Nyquist for a low sample rate', () => {
    for (const voice of VOICES) {
      expect(() => voiceChain({ voice, strength: 0 }, 3000)).not.toThrow();
      const chain = voiceChain({ voice, strength: 0 }, 3000);
      expect(() =>
        runChain({ sampleRate: 3000, channels: [new Float32Array(300)] }, chain),
      ).not.toThrow();
    }
  });

  it('silence stays silence in every voice', () => {
    for (const voice of VOICES) {
      const { audio } = runChain(
        { sampleRate: RATE, channels: [new Float32Array(RATE / 2)] },
        voiceChain({ voice, strength: 100 }, RATE),
      );
      for (const channel of audio.channels) expect(channel.every((v) => v === 0)).toBe(true);
    }
  });
});

describe('names and captions', () => {
  it('names the file after the voice', () => {
    expect(outputName('interview.m4a', 'robot')).toBe('interview-robot.wav');
    expect(outputName('Grüße, Ünïcødé 🎤.mp3', 'deep')).toBe('Grüße, Ünïcødé 🎤-deep.wav');
    expect(outputName('', 'hall')).toBe('voice-hall.wav');
  });

  it('describes the WAV it will make', () => {
    expect(describeResult({ frames: 48_000 * 60, channels: 1 }, 48_000, '16')).toBe(
      'The result is a 16-bit WAV file, 1:00 long, about 5.49 MB.',
    );
    expect(describeResult({ frames: 44_100 * 90, channels: 2 }, 44_100, '24')).toBe(
      'The result is a 24-bit WAV file, 1:30 long, about 22.7 MB.',
    );
  });

  it('keeps the preview inside the recording', () => {
    expect(latestPreviewStart(10)).toBe(0);
    expect(latestPreviewStart(75.5)).toBe(60);
    expect(previewCaption(30, 75.5)).toMatch(/0:30 to 0:45/);
    expect(previewCaption(500, 75.5)).toMatch(/1:00 to 1:15/);
    expect(previewCaption(0, 8)).toMatch(/0:00 to 0:08/);
  });
});

describe('reviewer probes', () => {
  const ceiling = 10 ** (CEILING_DB / 20);
  const tone = (frequency: number, seconds: number, rate: number, amplitude = 0.5) =>
    Float32Array.from(
      { length: Math.round(seconds * rate) },
      (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / rate),
    );

  it('every voice works at 8 kHz and 192 kHz, inside full scale, with no NaN', () => {
    for (const rate of [8000, 192_000]) {
      const input = { sampleRate: rate, channels: [tone(300, 0.4, rate, 0.9)] };
      for (const voice of VOICES) {
        const { audio, report } = runChain(input, voiceChain({ voice, strength: 100 }, rate));
        expect(report.sampleRate).toBe(rate);
        for (const channel of audio.channels) {
          expect(channel.every(Number.isFinite)).toBe(true);
        }
        expect(report.outputPeak).toBeLessThanOrEqual(ceiling + 1e-7);
        expect(report.outputPeak).toBeGreaterThan(0.05);
      }
    }
  });

  it('deep and chipmunk span 3 to 9 semitones: 2^(±3/12) and 2^(±9/12) of the pitch', () => {
    const rate = RATE;
    const input = { sampleRate: rate, channels: [tone(400, 1, rate)] };
    const ratio = (voice: Voice, strength: number) =>
      frequencyOf(
        runChain(input, voiceChain({ voice, strength }, rate)).audio.channels[0] as Float32Array,
      ) / 400;
    expect(ratio('deep', 0)).toBeCloseTo(0.8409, 1);
    expect(ratio('deep', 100)).toBeCloseTo(0.5946, 1);
    expect(ratio('chipmunk', 100)).toBeCloseTo(1.6818, 1);
    expect(Math.abs(ratio('deep', 100) - 0.5946)).toBeLessThan(0.01);
    expect(Math.abs(ratio('chipmunk', 100) - 1.6818)).toBeLessThan(0.02);
  });

  it('a one-sample recording and a 5.1 file with the voice in the centre', () => {
    const one = { sampleRate: RATE, channels: [Float32Array.of(0.5)] };
    for (const voice of VOICES) {
      const { audio } = runChain(one, voiceChain({ voice, strength: 50 }, RATE));
      for (const channel of audio.channels) expect(channel.every(Number.isFinite)).toBe(true);
    }
    const silent = () => new Float32Array(RATE);
    const surround = {
      sampleRate: RATE,
      channels: [silent(), silent(), voiceLike(1), silent(), silent(), silent()],
    };
    const { report } = runChain(surround, voiceChain({ voice: 'robot', strength: 50 }, RATE));
    expect(report.channels).toBe(2);
    expect(report.outputPeak).toBeGreaterThan(0.1);
  });

  it('refuses hostile settings in words', () => {
    for (const strength of [Number.NaN, Number.POSITIVE_INFINITY, -1, 101, 50.5]) {
      expect(() => voiceChain({ voice: 'deep', strength }, RATE)).toThrow(/strength must be/);
    }
    expect(() => voiceChain({ voice: '__proto__' as Voice, strength: 50 }, RATE)).toThrow(
      /Choose one of the voices/,
    );
  });

  it('names files with odd names sensibly', () => {
    expect(outputName('.wav', 'echo')).toBe('.wav-echo.wav');
    expect(outputName('a.b.c.ogg', 'radio')).toBe('a.b.c-radio.wav');
    expect(outputName('日本語の声', 'chipmunk')).toBe('日本語の声-chipmunk.wav');
  });
});
