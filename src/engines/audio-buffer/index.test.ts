import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BUDGET_MINUTES,
  applyGain,
  applyOps,
  changeSpeed,
  checkBudget,
  checkDuration,
  concat,
  countClipped,
  dbToGain,
  decodeAudio,
  downmixToStereo,
  decodeWav,
  encodeWav,
  extractChannel,
  fade,
  gainToDb,
  normalize,
  peak,
  probeDuration,
  remixChannels,
  render,
  resample,
  reverse,
  rms,
  sniffSampleRate,
  swapChannels,
  toMono,
  toStereo,
  trim,
  type AudioData,
} from './index';

const audio = (sampleRate: number, ...channels: number[][]): AudioData => ({
  sampleRate,
  channels: channels.map((values) => Float32Array.from(values)),
});

const sine = (frequency: number, sampleRate: number, seconds: number, amplitude = 0.5) =>
  Float32Array.from(
    { length: Math.round(sampleRate * seconds) },
    (_, index) => amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate),
  );

const values = (channel: Float32Array | undefined) => Array.from(channel ?? []);

describe('levels', () => {
  it('converts between decibels and gain', () => {
    expect(dbToGain(0)).toBe(1);
    expect(dbToGain(20)).toBeCloseTo(10, 12);
    expect(dbToGain(-6)).toBeCloseTo(0.501187, 6);
    expect(gainToDb(0.5)).toBeCloseTo(-6.0206, 4);
    expect(gainToDb(0)).toBe(-Infinity);
  });

  it('finds the peak across channels, ignoring NaN and Infinity', () => {
    expect(peak(audio(8000, [0.1, -0.7, Infinity], [0.3, NaN, -Infinity]))).toBeCloseTo(0.7, 6);
    expect(peak(audio(8000, []))).toBe(0);
    expect(peak({ sampleRate: 8000, channels: [] })).toBe(0);
  });

  it('measures RMS: a full-scale sine is 1/√2 and non-finite samples count as silence', () => {
    expect(rms({ sampleRate: 48_000, channels: [sine(1000, 48_000, 1, 1)] })).toBeCloseTo(
      Math.SQRT1_2,
      4,
    );
    expect(rms(audio(8000, [1, -1, 1, -1]))).toBe(1);
    expect(rms(audio(8000, [1, Infinity, -Infinity, NaN]))).toBeCloseTo(0.5, 6);
    expect(rms(audio(8000, []))).toBe(0);
  });

  it('counts finite samples beyond full scale', () => {
    expect(countClipped(audio(8000, [1, 1.0001, -2, Infinity, -Infinity, NaN], [0.5, -1]))).toBe(2);
  });
});

describe('applyGain', () => {
  it('scales by the decibel amount without changing the input', () => {
    const input = audio(8000, [0.1, -0.2]);
    const louder = applyGain(input, 20);
    expect(values(louder.channels[0])).toEqual([expect.closeTo(1, 5), expect.closeTo(-2, 5)]);
    expect(values(input.channels[0])).toEqual([expect.closeTo(0.1, 6), expect.closeTo(-0.2, 6)]);
    expect(peak(applyGain(input, -6.0206))).toBeCloseTo(0.1, 4);
  });
});

describe('fade', () => {
  const ones = (count: number) => audio(4, Array(count).fill(1));

  it('fades in linearly from exactly zero', () => {
    const result = fade(ones(8), { fadeIn: 1, fadeOut: 0, curve: 'linear' });
    expect(values(result.channels[0])).toEqual([0, 0.25, 0.5, 0.75, 1, 1, 1, 1]);
  });

  it('fades out linearly to exactly zero', () => {
    const result = fade(ones(8), { fadeIn: 0, fadeOut: 1, curve: 'linear' });
    expect(values(result.channels[0])).toEqual([1, 1, 1, 1, 0.75, 0.5, 0.25, 0]);
  });

  it('uses a sine for equal power and a raised cosine for the S-curve', () => {
    const power = fade(ones(4), { fadeIn: 1, fadeOut: 0, curve: 'equal-power' });
    expect(values(power.channels[0])).toEqual([
      0,
      expect.closeTo(Math.sin(Math.PI / 8), 6),
      expect.closeTo(Math.SQRT1_2, 6),
      expect.closeTo(Math.sin((3 * Math.PI) / 8), 6),
    ]);
    const s = fade(ones(4), { fadeIn: 1, fadeOut: 0, curve: 's-curve' });
    expect(values(s.channels[0])).toEqual([
      0,
      expect.closeTo((1 - Math.SQRT1_2) / 2, 6),
      expect.closeTo(0.5, 6),
      expect.closeTo((1 + Math.SQRT1_2) / 2, 6),
    ]);
  });

  it('covers the whole clip when a fade is longer than it, in every channel', () => {
    const result = fade(audio(4, [1, 1], [1, 1]), { fadeIn: 10, fadeOut: 10, curve: 'linear' });
    expect(values(result.channels[0])).toEqual([0, 0]);
    expect(values(result.channels[1])).toEqual([0, 0]);
  });

  it('leaves the audio alone for zero or negative lengths, and copes with empty audio', () => {
    expect(values(fade(ones(3), { fadeIn: -1, fadeOut: 0, curve: 'linear' }).channels[0])).toEqual([
      1, 1, 1,
    ]);
    expect(
      values(fade(audio(4, []), { fadeIn: 1, fadeOut: 1, curve: 'linear' }).channels[0]),
    ).toEqual([]);
  });
});

describe('normalize', () => {
  it('moves the peak to the target and reports the gain', () => {
    const { audio: result, gainDb } = normalize(audio(8000, [0.25, -0.5], [0.1, 0]), -1);
    expect(gainToDb(peak(result))).toBeCloseTo(-1, 5);
    expect(gainDb).toBeCloseTo(-1 - gainToDb(0.5), 6);
  });

  it('can lower a file that is too hot', () => {
    const { audio: result, gainDb } = normalize(audio(8000, [2, -1]), 0);
    expect(peak(result)).toBeCloseTo(1, 6);
    expect(gainDb).toBeCloseTo(-6.0206, 4);
  });

  it('refuses silence', () => {
    expect(() => normalize(audio(8000, [0, 0]), -1)).toThrow(
      'This audio is completely silent, so there is no peak to normalize to.',
    );
  });
});

describe('channel operations', () => {
  const stereo = audio(8000, [1, 2, 3], [-1, 0, 1]);

  it('reverses every channel', () => {
    const result = reverse(stereo);
    expect(values(result.channels[0])).toEqual([3, 2, 1]);
    expect(values(result.channels[1])).toEqual([1, 0, -1]);
    expect(values(stereo.channels[0])).toEqual([1, 2, 3]);
  });

  it('reversing twice gives back the original', () => {
    const input = { sampleRate: 8000, channels: [sine(440, 8000, 0.1)] };
    expect(values(reverse(reverse(input)).channels[0])).toEqual(values(input.channels[0]));
  });

  it('averages to mono', () => {
    expect(values(toMono(stereo).channels[0])).toEqual([0, 1, 2]);
    expect(toMono(stereo).channels).toHaveLength(1);
    expect(values(toMono(audio(8000, [3], [0], [0])).channels[0])).toEqual([1]);
  });

  it('makes stereo from mono, keeps stereo and keeps the front pair of surround', () => {
    const fromMono = toStereo(audio(8000, [0.5, 0.25]));
    expect(fromMono.channels.map(values)).toEqual([
      [0.5, 0.25],
      [0.5, 0.25],
    ]);
    expect(toStereo(stereo).channels.map(values)).toEqual(stereo.channels.map(values));
    expect(toStereo(audio(8000, [1], [2], [3], [4])).channels.map(values)).toEqual([[1], [2]]);
  });

  it('swaps left and right, and needs stereo to do so', () => {
    expect(swapChannels(stereo).channels.map(values)).toEqual([
      [-1, 0, 1],
      [1, 2, 3],
    ]);
    expect(() => swapChannels(audio(8000, [1]))).toThrow(
      'This needs a stereo file, and this one has a single channel.',
    );
  });

  it('extracts one channel and names a missing one', () => {
    expect(values(extractChannel(stereo, 1).channels[0])).toEqual([-1, 0, 1]);
    expect(() => extractChannel(audio(8000, [1]), 1)).toThrow('This needs a stereo file');
    expect(() => extractChannel(audio(8000, [1], [2], [3]), 5)).toThrow(
      'Channel 6 does not exist: this file has 3 channels.',
    );
  });

  it('downmixes surround to stereo without clipping or touching the input', () => {
    const quad = audio(8000, [1, -1], [0.5, 0], [1, -1], [-0.5, 0]);
    expect(downmixToStereo(quad).channels.map(values)).toEqual([
      [1, -1],
      [0, 0],
    ]);
    // 5.1: L R C LFE SL SR, every channel at full scale; LFE is left out.
    const full = [1, 1, 1, 1, 1, 1].map((value) => [value, -value]);
    const five = downmixToStereo(audio(48000, ...full));
    for (const channel of five.channels) {
      expect(channel[0]).toBeCloseTo(1, 6);
      expect(channel[1]).toBeCloseTo(-1, 6);
    }
    // 7.1 adds the second surround pair.
    const seven = downmixToStereo(audio(48000, ...[1, 1, 1, 1, 1, 1, 1, 1].map((v) => [v])));
    expect(
      seven.channels
        .map(values)
        .flat()
        .every((v) => Math.abs(v - 1) < 1e-6),
    ).toBe(true);
    // The centre goes to both sides equally; a lone left stays on the left.
    const centre = downmixToStereo(audio(48000, [0], [0], [1], [0], [0], [0]));
    expect(centre.channels[0]![0]).toBeCloseTo(centre.channels[1]![0]!, 9);
    const left = downmixToStereo(audio(48000, [1], [0], [0], [0], [0], [0]));
    expect(left.channels[1]![0]).toBe(0);
    expect(left.channels[0]![0]).toBeGreaterThan(0);
    // Other layouts keep the front pair.
    expect(downmixToStereo(audio(8000, [1], [2], [3])).channels.map(values)).toEqual([[1], [2]]);
    // Mono and stereo pass through toStereo; empty audio stays empty and finite.
    expect(downmixToStereo(audio(8000, [0.5])).channels.map(values)).toEqual([[0.5], [0.5]]);
    const empty = downmixToStereo(audio(8000, [], [], [], [], [], []));
    expect(empty.channels.map(values)).toEqual([[], []]);
    expect(empty.sampleRate).toBe(8000);
    // Input arrays are not mutated or shared.
    expect(values(quad.channels[0])).toEqual([1, -1]);
    const result = downmixToStereo(quad);
    expect(result.channels[0]).not.toBe(quad.channels[0]);
  });

  it('dispatches every remix mode', () => {
    expect(remixChannels(stereo, 'mono').channels).toHaveLength(1);
    expect(remixChannels(stereo, 'stereo').channels).toHaveLength(2);
    expect(values(remixChannels(stereo, 'swap').channels[0])).toEqual([-1, 0, 1]);
    expect(values(remixChannels(stereo, 'left').channels[0])).toEqual([1, 2, 3]);
    expect(values(remixChannels(stereo, 'right').channels[0])).toEqual([-1, 0, 1]);
  });
});

describe('trim', () => {
  const clip = audio(
    10,
    Array.from({ length: 30 }, (_, index) => index),
  );

  it('cuts at the nearest samples', () => {
    expect(values(trim(clip, 1, 2).channels[0])).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    expect(values(trim(clip, 0.04, 0.26).channels[0])).toEqual([0, 1, 2]);
    expect(values(trim(clip, 2.5, null).channels[0])).toEqual([25, 26, 27, 28, 29]);
  });

  it('stops at the end when the end time is past it', () => {
    expect(values(trim(clip, 2.8, 100).channels[0])).toEqual([28, 29]);
  });

  it('refuses a start past the end and an end before the start', () => {
    expect(() => trim(clip, 3, null)).toThrow('The start time is past the end of the audio.');
    expect(() => trim(clip, 2, 1)).toThrow('The end time must be after the start time.');
    expect(() => trim(clip, 1, 1)).toThrow('The end time must be after the start time.');
  });
});

describe('concat', () => {
  it('joins clips end to end, widening mono to match stereo', () => {
    const joined = concat([audio(8000, [1, 2]), audio(8000, [3], [4])]);
    expect(joined.channels.map(values)).toEqual([
      [1, 2, 3],
      [1, 2, 4],
    ]);
  });

  it('refuses different rates and an empty list', () => {
    expect(() => concat([audio(8000, [1]), audio(44_100, [1])])).toThrow(
      'These clips have different sample rates.',
    );
    expect(() => concat([])).toThrow('There is no audio to join.');
  });
});

describe('resampling and speed', () => {
  const compare = (actual: Float32Array, expected: (index: number) => number, margin: number) => {
    let worst = 0;
    for (let index = margin; index < actual.length - margin; index += 1) {
      worst = Math.max(worst, Math.abs((actual[index] ?? 0) - expected(index)));
    }
    return worst;
  };

  it('resamples a sine to another rate with the same frequency', () => {
    const input = { sampleRate: 48_000, channels: [sine(440, 48_000, 0.5)] };
    const result = resample(input, 44_100);
    expect(result.sampleRate).toBe(44_100);
    expect(result.channels[0]).toHaveLength(22_050);
    const error = compare(
      result.channels[0] as Float32Array,
      (index) => 0.5 * Math.sin((2 * Math.PI * 440 * index) / 44_100),
      64,
    );
    expect(error).toBeLessThan(1e-3);
  });

  it('upsamples accurately too', () => {
    const input = { sampleRate: 8000, channels: [sine(300, 8000, 0.25)] };
    const result = resample(input, 48_000);
    expect(result.channels[0]).toHaveLength(12_000);
    const error = compare(
      result.channels[0] as Float32Array,
      (index) => 0.5 * Math.sin((2 * Math.PI * 300 * index) / 48_000),
      400,
    );
    expect(error).toBeLessThan(2e-3);
  });

  it('removes what the lower rate cannot hold instead of aliasing it', () => {
    // 15 kHz cannot exist at 16 kHz; without filtering it would fold to 1 kHz at full level.
    const input = { sampleRate: 48_000, channels: [sine(15_000, 48_000, 0.2)] };
    const result = resample(input, 16_000);
    const middle = (result.channels[0] as Float32Array).subarray(200, -200);
    expect(rms({ sampleRate: 16_000, channels: [middle] })).toBeLessThan(0.01);
  });

  it('keeps a constant signal constant, edges included', () => {
    const result = resample(audio(8000, Array(100).fill(0.25)), 11_025);
    for (const value of result.channels[0] ?? []) expect(value).toBeCloseTo(0.25, 5);
  });

  it('copies when the rate is unchanged and refuses rates out of range', () => {
    const input = audio(8000, [1, 2]);
    expect(values(resample(input, 8000).channels[0])).toEqual([1, 2]);
    expect(() => resample(input, 1000)).toThrow('The sample rate must be between');
    expect(() => resample(input, Number.NaN)).toThrow('The sample rate must be between');
  });

  it('doubles the speed: half the length, twice the pitch', () => {
    const input = { sampleRate: 48_000, channels: [sine(440, 48_000, 1)] };
    const result = changeSpeed(input, 2);
    expect(result.sampleRate).toBe(48_000);
    expect(result.channels[0]).toHaveLength(24_000);
    const error = compare(
      result.channels[0] as Float32Array,
      (index) => 0.5 * Math.sin((2 * Math.PI * 880 * index) / 48_000),
      64,
    );
    expect(error).toBeLessThan(1e-3);
  });

  it('slows down to three quarters speed', () => {
    const input = { sampleRate: 8000, channels: [sine(200, 8000, 0.75)] };
    const result = changeSpeed(input, 0.75);
    expect(result.channels[0]).toHaveLength(8000);
    const error = compare(
      result.channels[0] as Float32Array,
      (index) => 0.5 * Math.sin((2 * Math.PI * 150 * index) / 8000),
      64,
    );
    expect(error).toBeLessThan(1e-3);
  });

  it('refuses speeds out of range and copies at 1×', () => {
    expect(values(changeSpeed(audio(8000, [1, 2]), 1).channels[0])).toEqual([1, 2]);
    expect(() => changeSpeed(audio(8000, [1]), 0.1)).toThrow(
      'The speed must be between 0.25× and 4×.',
    );
    expect(() => changeSpeed(audio(8000, [1]), 5)).toThrow(
      'The speed must be between 0.25× and 4×.',
    );
    expect(() => changeSpeed(audio(8000, [1]), Number.NaN)).toThrow('The speed must be');
  });
});

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

describe('encodeWav', () => {
  it('writes the exact 16-bit header and samples', () => {
    const wav = encodeWav([Float32Array.from([0, 1, -1, 0.5])], 8000, { bitDepth: '16' });
    expect(hex(wav.subarray(0, 44))).toBe(
      [
        '52494646', // RIFF
        '2c000000', // 36 + 8 bytes of data
        '57415645', // WAVE
        '666d7420', // fmt
        '10000000', // 16
        '0100', // PCM
        '0100', // one channel
        '401f0000', // 8000 Hz
        '803e0000', // 16000 bytes a second
        '0200', // block align
        '1000', // 16 bits
        '64617461', // data
        '08000000', // 8 bytes
      ].join(''),
    );
    // 0.5 × 32767 = 16383.5, which rounds to 0x4000.
    expect(hex(wav.subarray(44))).toBe('0000ff7f00800040');
  });

  it('writes 24-bit stereo, interleaved', () => {
    const wav = encodeWav([Float32Array.from([1]), Float32Array.from([-1])], 44_100, {
      bitDepth: '24',
    });
    expect(wav).toHaveLength(50);
    const view = new DataView(wav.buffer);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(28, true)).toBe(44_100 * 6);
    expect(view.getUint16(32, true)).toBe(6);
    expect(view.getUint16(34, true)).toBe(24);
    expect(hex(wav.subarray(44))).toBe('ffff7f000080');
  });

  it('writes 32-bit float with format 3 and keeps values beyond full scale', () => {
    const wav = encodeWav([Float32Array.from([1.5, -0.25])], 48_000, { bitDepth: '32f' });
    const view = new DataView(wav.buffer);
    expect(view.getUint16(20, true)).toBe(3);
    expect(view.getUint16(34, true)).toBe(32);
    expect(view.getFloat32(44, true)).toBe(1.5);
    expect(view.getFloat32(48, true)).toBe(-0.25);
  });

  it('clamps integer output and writes NaN as silence', () => {
    const wav = encodeWav([Float32Array.from([2, -3, Number.NaN])], 8000, { bitDepth: '16' });
    expect(hex(wav.subarray(44))).toBe('ff7f00800000');
  });

  it('writes a valid empty file', () => {
    const wav = encodeWav([new Float32Array(0)], 8000, { bitDepth: '16' });
    expect(wav).toHaveLength(44);
    expect(new DataView(wav.buffer).getUint32(40, true)).toBe(0);
  });
});

describe('decodeWav', () => {
  it('round-trips 16-bit samples exactly', () => {
    const samples = Float32Array.from([0, 0.5, -0.5, 1, -1, 1 / 32767]);
    const quantised = Float32Array.from(samples, (value) =>
      value < 0 ? Math.round(value * 32768) / 32768 : Math.round(value * 32767) / 32767,
    );
    const decoded = decodeWav(encodeWav([samples, samples], 22_050, { bitDepth: '16' }));
    expect(decoded?.sampleRate).toBe(22_050);
    expect(decoded?.channels.map(values)).toEqual([values(quantised), values(quantised)]);
  });

  it('round-trips 24-bit within one step and float exactly', () => {
    const input = sine(997, 44_100, 0.05, 0.9);
    const deep = decodeWav(encodeWav([input], 44_100, { bitDepth: '24' }));
    let worst = 0;
    deep?.channels[0]?.forEach((value, index) => {
      worst = Math.max(worst, Math.abs(value - (input[index] ?? 0)));
    });
    expect(worst).toBeLessThan(1 / 0x7f_ffff);
    const float = decodeWav(encodeWav([input], 44_100, { bitDepth: '32f' }));
    expect(values(float?.channels[0])).toEqual(values(input));
  });

  it('reads 8-bit unsigned and skips unknown chunks', () => {
    const wav = encodeWav([Float32Array.from([0])], 8000, { bitDepth: '16' });
    // The same header rewritten as 8-bit, then a LIST chunk of odd length
    // (padded to even) before three samples.
    const list = [0x4c, 0x49, 0x53, 0x54, 3, 0, 0, 0, 1, 2, 3, 0];
    const data = [0x64, 0x61, 0x74, 0x61, 3, 0, 0, 0, 0, 128, 255];
    const bytes = Uint8Array.from([...Array.from(wav.subarray(0, 36)), ...list, ...data]);
    bytes[34] = 8;
    const decoded = decodeWav(bytes);
    expect(values(decoded?.channels[0])).toEqual([-1, 0, 127 / 128]);
  });

  it('reads a file cut short as far as it goes', () => {
    const wav = encodeWav([Float32Array.from([0.5, 0.5, 0.5, 0.5])], 8000, { bitDepth: '16' });
    expect(decodeWav(wav.subarray(0, 49))?.channels[0]).toHaveLength(2);
  });

  it('reads WAVE_FORMAT_EXTENSIBLE', () => {
    const plain = encodeWav([Float32Array.from([0.25])], 48_000, { bitDepth: '32f' });
    const fmt = new Uint8Array(40);
    fmt.set(plain.subarray(20, 36));
    const view = new DataView(fmt.buffer);
    view.setUint16(0, 0xfffe, true);
    view.setUint16(16, 22, true);
    view.setUint16(24, 3, true);
    const bytes = Uint8Array.from([
      ...Array.from(plain.subarray(0, 12)),
      0x66,
      0x6d,
      0x74,
      0x20,
      40,
      0,
      0,
      0,
      ...Array.from(fmt),
      ...Array.from(plain.subarray(36)),
    ]);
    expect(values(decodeWav(bytes)?.channels[0])).toEqual([0.25]);
  });

  it('leaves what it cannot read to the browser', () => {
    expect(decodeWav(new Uint8Array(0))).toBeNull();
    expect(decodeWav(new TextEncoder().encode('ID3 not a wave file at all'))).toBeNull();
    const adpcm = encodeWav([Float32Array.from([0])], 8000, { bitDepth: '16' });
    adpcm[20] = 2;
    expect(decodeWav(adpcm)).toBeNull();
    const noFormat = Uint8Array.from([
      ...Array.from(new TextEncoder().encode('RIFF\0\0\0\0WAVEdata')),
      2,
      0,
      0,
      0,
      0,
      0,
    ]);
    expect(decodeWav(noFormat)).toBeNull();
  });

  it('survives a header that lies about chunk sizes and channel counts', () => {
    const wav = encodeWav([Float32Array.from([0.5])], 8000, { bitDepth: '16' });
    const huge = wav.slice();
    new DataView(huge.buffer).setUint32(16, 0xffff_fff0, true);
    expect(decodeWav(huge)).toBeNull();
    const crowded = wav.slice();
    new DataView(crowded.buffer).setUint16(22, 5000, true);
    expect(decodeWav(crowded)).toBeNull();
    const longData = wav.slice();
    new DataView(longData.buffer).setUint32(40, 0xffff_ffff, true);
    expect(values(decodeWav(longData)?.channels[0])).toEqual([expect.closeTo(0.5, 4)]);
  });

  it('refuses a WAV over the memory budget before allocating it', () => {
    const wav = encodeWav([Float32Array.from([0])], 8000, { bitDepth: '16' });
    // A claimed data chunk of 4 GB backed by a sparse view is still checked by its real size,
    // so check the budget directly with the sample count such a file would have.
    expect(() => checkBudget(200_000_000)).toThrow(
      `This audio is too long to process in the browser. This tool takes up to about ${BUDGET_MINUTES} minutes`,
    );
    expect(() => checkBudget(100_000_000)).not.toThrow();
    expect(decodeWav(wav)).not.toBeNull();
  });

  it('sanitizes NaN and ±Infinity float samples to silence in encodeWav and decodeWav', () => {
    const dirty = Float32Array.from([
      0.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -0.25,
    ]);
    const wav32 = encodeWav([dirty], 8000, { bitDepth: '32f' });
    const decoded32 = decodeWav(wav32);
    expect(values(decoded32?.channels[0])).toEqual([0.5, 0, 0, 0, -0.25]);

    const wav16 = encodeWav([dirty], 8000, { bitDepth: '16' });
    const decoded16 = decodeWav(wav16);
    expect(values(decoded16?.channels[0])).toEqual([
      expect.closeTo(0.5, 4),
      0,
      0,
      0,
      expect.closeTo(-0.25, 4),
    ]);

    // Raw float32 WAV containing literal NaN and ±Infinity bytes must also decode cleanly.
    const rawView = new DataView(wav32.buffer, wav32.byteOffset, wav32.byteLength);
    rawView.setFloat32(44 + 4, Number.NaN, true);
    rawView.setFloat32(44 + 8, Number.POSITIVE_INFINITY, true);
    rawView.setFloat32(44 + 12, Number.NEGATIVE_INFINITY, true);
    expect(values(decodeWav(wav32)?.channels[0])).toEqual([0.5, 0, 0, 0, -0.25]);
  });
});

describe('budget', () => {
  it('states the budget in minutes of 48 kHz stereo', () => {
    expect(BUDGET_MINUTES).toBe(23);
  });

  it('checks a known duration before decoding', () => {
    expect(() => checkDuration(60 * 60, 48_000)).toThrow('too long');
    expect(() => checkDuration(20 * 60, 48_000)).not.toThrow();
    expect(() => checkDuration(60 * 60, 8000, 1)).not.toThrow();
    expect(() => checkDuration(Number.NaN, 48_000)).not.toThrow();
  });
});

describe('sniffSampleRate', () => {
  it('reads MP3 frame headers after an ID3 tag', () => {
    const id3 = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 2, 0, 0];
    expect(sniffSampleRate(Uint8Array.from([...id3, 0xff, 0xfb, 0x90, 0x64]))).toBe(44_100);
    expect(sniffSampleRate(Uint8Array.from([0xff, 0xfb, 0x94, 0x64]))).toBe(48_000);
    expect(sniffSampleRate(Uint8Array.from([0xff, 0xf3, 0x88, 0x64]))).toBe(16_000);
    expect(sniffSampleRate(Uint8Array.from([0xff, 0xe3, 0x88, 0x64]))).toBe(8000);
  });

  it('reads ADTS AAC, but not rates that may be HE-AAC', () => {
    expect(sniffSampleRate(Uint8Array.from([0xff, 0xf1, 0x50, 0x80]))).toBe(44_100);
    expect(sniffSampleRate(Uint8Array.from([0xff, 0xf1, 0x58, 0x80]))).toBeNull();
  });

  it('reads FLAC STREAMINFO', () => {
    const flac = new Uint8Array(42);
    flac.set([0x66, 0x4c, 0x61, 0x43]);
    // 96000 = 0x17700, written as 20 bits from byte 18.
    flac.set([0x17, 0x70, 0x00], 18);
    expect(sniffSampleRate(flac)).toBe(96_000);
  });

  it('reads Ogg Vorbis and Opus headers', () => {
    const page = (packet: number[]) => {
      const bytes = new Uint8Array(28 + packet.length);
      bytes.set([0x4f, 0x67, 0x67, 0x53]);
      bytes[26] = 1;
      bytes.set(packet, 28);
      return bytes;
    };
    const vorbis = [1, ...Array.from(new TextEncoder().encode('vorbis')), 0, 0, 0, 0, 2];
    expect(sniffSampleRate(page([...vorbis, 0x22, 0x56, 0, 0]))).toBe(22_050);
    expect(sniffSampleRate(page(Array.from(new TextEncoder().encode('OpusHead'))))).toBe(48_000);
    expect(sniffSampleRate(page([9, 9, 9]))).toBeNull();
  });

  it('reads the MP4 audio sample entry', () => {
    const bytes = new Uint8Array(80);
    bytes.set(new TextEncoder().encode('ftyp'), 4);
    bytes.set(new TextEncoder().encode('mp4a'), 40);
    bytes.set([0xac, 0x44], 40 + 4 + 24);
    expect(sniffSampleRate(bytes)).toBe(44_100);
    bytes.set([0x5d, 0xc0], 40 + 4 + 24);
    expect(sniffSampleRate(bytes)).toBeNull();
  });

  it('gives up on what it does not know', () => {
    expect(sniffSampleRate(new Uint8Array(0))).toBeNull();
    expect(sniffSampleRate(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0]))).toBeNull();
    expect(sniffSampleRate(new TextEncoder().encode('just some text, not audio'))).toBeNull();
  });

  it('does not mistake sample data in another format for an MP3 frame', () => {
    // An AIFF whose PCM happens to contain bytes that look like an 8 kHz MPEG header.
    const aiff = new Uint8Array(200);
    aiff.set(new TextEncoder().encode('FORM'), 0);
    aiff.set(new TextEncoder().encode('AIFFCOMM'), 8);
    aiff.set(new TextEncoder().encode('SSND'), 46);
    aiff.set([0x12, 0x34, 0xff, 0xe3, 0x88, 0x64], 120);
    expect(sniffSampleRate(aiff)).toBeNull();
    // Zero padding before the first frame is still allowed.
    expect(sniffSampleRate(Uint8Array.from([0, 0, 0, 0xff, 0xfb, 0x90, 0x64]))).toBe(44_100);
  });
});

describe('pipeline', () => {
  it('applies steps in order and reports the normalize gain', () => {
    const { audio: result, normalizeGainDb } = applyOps(audio(8000, [0.1, 0.2, 0.4]), [
      { op: 'reverse' },
      { op: 'normalize', peakDb: 0 },
      { op: 'gain', db: -6.0206 },
    ]);
    expect(values(result.channels[0])).toEqual([
      expect.closeTo(0.5, 4),
      expect.closeTo(0.25, 4),
      expect.closeTo(0.125, 4),
    ]);
    expect(normalizeGainDb).toBeCloseTo(gainToDb(2.5), 6);
  });

  it('runs every kind of step', () => {
    const input = { sampleRate: 8000, channels: [sine(100, 8000, 1), sine(200, 8000, 1)] };
    const { audio: result } = applyOps(input, [
      { op: 'trim', start: 0.25, end: 0.75 },
      { op: 'fade', fadeIn: 0.1, fadeOut: 0.1, curve: 'linear' },
      { op: 'channels', mode: 'mono' },
      { op: 'speed', factor: 2 },
    ]);
    expect(result.channels).toHaveLength(1);
    expect(result.channels[0]).toHaveLength(2000);
    expect(result.channels[0]?.[0]).toBeCloseTo(0, 6);
  });

  it('renders a WAV and reports on it, counting clipping', () => {
    const { wav, report } = render(audio(8000, [0.5, -0.5, 0.25, 0]), [{ op: 'gain', db: 12 }], {
      bitDepth: '16',
    });
    expect(report).toMatchObject({
      sampleRate: 8000,
      channels: 1,
      seconds: 4 / 8000,
      inputPeak: 0.5,
      clippedSamples: 2,
    });
    expect(report.outputPeak).toBeCloseTo(0.5 * dbToGain(12), 5);
    expect(hex(wav.subarray(44, 48))).toBe('ff7f0080');
    expect(new DataView(wav.buffer).getInt16(48, true)).toBe(
      Math.round(0.25 * dbToGain(12) * 32767),
    );
  });

  it('resamples at the end when a rate is asked for', () => {
    const { wav, report } = render({ sampleRate: 8000, channels: [sine(100, 8000, 1)] }, [], {
      bitDepth: '24',
      sampleRate: 16_000,
    });
    expect(report.sampleRate).toBe(16_000);
    expect(report.seconds).toBe(1);
    expect(wav).toHaveLength(44 + 16_000 * 3);
  });

  it('handles a large file in reasonable time', () => {
    const big = { sampleRate: 48_000, channels: [sine(440, 48_000, 60), sine(660, 48_000, 60)] };
    const started = performance.now();
    const { wav } = render(big, [{ op: 'normalize', peakDb: -1 }, { op: 'reverse' }], {
      bitDepth: '16',
    });
    expect(wav).toHaveLength(44 + 48_000 * 60 * 4);
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('decodeAudio', () => {
  it('reads a WAV directly, at its own rate', async () => {
    const wav = encodeWav([Float32Array.from([0.25, -0.25])], 11_025, { bitDepth: '32f' });
    const decoded = await decodeAudio(new Blob([wav as BlobPart]));
    expect(decoded.sampleRate).toBe(11_025);
    expect(values(decoded.channels[0])).toEqual([0.25, -0.25]);
  });

  it('says when a WAV holds no audio', async () => {
    const wav = encodeWav([new Float32Array(0)], 8000, { bitDepth: '16' });
    await expect(decodeAudio(new Blob([wav as BlobPart]))).rejects.toThrow(
      'There is no audio in this file.',
    );
  });

  it('says plainly when the browser has no audio decoder', async () => {
    await expect(
      decodeAudio(new Blob([Uint8Array.from([0xff, 0xfb, 0x90, 0x64])])),
    ).rejects.toThrow('This browser cannot decode audio.');
  });
});

describe('decodeAudio length check', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('does not refuse a long mono file by assuming it is stereo', async () => {
    class FakeContext {
      decodeAudioData() {
        return Promise.resolve({
          length: 4,
          numberOfChannels: 1,
          sampleRate: 48_000,
          getChannelData: () => new Float32Array(4),
        });
      }
    }
    vi.stubGlobal('OfflineAudioContext', FakeContext);
    // Mono at 48 kHz for 1.5 times the stereo budget still fits in memory.
    const seconds = BUDGET_MINUTES * 60 * 1.5;
    const decoded = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
      sampleRate: 48_000,
      expectedSeconds: seconds,
    });
    expect(decoded.channels).toHaveLength(1);
    // Far beyond even mono is still refused before decoding.
    await expect(
      decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
        sampleRate: 48_000,
        expectedSeconds: seconds * 4,
      }),
    ).rejects.toThrow('too long');
  });

  it('preserves AbortError when cancelled while decodeAudioData fails', async () => {
    const controller = new AbortController();
    class FailingContext {
      decodeAudioData() {
        controller.abort();
        return Promise.reject(new Error('decode failed'));
      }
    }
    vi.stubGlobal('OfflineAudioContext', FailingContext);
    await expect(
      decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
        sampleRate: 48_000,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('reuses cached OfflineAudioContext instances per sample rate across decode calls', async () => {
    const created: Array<[number, number, number]> = [];
    let decodeCalls = 0;
    class SharedContext {
      state = 'suspended';
      constructor(
        channels: number,
        length: number,
        readonly sampleRate: number,
      ) {
        created.push([channels, length, sampleRate]);
      }
      decodeAudioData() {
        decodeCalls += 1;
        return Promise.resolve({
          length: 2,
          numberOfChannels: 1,
          sampleRate: this.sampleRate,
          getChannelData: () => Float32Array.from([0.25, -0.25]),
        });
      }
    }
    vi.stubGlobal('OfflineAudioContext', SharedContext);
    for (let i = 0; i < 5; i += 1) {
      const decoded = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, i])]));
      expect(decoded.sampleRate).toBe(48_000);
      expect(decoded.channels[0]?.length).toBe(2);
    }
    expect(decodeCalls).toBe(5);
    expect(created).toEqual([[1, 1, 48_000]]);
  });

  it('honors options.sampleRate and sniffSampleRate with distinct cached contexts per rate', async () => {
    const created: Array<[number, number, number]> = [];
    class RateContext {
      state = 'suspended';
      constructor(
        channels: number,
        length: number,
        readonly sampleRate: number,
      ) {
        created.push([channels, length, sampleRate]);
      }
      decodeAudioData() {
        return Promise.resolve({
          length: 2,
          numberOfChannels: 1,
          sampleRate: this.sampleRate,
          getChannelData: () => Float32Array.from([0.25, -0.25]),
        });
      }
    }
    vi.stubGlobal('OfflineAudioContext', RateContext);

    // Explicit options.sampleRate values create distinct cached contexts and reuse them.
    const r48 = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
      sampleRate: 48_000,
    });
    const r22 = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
      sampleRate: 22_050,
    });
    const r22Again = await decodeAudio(new Blob([Uint8Array.from([5, 6, 7, 8])]), {
      sampleRate: 22_050,
    });
    expect(r48.sampleRate).toBe(48_000);
    expect(r22.sampleRate).toBe(22_050);
    expect(r22Again.sampleRate).toBe(22_050);

    // Sniffed MP3 header (44.1 kHz) and sniffed 16 kHz MP3 header each use their sniffed rate.
    const mp3_441 = Uint8Array.from([0xff, 0xfb, 0x90, 0x64]);
    const mp3_16 = Uint8Array.from([0xff, 0xf3, 0x88, 0x64]);
    const sniffed441 = await decodeAudio(new Blob([mp3_441]));
    const sniffed441Again = await decodeAudio(new Blob([mp3_441]));
    const sniffed16 = await decodeAudio(new Blob([mp3_16]));
    expect(sniffed441.sampleRate).toBe(44_100);
    expect(sniffed441Again.sampleRate).toBe(44_100);
    expect(sniffed16.sampleRate).toBe(16_000);

    expect(created).toEqual([
      [1, 1, 48_000],
      [1, 1, 22_050],
      [1, 1, 44_100],
      [1, 1, 16_000],
    ]);

    // A 5th distinct rate evicts the oldest cached entry (48_000).
    const r32 = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
      sampleRate: 32_000,
    });
    expect(r32.sampleRate).toBe(32_000);
    await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), { sampleRate: 48_000 });
    expect(created).toEqual([
      [1, 1, 48_000],
      [1, 1, 22_050],
      [1, 1, 44_100],
      [1, 1, 16_000],
      [1, 1, 32_000],
      [1, 1, 48_000],
    ]);
  });

  it('falls back to 44100 Hz when OfflineAudioContext rejects an unsupported sample rate', async () => {
    const attempted: number[] = [];
    const created: number[] = [];
    class PickyContext {
      state = 'suspended';
      constructor(
        _channels: number,
        _length: number,
        readonly sampleRate: number,
      ) {
        attempted.push(sampleRate);
        if (sampleRate === 96_000) {
          throw new DOMException('sampleRate not supported', 'NotSupportedError');
        }
        created.push(sampleRate);
      }
      decodeAudioData() {
        return Promise.resolve({
          length: 2,
          numberOfChannels: 1,
          sampleRate: this.sampleRate,
          getChannelData: () => Float32Array.from([0.1, -0.1]),
        });
      }
    }
    vi.stubGlobal('OfflineAudioContext', PickyContext);

    const first = await decodeAudio(new Blob([Uint8Array.from([1, 2, 3, 4])]), {
      sampleRate: 96_000,
    });
    const second = await decodeAudio(new Blob([Uint8Array.from([5, 6, 7, 8])]), {
      sampleRate: 96_000,
    });
    expect(first.sampleRate).toBe(44_100);
    expect(second.sampleRate).toBe(44_100);
    // Second fallback reuses the cached 44_100 context without constructing a second one.
    expect(attempted).toEqual([96_000, 44_100, 96_000]);
    expect(created).toEqual([44_100]);
  });

  it('recreates the cached OfflineAudioContext for that rate and retries once on InvalidStateError only', async () => {
    let instances = 0;
    let mode: 'invalid-once' | 'encoding-error' = 'invalid-once';
    const seenBuffers: ArrayBuffer[] = [];
    class RecoveringContext {
      readonly id: number;
      state = 'suspended';
      constructor(
        _channels: number,
        _length: number,
        readonly sampleRate: number,
      ) {
        instances += 1;
        this.id = instances;
      }
      decodeAudioData(buffer: ArrayBuffer) {
        seenBuffers.push(buffer);
        if (mode === 'invalid-once' && this.id === 1) {
          return Promise.reject(new DOMException('context invalid', 'InvalidStateError'));
        }
        if (mode === 'encoding-error') {
          return Promise.reject(new DOMException('corrupt audio', 'EncodingError'));
        }
        return Promise.resolve({
          length: 2,
          numberOfChannels: 1,
          sampleRate: this.sampleRate,
          getChannelData: () => Float32Array.from([0.5, -0.5]),
        });
      }
    }
    vi.stubGlobal('OfflineAudioContext', RecoveringContext);

    const decoded = await decodeAudio(new Blob([Uint8Array.from([9, 8, 7, 6])]));
    expect(instances).toBe(2);
    expect(seenBuffers).toHaveLength(2);
    // Retry reads a fresh ArrayBuffer so a detached first buffer cannot break recovery.
    expect(seenBuffers[1]).not.toBe(seenBuffers[0]);
    expect(values(decoded.channels[0])).toEqual([0.5, -0.5]);

    // Ordinary EncodingError does NOT recreate the cached context.
    mode = 'encoding-error';
    await expect(decodeAudio(new Blob([Uint8Array.from([9, 8, 7, 6])]))).rejects.toThrow();
    expect(instances).toBe(2);
  });
});

describe('probeDuration', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up when the browser never reports the metadata', async () => {
    vi.useFakeTimers();
    const media = { removeAttribute: vi.fn() } as Record<string, unknown>;
    vi.stubGlobal('document', { createElement: () => media });
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:x', revokeObjectURL: revoke });
    let result: number | undefined | 'pending' = 'pending';
    void probeDuration(new File([], 'a.mp3', { type: 'audio/mpeg' })).then((value) => {
      result = value;
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(result).toBeUndefined();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('revokes the object URL once and detaches handlers even if error fires after metadata', async () => {
    const media: {
      removeAttribute: ReturnType<typeof vi.fn>;
      onloadedmetadata?: (() => void) | null;
      onerror?: (() => void) | null;
      duration?: number;
      src?: string;
    } = { removeAttribute: vi.fn(), duration: 12.5 };
    vi.stubGlobal('document', { createElement: () => media });
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:once', revokeObjectURL: revoke });
    const pending = probeDuration(new File([], 'a.mp3', { type: 'audio/mpeg' }));
    const onLoaded = media.onloadedmetadata;
    const onError = media.onerror;
    onLoaded?.();
    onError?.();
    await expect(pending).resolves.toBe(12.5);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(media.onloadedmetadata).toBeNull();
    expect(media.onerror).toBeNull();
  });

  it('calls media.load() on cleanup and resolves undefined immediately when aborted', async () => {
    const controller = new AbortController();
    const media: {
      removeAttribute: ReturnType<typeof vi.fn>;
      load: ReturnType<typeof vi.fn>;
      onloadedmetadata?: (() => void) | null;
      onerror?: (() => void) | null;
      src?: string;
    } = { removeAttribute: vi.fn(), load: vi.fn() };
    vi.stubGlobal('document', { createElement: () => media });
    const createUrl = vi.fn(() => 'blob:abort');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: createUrl, revokeObjectURL: revoke });

    const pending = probeDuration(new File([], 'a.mp3', { type: 'audio/mpeg' }), controller.signal);
    controller.abort();
    await expect(pending).resolves.toBeUndefined();
    expect(media.removeAttribute).toHaveBeenCalledWith('src');
    expect(media.load).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith('blob:abort');

    // Already-aborted signal skips allocating an object URL or media element.
    await expect(
      probeDuration(new File([], 'b.mp3', { type: 'audio/mpeg' }), controller.signal),
    ).resolves.toBeUndefined();
    expect(createUrl).toHaveBeenCalledTimes(1);
  });
});
