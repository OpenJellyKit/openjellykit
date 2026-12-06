import { describe, expect, it } from 'vitest';
import { decodeWav, peak, type AudioData } from '@/engines/audio-buffer';
import { defaultValues } from '@/lib/fields';
import { CEILING, PRESETS, bandsFor, equalize, outputName, renderEqualized } from './logic';
import { fields, type Options } from './options';

const RATE = 44_100;
const defaults = defaultValues(fields) as Options;
const withOptions = (patch: Partial<Options>): Options => ({ ...defaults, ...patch });

const tone = (frequency: number, seconds = 1, amplitude = 0.5, rate = RATE) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, index) => Math.sin((2 * Math.PI * frequency * index) / rate) * amplitude,
  );

const settledRms = (channel: Float32Array) => {
  const start = Math.floor(channel.length / 2);
  let sum = 0;
  for (let index = start; index < channel.length; index += 1) sum += (channel[index] ?? 0) ** 2;
  return Math.sqrt(sum / (channel.length - start));
};

const changeDb = (options: Partial<Options>, frequency: number, rate = RATE) => {
  const input = tone(frequency, 1, 0.1, rate);
  const { audio } = equalize(
    { sampleRate: rate, channels: [input] },
    bandsFor(withOptions(options)),
    false,
  );
  return 20 * Math.log10(settledRms(audio.channels[0] ?? input) / settledRms(input));
};

describe('bandsFor', () => {
  it('refuses a flat custom setting, as it would change nothing', () => {
    expect(() => bandsFor(defaults)).toThrow(
      'Every band is set to 0 dB and no filter is on, so the file would not change.',
    );
  });

  it('turns each custom control into its band', () => {
    expect(
      bandsFor(
        withOptions({
          lowCut: true,
          lowCutHz: 60,
          lowGain: 3,
          mid1Gain: -2,
          mid1Q: 4,
          mid2Gain: 1.5,
          mid2Freq: 2500,
          highGain: -6,
          highCut: true,
          highCutHz: 15_000,
        }),
      ),
    ).toEqual([
      { kind: 'highpass', frequency: 60 },
      { kind: 'lowshelf', frequency: 120, gainDb: 3 },
      { kind: 'peaking', frequency: 500, gainDb: -2, q: 4 },
      { kind: 'peaking', frequency: 2500, gainDb: 1.5, q: 1 },
      { kind: 'highshelf', frequency: 8000, gainDb: -6 },
      { kind: 'lowpass', frequency: 15_000 },
    ]);
  });

  it('ignores the custom controls when a preset is chosen', () => {
    expect(bandsFor(withOptions({ preset: 'bass-boost', mid1Gain: 12 }))).toEqual(
      PRESETS['bass-boost'],
    );
  });

  it('has a valid, non-empty set of bands for every preset', () => {
    for (const preset of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
      expect(bandsFor(withOptions({ preset })).length).toBeGreaterThan(0);
    }
  });

  it('passes on the engine message for a value out of range', () => {
    expect(() => bandsFor(withOptions({ mid1Gain: 3, mid1Q: 0 }))).toThrow(
      'A filter Q of 0 cannot be used.',
    );
  });
});

describe('equalize', () => {
  it('boosts a tone at the centre of a peaking band by the band gain', () => {
    expect(changeDb({ mid1Gain: 6, mid1Freq: 1000 }, 1000)).toBeCloseTo(6, 1);
    expect(changeDb({ mid2Gain: -9, mid2Freq: 3000, mid2Q: 2 }, 3000)).toBeCloseTo(-9, 1);
  });

  it('leaves tones far from a narrow band alone', () => {
    expect(changeDb({ mid1Gain: 12, mid1Freq: 1000, mid1Q: 8 }, 8000)).toBeCloseTo(0, 1);
  });

  it('makes the presets do what their names say', () => {
    expect(changeDb({ preset: 'bass-boost' }, 40)).toBeGreaterThan(5);
    expect(changeDb({ preset: 'bass-boost' }, 5000)).toBeCloseTo(0, 1);
    expect(changeDb({ preset: 'treble-cut' }, 15_000)).toBeLessThan(-5);
    expect(changeDb({ preset: 'rumble' }, 30)).toBeLessThan(-30);
    expect(changeDb({ preset: 'rumble' }, 1000)).toBeCloseTo(0, 1);
    expect(changeDb({ preset: 'telephone' }, 100)).toBeLessThan(-30);
    expect(changeDb({ preset: 'telephone' }, 1000)).toBeCloseTo(0, 0);
    expect(changeDb({ preset: 'telephone' }, 10_000)).toBeLessThan(-30);
  });

  it('skips bands above what a low sample rate can hold', () => {
    // A 12 kHz high shelf does nothing to an 8 kHz file, and nothing breaks.
    expect(changeDb({ highGain: 12, highFreq: 12_000 }, 1000, 8000)).toBeCloseTo(0, 6);
  });

  it('lowers the whole result to the ceiling when a boost would clip', () => {
    const audio: AudioData = {
      sampleRate: RATE,
      channels: [tone(1000, 1, 0.9), tone(1000, 1, 0.45)],
    };
    const bands = bandsFor(withOptions({ mid1Gain: 12, mid1Freq: 1000 }));
    const guarded = equalize(audio, bands, true);
    expect(peak(guarded.audio)).toBeCloseTo(CEILING, 6);
    expect(guarded.gainDb).toBeLessThan(-8);
    // The balance between the channels is kept.
    expect(
      peak({ sampleRate: RATE, channels: [guarded.audio.channels[1] ?? new Float32Array()] }),
    ).toBeCloseTo(CEILING / 2, 2);
    const raw = equalize(audio, bands, false);
    expect(peak(raw.audio)).toBeGreaterThan(3);
    expect(raw.gainDb).toBe(0);
  });

  it('does not raise a result that is already under full scale', () => {
    const audio: AudioData = { sampleRate: RATE, channels: [tone(1000, 0.5, 0.1)] };
    const result = equalize(audio, bandsFor(withOptions({ mid1Gain: -6 })), true);
    expect(result.gainDb).toBe(0);
    expect(peak(result.audio)).toBeLessThan(0.1);
  });

  it('leaves the input untouched and handles empty audio', () => {
    const input = tone(440, 0.1);
    const copy = Float32Array.from(input);
    equalize({ sampleRate: RATE, channels: [input] }, PRESETS.smile, true);
    expect(input).toEqual(copy);
    const empty = equalize(
      { sampleRate: RATE, channels: [new Float32Array(0)] },
      PRESETS.voice,
      true,
    );
    expect(empty.audio.channels[0]?.length).toBe(0);
  });
});

describe('renderEqualized', () => {
  it('writes a WAV of the same length, rate and channel count', () => {
    const audio: AudioData = {
      sampleRate: 22_050,
      channels: [tone(200, 0.5, 0.5, 22_050), tone(300, 0.5, 0.5, 22_050)],
    };
    const wav = renderEqualized(audio, PRESETS['bass-cut'], true, '24');
    const decoded = decodeWav(wav);
    expect(decoded?.sampleRate).toBe(22_050);
    expect(decoded?.channels).toHaveLength(2);
    expect(decoded?.channels[0]?.length).toBe(11_025);
  });
});

describe('outputName', () => {
  it('adds a suffix and the WAV extension, keeping Unicode', () => {
    expect(outputName('Interview Ünïcode 🎤.mp3')).toBe('Interview Ünïcode 🎤-eq.wav');
    expect(outputName('.mp3')).toBe('.mp3-eq.wav');
  });
});
