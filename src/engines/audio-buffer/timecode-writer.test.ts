import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { createWavWriter, decodeWav, encodeWav, formatTimecode, parseTimecode } from './index';

describe('parseTimecode', () => {
  it('reads seconds, minutes and hours', () => {
    expect(parseTimecode('90')).toBe(90);
    expect(parseTimecode('12.5')).toBe(12.5);
    expect(parseTimecode('1:30')).toBe(90);
    expect(parseTimecode('01:02:03')).toBe(3723);
    expect(parseTimecode('1:02:03.25')).toBe(3723.25);
    expect(parseTimecode('0:00')).toBe(0);
    expect(parseTimecode('90:00')).toBe(5400);
  });

  it('accepts a decimal comma and spaces, and reads blank as null', () => {
    expect(parseTimecode(' 1:05,5 ')).toBe(65.5);
    expect(parseTimecode('')).toBeNull();
    expect(parseTimecode('  ')).toBeNull();
  });

  it('refuses what is not a time, saying what it read', () => {
    for (const bad of ['abc', '1:2:3:4', '-5', '1::2', ':30', '1.5.2', '٣٠', '1e3']) {
      expect(() => parseTimecode(bad), bad).toThrow(ToolError);
    }
    expect(() => parseTimecode('abc')).toThrow('“abc” is not a time.');
    expect(() => parseTimecode('1:60')).toThrow('“1:60” is not a time.');
    try {
      parseTimecode('1:75');
    } catch (error) {
      expect((error as ToolError).detail).toBe(
        'Minutes and seconds after a colon must be under 60.',
      );
    }
  });
});

describe('formatTimecode', () => {
  it('writes minutes and seconds, adding hours when needed', () => {
    expect(formatTimecode(0)).toBe('0:00');
    expect(formatTimecode(83.5)).toBe('1:23.5');
    expect(formatTimecode(3723)).toBe('1:02:03');
    expect(formatTimecode(59.9996)).toBe('1:00');
    expect(formatTimecode(-4)).toBe('0:00');
  });

  it('round-trips through parseTimecode', () => {
    for (const seconds of [0, 1.5, 59, 61.25, 3599.999, 7322.5]) {
      expect(parseTimecode(formatTimecode(seconds))).toBeCloseTo(seconds, 3);
    }
  });
});

describe('createWavWriter', () => {
  const ramp = (length: number, scale: number) =>
    Float32Array.from({ length }, (_, index) => ((index % 7) - 3) * scale);

  it('writes the same bytes in chunks as encodeWav does at once', () => {
    for (const bitDepth of ['16', '24', '32f'] as const) {
      const left = ramp(1001, 0.3);
      const right = ramp(1001, -0.2);
      const whole = encodeWav([left, right], 44_100, { bitDepth });
      const writer = createWavWriter(2, 1001, 44_100, { bitDepth });
      for (let start = 0; start < 1001; start += 100) {
        writer.write([left.subarray(start, start + 100), right.subarray(start, start + 100)]);
      }
      expect(writer.written).toBe(1001);
      expect(writer.bytes).toEqual(whole);
    }
  });

  it('leaves frames not yet written as silence, and refuses to overrun', () => {
    const writer = createWavWriter(1, 10, 8000, { bitDepth: '16' });
    writer.write([new Float32Array([1, -1])]);
    const decoded = decodeWav(writer.bytes);
    expect(decoded?.channels[0]?.length).toBe(10);
    expect(decoded?.channels[0]?.[0]).toBeCloseTo(1, 4);
    expect(decoded?.channels[0]?.[1]).toBe(-1);
    expect(decoded?.channels[0]?.[5]).toBe(0);
    expect(() => writer.write([new Float32Array(9)])).toThrow(RangeError);
  });

  it('refuses a WAV over 4 GB before allocating it', () => {
    expect(() => createWavWriter(2, 2 ** 30, 48_000, { bitDepth: '16' })).toThrow(
      'The result would be larger than 4 GB, the most a WAV file can hold.',
    );
  });
});
