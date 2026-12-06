import { describe, expect, it } from 'vitest';
import { decodeWav, peak, type AudioData } from '@/engines/audio-buffer';
import { outputName, removeVocals, renderVocalRemoved, type RemoveOptions } from './logic';

const RATE = 44_100;
const full: RemoveOptions = {
  strength: 100,
  keepBass: false,
  bassHz: 120,
  output: 'mono',
  louder: false,
};

const tone = (frequency: number, amplitude: number, seconds = 1) =>
  Float32Array.from(
    { length: Math.round(seconds * RATE) },
    (_, index) => Math.sin((2 * Math.PI * frequency * index) / RATE) * amplitude,
  );

const add = (...parts: Float32Array[]) =>
  Float32Array.from({ length: parts[0]?.length ?? 0 }, (_, index) =>
    parts.reduce((sum, part) => sum + (part[index] ?? 0), 0),
  );

const rms = (channel: Float32Array, from = 0) => {
  let sum = 0;
  for (let index = from; index < channel.length; index += 1) sum += (channel[index] ?? 0) ** 2;
  return Math.sqrt(sum / (channel.length - from));
};

/** Correlation with a reference, to measure how much of it a channel holds. */
const amountOf = (channel: Float32Array, reference: Float32Array, from = 0) => {
  let dot = 0;
  let norm = 0;
  for (let index = from; index < channel.length; index += 1) {
    dot += (channel[index] ?? 0) * (reference[index] ?? 0);
    norm += (reference[index] ?? 0) ** 2;
  }
  return dot / norm;
};

// A "song": a centred voice at 1 kHz, a guitar only on the left at 330 Hz,
// and a centred bass at 55 Hz.
const voice = tone(1000, 0.3);
const guitar = tone(330, 0.2);
const bassLine = tone(55, 0.3);
const song: AudioData = {
  sampleRate: RATE,
  channels: [add(voice, guitar, bassLine), add(voice, bassLine)],
};

describe('removeVocals', () => {
  it('cancels the centre and keeps half of a side-only part, by hand', () => {
    const audio: AudioData = {
      sampleRate: RATE,
      channels: [Float32Array.from([0.5, 0.2, -0.4]), Float32Array.from([0.5, -0.2, 0])],
    };
    const result = removeVocals(audio, full);
    // S = (L - R) / 2 = [0, 0.2, -0.2] on both sides.
    expect(Array.from(result.channels[0] ?? [])).toEqual([0, 0.2, -0.2].map(Math.fround));
    expect(Array.from(result.channels[1] ?? [])).toEqual([0, 0.2, -0.2].map(Math.fround));
    const wide = removeVocals(audio, { ...full, output: 'wide' });
    expect(Array.from(wide.channels[1] ?? [], (value) => value + 0)).toEqual(
      [0, -0.2, 0.2].map(Math.fround),
    );
  });

  it('takes out a centred voice and keeps an off-centre instrument', () => {
    const result = removeVocals(song, full);
    const left = result.channels[0] ?? new Float32Array();
    expect(Math.abs(amountOf(left, voice))).toBeLessThan(1e-6);
    expect(amountOf(left, guitar)).toBeCloseTo(0.5, 6);
    expect(Math.abs(amountOf(left, bassLine))).toBeLessThan(1e-6);
  });

  it('puts the centred bass back when asked, and still drops the voice', () => {
    const result = removeVocals(song, { ...full, keepBass: true, bassHz: 150 });
    const left = result.channels[0] ?? new Float32Array();
    const settled = RATE / 2;
    // The steep low pass keeps 55 Hz nearly whole (with a phase shift) and 1 kHz almost not at all.
    expect(rms(left, settled)).toBeGreaterThan(0.2);
    expect(Math.abs(amountOf(left, voice, settled))).toBeLessThan(0.005);
    expect(amountOf(left, guitar, settled)).toBeCloseTo(0.5, 1);
  });

  it('mixes the original back in below full strength', () => {
    const half = removeVocals(song, { ...full, strength: 50 });
    expect(amountOf(half.channels[0] ?? new Float32Array(), voice)).toBeCloseTo(0.5, 6);
    expect(amountOf(half.channels[1] ?? new Float32Array(), voice)).toBeCloseTo(0.5, 6);
  });

  it('raises the result to -1 dBFS when asked', () => {
    const result = removeVocals(song, { ...full, louder: true });
    expect(20 * Math.log10(peak(result))).toBeCloseTo(-1, 4);
  });

  it('uses only the first two channels of a surround file', () => {
    const surround: AudioData = {
      sampleRate: RATE,
      channels: [guitar, new Float32Array(guitar.length), voice, voice, voice, voice],
    };
    const result = removeVocals(surround, full);
    expect(result.channels).toHaveLength(2);
    expect(amountOf(result.channels[0] ?? new Float32Array(), guitar)).toBeCloseTo(0.5, 6);
  });

  it('refuses a mono file', () => {
    expect(() => removeVocals({ sampleRate: RATE, channels: [voice] }, full)).toThrow(
      'This file has only one channel.',
    );
  });

  it('refuses two identical channels instead of saving silence', () => {
    expect(() => removeVocals({ sampleRate: RATE, channels: [voice, voice] }, full)).toThrow(
      'The left and right channels are identical',
    );
  });

  it('refuses a result that is all but silent', () => {
    const almost = Float32Array.from(voice, (value, index) => (index === 0 ? value + 2e-5 : value));
    expect(() => removeVocals({ sampleRate: RATE, channels: [almost, voice] }, full)).toThrow(
      'Almost nothing is left after removing the centre.',
    );
  });

  it('refuses a mono recording whose sides differ only by codec noise, rather than raising the noise', () => {
    // A mono song saved as lossy stereo: the sides differ by about -70 dB of noise.
    const music = add(voice, bassLine);
    let seed = 1;
    const noisy = Float32Array.from(music, (value) => {
      seed = (seed * 16_807) % 2_147_483_647;
      return value + (seed / 2_147_483_647 - 0.5) * 3e-4;
    });
    for (const options of [
      { ...full, louder: true },
      { ...full, keepBass: true, louder: true },
    ]) {
      expect(() => removeVocals({ sampleRate: RATE, channels: [noisy, music] }, options)).toThrow(
        'Almost nothing is left after removing the centre.',
      );
    }
    // A real but quiet stereo part (here -30 dB) is still worked on.
    const quietSide = add(music, tone(330, 0.02));
    expect(() =>
      removeVocals({ sampleRate: RATE, channels: [quietSide, music] }, full),
    ).not.toThrow();
  });

  it('handles empty audio and leaves the input alone', () => {
    const empty = removeVocals(
      { sampleRate: RATE, channels: [new Float32Array(0), new Float32Array(0)] },
      { ...full, keepBass: true, louder: true },
    );
    expect(empty.channels.map((channel) => channel.length)).toEqual([0, 0]);
    const before = Float32Array.from(song.channels[0] ?? []);
    removeVocals(song, { ...full, keepBass: true });
    expect(song.channels[0]).toEqual(before);
  });
});

describe('renderVocalRemoved', () => {
  it('writes a stereo WAV of the same length', () => {
    const decoded = decodeWav(renderVocalRemoved(song, full, '16'));
    expect(decoded?.channels).toHaveLength(2);
    expect(decoded?.channels[0]?.length).toBe(RATE);
    expect(decoded?.sampleRate).toBe(RATE);
  });
});

describe('outputName', () => {
  it('marks the file as a karaoke track', () => {
    expect(outputName('Canción 🎶.flac')).toBe('Canción 🎶-karaoke.wav');
  });
});
