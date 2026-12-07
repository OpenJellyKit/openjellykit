import { ToolError } from '@/lib/errors';
import { checkBudget } from './budget';
import type { AudioData } from './dsp';
import { s } from './strings';

/** 16 and 24 are signed integer PCM; '32f' is IEEE 32-bit float. */
export type WavBitDepth = '16' | '24' | '32f';

const MAX_RIFF_BYTES = 0xffff_ffff;

export type WavWriter = {
  /** The whole file: header first, then whatever has been written so far. */
  readonly bytes: Uint8Array;
  /** Frames written so far. */
  readonly written: number;
  /**
   * Appends frames. Every array is one channel and all have the same length;
   * writing past the frame count given up front throws.
   */
  write: (channels: readonly Float32Array[]) => void;
};

/**
 * Allocates a WAV of a known length and fills it chunk by chunk, so that a
 * long sound can be written without holding all of it as 32-bit samples
 * first. The header (format 1 for integer PCM, 3 for float) is complete from
 * the start. Integer samples are clamped to full scale and rounded, without
 * dither; float samples keep every finite value. Missing or non-finite samples
 * are silence.
 */
export function createWavWriter(
  channelCount: number,
  frames: number,
  sampleRate: number,
  { bitDepth }: { bitDepth: WavBitDepth },
): WavWriter {
  const count = channelCount;
  const bytesPerSample = bitDepth === '16' ? 2 : bitDepth === '24' ? 3 : 4;
  const blockAlign = count * bytesPerSample;
  const dataBytes = frames * blockAlign;
  if (44 + dataBytes > MAX_RIFF_BYTES) throw new ToolError(s.wavTooLarge);

  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index));
    }
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, bitDepth === '32f' ? 3 : 1, true);
  view.setUint16(22, count, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bytesPerSample * 8, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let written = 0;
  let offset = 44;
  return {
    bytes,
    get written() {
      return written;
    },
    write(channels) {
      const length = channels[0]?.length ?? 0;
      if (written + length > frames) throw new RangeError('More frames than the WAV holds');
      for (let frame = 0; frame < length; frame += 1) {
        for (let channel = 0; channel < count; channel += 1) {
          const raw = channels[channel]?.[frame] ?? 0;
          const value = Number.isFinite(raw) ? raw : 0;
          if (bitDepth === '32f') {
            view.setFloat32(offset, value, true);
          } else {
            const clamped = value > 1 ? 1 : value < -1 ? -1 : value;
            if (bitDepth === '16') {
              view.setInt16(
                offset,
                Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff),
                true,
              );
            } else {
              const int = Math.round(clamped < 0 ? clamped * 0x80_0000 : clamped * 0x7f_ffff);
              view.setUint8(offset, int & 0xff);
              view.setUint8(offset + 1, (int >> 8) & 0xff);
              view.setUint8(offset + 2, (int >> 16) & 0xff);
            }
          }
          offset += bytesPerSample;
        }
      }
      written += length;
    },
  };
}

/**
 * A WAV file: a 44-byte RIFF header (format 1 for integer PCM, 3 for float)
 * followed by interleaved little-endian samples. Integer output is clamped
 * to full scale and rounded, without dither; float output keeps every value.
 */
export function encodeWav(
  channels: readonly Float32Array[],
  sampleRate: number,
  { bitDepth }: { bitDepth: WavBitDepth },
): Uint8Array {
  const writer = createWavWriter(channels.length, channels[0]?.length ?? 0, sampleRate, {
    bitDepth,
  });
  writer.write(channels);
  return writer.bytes;
}

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;
const MAX_CHANNELS = 32;

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

/**
 * Reads an uncompressed WAV (integer PCM of 8 to 32 bits, or 32 or 64-bit
 * float, plain or WAVE_FORMAT_EXTENSIBLE) exactly, at its own sample rate.
 * Returns null for anything else, including compressed WAV, so that the
 * caller can hand the file to the browser's decoder instead. A data chunk cut
 * short is read as far as it goes.
 */
export function decodeWav(bytes: Uint8Array): AudioData | null {
  if (bytes.length < 12 || readTag(bytes, 0) !== 'RIFF' || readTag(bytes, 8) !== 'WAVE') {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: { tag: number; channels: number; sampleRate: number; bits: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = readTag(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ' && size >= 16 && body + 16 <= bytes.length) {
      let tag = view.getUint16(body, true);
      if (tag === EXTENSIBLE && size >= 40 && body + 26 <= bytes.length) {
        tag = view.getUint16(body + 24, true);
      }
      format = {
        tag,
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bits: view.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      if (!format) return null;
      return readSamples(view, body, Math.min(size, bytes.length - body), format);
    }
    // Chunks are padded to an even length.
    offset = body + size + (size % 2);
  }
  return null;
}

function readSamples(
  view: DataView,
  start: number,
  size: number,
  format: { tag: number; channels: number; sampleRate: number; bits: number },
): AudioData | null {
  const { tag, channels: count, sampleRate, bits } = format;
  const integer = tag === PCM && (bits === 8 || bits === 16 || bits === 24 || bits === 32);
  const float = tag === FLOAT && (bits === 32 || bits === 64);
  if (!integer && !float) return null;
  if (count < 1 || count > MAX_CHANNELS || sampleRate < 1) return null;

  const bytesPerSample = bits / 8;
  const frames = Math.floor(size / (count * bytesPerSample));
  checkBudget(frames * count);
  const channels = Array.from({ length: count }, () => new Float32Array(frames));
  let offset = start;
  for (let frame = 0; frame < frames; frame += 1) {
    for (let channel = 0; channel < count; channel += 1) {
      let value: number;
      if (float) {
        const sample = bits === 32 ? view.getFloat32(offset, true) : view.getFloat64(offset, true);
        value = Number.isFinite(sample) ? sample : 0;
      } else if (bits === 8) {
        value = (view.getUint8(offset) - 128) / 128;
      } else if (bits === 16) {
        const int = view.getInt16(offset, true);
        value = int < 0 ? int / 0x8000 : int / 0x7fff;
      } else if (bits === 24) {
        const unsigned =
          view.getUint8(offset) |
          (view.getUint8(offset + 1) << 8) |
          (view.getUint8(offset + 2) << 16);
        const int = unsigned & 0x80_0000 ? unsigned - 0x100_0000 : unsigned;
        value = int < 0 ? int / 0x80_0000 : int / 0x7f_ffff;
      } else {
        const int = view.getInt32(offset, true);
        value = int < 0 ? int / 0x8000_0000 : int / 0x7fff_ffff;
      }
      (channels[channel] as Float32Array)[frame] = value;
      offset += bytesPerSample;
    }
  }
  return { sampleRate, channels };
}
