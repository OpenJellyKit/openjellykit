import { describe, expect, it } from 'vitest';
import { decodeWav } from '@/engines/audio-buffer';
import { synthesize, synthToWav } from '@/engines/tone-synth';
import { defaultValues } from '@/lib/fields';
import { toneReadout, toneSpec, wavName } from './logic';
import { fields, type Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  ...defaultValues(fields),
  ...overrides,
});

const peakOf = (data: Float32Array | undefined) =>
  (data ?? new Float32Array()).reduce((most, value) => Math.max(most, Math.abs(value)), 0);

describe('toneSpec', () => {
  it('makes a steady 440 Hz sine at −20 dBFS by default, in one channel', () => {
    const spec = toneSpec(options());
    expect(spec.sampleRate).toBe(48_000);
    expect(spec.seconds).toBe(5);
    expect(spec.channels).toEqual([{ tones: [{ waveform: 'sine', frequency: 440, gain: 0.1 }] }]);
    const data = synthesize(spec).channels[0];
    expect(peakOf(data)).toBeCloseTo(0.1, 3);
  });

  it('puts the tone in one ear when asked, leaving the other silent', () => {
    const left = toneSpec(options({ output: 'left' }));
    expect(left.channels.length).toBe(2);
    expect(left.channels[1]?.tones).toEqual([]);
    const right = toneSpec(options({ output: 'right', duration: 0.5 }));
    const audio = synthesize(right);
    expect(peakOf(audio.channels[0])).toBe(0);
    expect(peakOf(audio.channels[1])).toBeGreaterThan(0.09);
  });

  it('describes a sweep with its range, shape and waveform', () => {
    const spec = toneSpec(
      options({
        mode: 'sweep',
        waveform: 'square',
        startFrequency: 20,
        endFrequency: 20_000,
        curve: 'linear',
      }),
    );
    expect(spec.channels[0]?.tones[0]).toEqual({
      waveform: 'square',
      frequency: 20,
      endFrequency: 20_000,
      curve: 'linear',
      gain: 0.1,
    });
  });

  it('splits a binaural beat across the ears around the base tone', () => {
    const spec = toneSpec(options({ mode: 'binaural', carrier: 200, beat: 10, volume: 0 }));
    expect(spec.channels.map((channel) => channel.tones[0]?.frequency)).toEqual([195, 205]);
    expect(spec.channels[0]?.tones[0]?.gain).toBe(1);
    expect(spec.channels[0]?.noise).toBeUndefined();
  });

  it('shares the volume between the tones and the noise, so the peak stays where it was set', () => {
    const spec = toneSpec(
      options({ mode: 'binaural', noise: 'pink', noiseLevel: 0, volume: -6, duration: 1 }),
    );
    const left = spec.channels[0];
    const peak = 10 ** (-6 / 20);
    expect(left?.tones[0]?.gain).toBeCloseTo(peak / 2, 9);
    expect(left?.noise).toEqual({ color: 'pink', gain: expect.closeTo(peak / 2, 9) });
    for (const channel of synthesize(spec).channels) {
      expect(peakOf(channel)).toBeLessThanOrEqual(peak + 1e-6);
    }
  });

  it('ignores a positive volume rather than clipping', () => {
    expect(toneSpec(options({ volume: 6 })).channels[0]?.tones[0]?.gain).toBe(1);
  });

  it('plays at another rate when asked', () => {
    expect(toneSpec(options(), 44_100).sampleRate).toBe(44_100);
  });

  it('refuses a tone the sample rate cannot hold', () => {
    expect(() => toneSpec(options({ frequency: 30_000 }))).toThrow(
      '30,000 Hz is too high for a 48,000 Hz sample rate, which holds frequencies up to 24,000 Hz.',
    );
    expect(() => toneSpec(options({ frequency: 30_000, sampleRate: '96000' }))).not.toThrow();
    expect(() =>
      toneSpec(options({ mode: 'sweep', endFrequency: 22_050, sampleRate: '44100' })),
    ).toThrow('22,050 Hz is too high');
  });

  it('refuses a beat as wide as the base tone, and lengths out of range', () => {
    expect(() => toneSpec(options({ mode: 'binaural', carrier: 40, beat: 40 }))).toThrow(
      'The beat must be smaller than the base tone, so that both ears get a tone.',
    );
    expect(() => toneSpec(options({ duration: 0 }))).toThrow(
      'The length must be more than 0 seconds and at most 10 minutes.',
    );
    expect(() => toneSpec(options({ duration: 601 }))).toThrow('at most 10 minutes');
    expect(() => toneSpec(options({ frequency: Number.NaN }))).toThrow(
      'Each frequency must be at least 1 Hz.',
    );
  });

  it('writes a WAV of the chosen rate, depth and length', () => {
    const spec = toneSpec(options({ duration: 0.25, sampleRate: '44100', output: 'left' }));
    const wav = decodeWav(synthToWav(spec, { bitDepth: '24' }));
    expect(wav?.sampleRate).toBe(44_100);
    expect(wav?.channels.length).toBe(2);
    expect(wav?.channels[0]?.length).toBe(11_025);
  });
});

describe('wavName', () => {
  it('names the file after the sound', () => {
    expect(wavName(options())).toBe('tone-440hz-sine.wav');
    expect(wavName(options({ frequency: 261.63, waveform: 'triangle' }))).toBe(
      'tone-261_63hz-triangle.wav',
    );
    expect(wavName(options({ mode: 'sweep' }))).toBe('sweep-20-20000hz-log.wav');
    expect(wavName(options({ mode: 'binaural', beat: 4.5 }))).toBe('binaural-4_5hz-on-200hz.wav');
  });
});

describe('toneReadout', () => {
  it('names the nearest note, the period and the wavelength of a steady tone', () => {
    const readout = toneReadout(options());
    expect(readout.summary?.text).toBe('Sine at 440 Hz, 5 seconds');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '440 Hz',
      'A4',
      '2.273 ms',
    ]);
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '78 cm',
      '-20 dBFS',
      // 5 s × 48,000 × 2 bytes + 44.
      '469 KB',
    ]);
  });

  it('gives cents off the nearest note, and metres for low notes', () => {
    const readout = toneReadout(options({ frequency: 100 }));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe('G2 +35 cents');
    const rows = readout.sections[1];
    expect(rows?.kind === 'rows' && rows.rows[0]?.value).toBe('3.43 m');
    const flat = toneReadout(options({ frequency: 435 })).sections[0];
    expect(flat?.kind === 'stats' && flat.stats[1]?.value).toBe('A4 −20 cents');
  });

  it('gives a log sweep’s rate in octaves and a linear one’s in Hz', () => {
    const log = toneReadout(
      options({ mode: 'sweep', startFrequency: 100, endFrequency: 1600, duration: 8 }),
    ).sections[0];
    expect(log?.kind === 'stats' && log.stats[1]?.value).toBe('0.5 octaves a second');
    const linear = toneReadout(
      options({
        mode: 'sweep',
        startFrequency: 1000,
        endFrequency: 100,
        curve: 'linear',
        duration: 3,
      }),
    ).sections[0];
    expect(linear?.kind === 'stats' && linear.stats[1]?.value).toBe('300 Hz a second');
  });

  it('says what each ear hears for a binaural beat, and that headphones are needed', () => {
    const readout = toneReadout(options({ mode: 'binaural', beat: 6, carrier: 150 }));
    expect(readout.summary?.text).toBe('6 Hz binaural beat on a 150 Hz tone, 5 seconds');
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '6 Hz',
      '147 Hz',
      '153 Hz',
    ]);
    expect(readout.sections.at(-1)).toMatchObject({ kind: 'note', tone: 'info' });
  });
});

describe('hostile input', () => {
  it('refuses cleared or impossible numbers with a ToolError, never NaN samples', () => {
    for (const overrides of [
      { duration: Number.NaN },
      { frequency: Number.NaN },
      { frequency: 0 },
      { mode: 'sweep' as const, endFrequency: Number.NaN },
      { mode: 'binaural' as const, beat: Number.NaN },
    ]) {
      expect(() => toneReadout(options(overrides)), JSON.stringify(overrides)).toThrow(/./);
    }
  });

  it('keeps a full-volume binaural beat with full noise inside full scale', () => {
    const spec = toneSpec(
      options({ mode: 'binaural', volume: 0, noise: 'white', noiseLevel: 0, duration: 1 }),
    );
    const { channels } = synthesize(spec);
    for (const channel of channels) expect(peakOf(channel)).toBeLessThanOrEqual(1);
  });
});
