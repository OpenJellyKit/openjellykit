import { describe, expect, it } from 'vitest';
import type { AudioData } from '@/engines/audio-buffer';
import { outputName, outputSampleRate, planMp3, prepareAudio } from './logic';
import type { Options } from './options';

const options = (overrides: Partial<Options> = {}): Options => ({
  mode: 'cbr',
  bitrate: '192',
  quality: '2',
  channels: 'keep',
  sampleRate: 'original',
  ...overrides,
});

const stereo = (frames = 200, sampleRate = 44_100): AudioData => ({
  sampleRate,
  channels: [new Float32Array(frames).fill(0.5), new Float32Array(frames).fill(-0.25)],
});

describe('planMp3', () => {
  it('plans CBR by default and switches cleanly to VBR quality', () => {
    expect(planMp3(options())).toEqual({
      sampleRate: undefined,
      channels: 'keep',
      bitrateKbps: 192,
    });
    expect(planMp3(options({ mode: 'cbr', bitrate: '320', sampleRate: '44100' }))).toEqual({
      sampleRate: 44_100,
      channels: 'keep',
      bitrateKbps: 320,
    });
    expect(planMp3(options({ mode: 'vbr', quality: '0', channels: 'mono' }))).toEqual({
      sampleRate: undefined,
      channels: 'mono',
      quality: 0,
    });
    expect(planMp3(options({ mode: 'vbr', quality: '9', sampleRate: '48000' }))).toEqual({
      sampleRate: 48_000,
      channels: 'keep',
      quality: 9,
    });
  });
});

describe('prepareAudio', () => {
  it('keeps mono or stereo as-is when channels is keep', () => {
    const input = stereo(64, 48_000);
    const out = prepareAudio(input, planMp3(options()));
    expect(out.channels).toHaveLength(2);
    expect(out.sampleRate).toBe(48_000);
    expect(out.channels[0]?.[0]).toBe(0.5);
  });

  it('mixes to mono and stereo on demand', () => {
    const monoOut = prepareAudio(stereo(64), planMp3(options({ channels: 'mono' })));
    expect(monoOut.channels).toHaveLength(1);
    expect(monoOut.channels[0]?.[0]).toBeCloseTo(0.125, 5);

    const monoIn: AudioData = { sampleRate: 44_100, channels: [new Float32Array(32).fill(0.4)] };
    const stereoOut = prepareAudio(monoIn, planMp3(options({ channels: 'stereo' })));
    expect(stereoOut.channels).toHaveLength(2);
    expect(stereoOut.channels[0]?.[0]).toBeCloseTo(0.4, 5);
    expect(stereoOut.channels[1]?.[0]).toBeCloseTo(0.4, 5);
  });

  it('downmixes 5.1 surround audio cleanly to stereo without clipping', () => {
    const length = 16;
    const surround: AudioData = {
      sampleRate: 48_000,
      channels: [
        new Float32Array(length).fill(1), // L
        new Float32Array(length).fill(1), // R
        new Float32Array(length).fill(1), // C
        new Float32Array(length).fill(1), // LFE (omitted)
        new Float32Array(length).fill(1), // SL
        new Float32Array(length).fill(1), // SR
      ],
    };
    const out = prepareAudio(surround, planMp3(options()));
    expect(out.channels).toHaveLength(2);
    // Normalized by weight sum so full-scale channels stay <= 1.0.
    expect(out.channels[0]?.[0]).toBeCloseTo(1, 5);
    expect(out.channels[1]?.[0]).toBeCloseTo(1, 5);

    // Centre dialogue only: appears equally in both channels.
    const centreOnly: AudioData = {
      sampleRate: 48_000,
      channels: [
        new Float32Array(length),
        new Float32Array(length),
        new Float32Array(length).fill(0.8),
        new Float32Array(length),
        new Float32Array(length),
        new Float32Array(length),
      ],
    };
    const mixed = prepareAudio(centreOnly, planMp3(options()));
    expect(mixed.channels[0]?.[0]).toBeGreaterThan(0.2);
    expect(mixed.channels[0]?.[0]).toBeCloseTo(mixed.channels[1]?.[0] ?? 0, 5);
  });

  it('resamples when an explicit output sample rate differs from decoded rate', () => {
    const out = prepareAudio(stereo(800, 8_000), planMp3(options({ sampleRate: '44100' })));
    expect(out.sampleRate).toBe(44_100);
    expect(out.channels[0]?.length).toBeGreaterThan(4000);
  });
});

describe('outputSampleRate', () => {
  it('maps original rates through mp3SampleRate and honors explicit choices', () => {
    expect(outputSampleRate(44_100, planMp3(options()))).toBe(44_100);
    expect(outputSampleRate(96_000, planMp3(options()))).toBe(48_000);
    expect(outputSampleRate(88_200, planMp3(options()))).toBe(44_100);
    expect(outputSampleRate(8_000, planMp3(options({ sampleRate: '44100' })))).toBe(44_100);
    expect(outputSampleRate(44_100, planMp3(options({ sampleRate: '48000' })))).toBe(48_000);
  });
});

describe('outputName', () => {
  it('replaces the extension with .mp3 and avoids colliding with existing .mp3 names', () => {
    expect(outputName('take-01.wav')).toBe('take-01.mp3');
    expect(outputName('Voice Memo.M4A')).toBe('Voice Memo.mp3');
    expect(outputName('Café 🎵.flac')).toBe('Café 🎵.mp3');
    expect(outputName('already.mp3')).toBe('already-converted.mp3');
    expect(outputName('ALREADY.MP3')).toBe('ALREADY-converted.mp3');
    expect(outputName('')).toBe('audio.mp3');
  });
});
