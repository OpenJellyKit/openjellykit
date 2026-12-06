/**
 * MPEG audio layer III, the parts the site writes and checks itself: which
 * sample rates and bitrates an MP3 can hold, reading frame headers, and the
 * header frame (Xing "Info" tag with a LAME extension) that tells players the
 * exact length of the stream and the samples to trim from each end.
 *
 * The encoder itself is LAME, served from /vendor/mp3/ (see mp3.ts). This file
 * is the site's own code and has no DOM or React in it, so it runs in the
 * worker, on the page and in Node.
 */

import { code } from '../strings';

/** The sample rates of MPEG-1, MPEG-2 and MPEG-2.5 layer III, highest first. */
export const MP3_SAMPLE_RATES = [48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];

const BITRATES_MPEG1 = [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_MPEG2 = [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** The layer III bitrates in kbps for a sample rate (MPEG-2.5 stops at 64). */
export function mp3Bitrates(sampleRate: number): number[] {
  if (sampleRate >= 32000) return BITRATES_MPEG1;
  if (sampleRate >= 16000) return BITRATES_MPEG2;
  return BITRATES_MPEG2.filter((kbps) => kbps <= 64);
}

/**
 * The sample rate an MP3 made from audio at `sampleRate` will have: the same
 * rate when MP3 has it, otherwise the nearest one it has (88.2 and 176.4 kHz
 * become 44.1 kHz, other rates above 48 kHz become 48 kHz). LAME resamples.
 */
export function mp3SampleRate(sampleRate: number): number {
  if (MP3_SAMPLE_RATES.includes(sampleRate)) return sampleRate;
  if (sampleRate > 48000) return sampleRate % 44100 === 0 ? 44100 : 48000;
  let best = MP3_SAMPLE_RATES[0]!;
  for (const rate of MP3_SAMPLE_RATES) {
    if (Math.abs(rate - sampleRate) < Math.abs(best - sampleRate)) best = rate;
  }
  return best;
}

/** The bitrate an MP3 at `sampleRate` can use that is nearest to `kbps` (the lower on a tie). */
export function mp3Bitrate(sampleRate: number, kbps: number): number {
  let best = 0;
  for (const rate of mp3Bitrates(sampleRate)) {
    if (best === 0 || Math.abs(rate - kbps) < Math.abs(best - kbps)) best = rate;
  }
  return best;
}

export type FrameHeader = {
  /** 1 for MPEG-1, 2 for MPEG-2, 2.5 for MPEG-2.5. */
  version: 1 | 2 | 2.5;
  bitrateKbps: number;
  sampleRate: number;
  channels: 1 | 2;
  /** Samples per channel in the frame. */
  samples: 1152 | 576;
  /** Bytes in the frame, header included. */
  size: number;
  /** Bytes of side information after the header (and after a CRC, if any). */
  sideInfo: number;
  protected: boolean;
  /** The header's fixed fields, for matching the frames of one stream. */
  fixed: number;
};

const SAMPLE_RATE_TABLE = [44100, 48000, 32000];

/** Four bytes as an unsigned big-endian number. */
function readWord(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! * 0x1000000 +
    (bytes[offset + 1]! << 16) +
    (bytes[offset + 2]! << 8) +
    bytes[offset + 3]!
  );
}

/** Reads the layer III frame header at `offset`, or null when there is none there. */
export function readFrameHeader(bytes: Uint8Array, offset: number): FrameHeader | null {
  if (offset + 4 > bytes.length) return null;
  const word = readWord(bytes, offset);
  if (word >>> 21 !== 0x7ff) return null;
  const versionBits = (word >>> 19) & 3;
  const layerBits = (word >>> 17) & 3;
  const bitrateIndex = (word >>> 12) & 15;
  const rateIndex = (word >>> 10) & 3;
  if (versionBits === 1 || layerBits !== 1 || bitrateIndex === 0 || bitrateIndex === 15) {
    return null;
  }
  if (rateIndex === 3) return null;
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;
  const divisor = version === 1 ? 1 : version === 2 ? 2 : 4;
  const sampleRate = SAMPLE_RATE_TABLE[rateIndex]! / divisor;
  const bitrateKbps = (version === 1 ? BITRATES_MPEG1 : BITRATES_MPEG2)[bitrateIndex - 1]!;
  const padding = (word >>> 9) & 1;
  const channels = ((word >>> 6) & 3) === 3 ? 1 : 2;
  const samples = version === 1 ? 1152 : 576;
  const size = Math.floor(((samples / 8) * bitrateKbps * 1000) / sampleRate) + padding;
  const sideInfo = version === 1 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;
  return {
    version,
    bitrateKbps,
    sampleRate,
    channels,
    samples,
    size,
    sideInfo,
    protected: ((word >>> 16) & 1) === 0,
    // Sync, version, layer and sample rate: the same in every frame of a stream.
    fixed: (word & 0xfffe0c00) >>> 0,
  };
}

export type FrameIndex = { offset: number; header: FrameHeader };

/**
 * Every frame of an MP3 stream that begins at `start`, in order. It stops at
 * the first byte that does not begin a frame of the same stream, which is the
 * end of the audio (or the start of a trailing tag).
 */
export function listFrames(bytes: Uint8Array, start = 0): FrameIndex[] {
  const frames: FrameIndex[] = [];
  let offset = start;
  let fixed: number | null = null;
  for (;;) {
    const header = readFrameHeader(bytes, offset);
    if (!header || (fixed !== null && header.fixed !== fixed)) break;
    if (offset + header.size > bytes.length) break;
    fixed = header.fixed;
    frames.push({ offset, header });
    offset += header.size;
  }
  return frames;
}

/** CRC-16 with the polynomial 0x8005, bits reflected, starting at 0: the one the LAME tag uses. */
export function crc16(bytes: Uint8Array, crc = 0): number {
  let value = crc;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xa001 : value >>> 1;
  }
  return value & 0xffff;
}

/** Samples LAME 3.100 puts before the first sample of the audio. */
export const LAME_ENCODER_DELAY = 576;
/** Samples a layer III decoder adds before the first sample (the LAME tag counts them apart). */
export const DECODER_DELAY = 529;

export type StreamTag = {
  /** Samples per channel of the audio, at the stream's sample rate. */
  samples: number;
  /** True for a variable bitrate stream: an "Xing" tag; false writes "Info". */
  vbr: boolean;
  /** The LAME VBR quality the stream was made with, or null for a constant bitrate. */
  quality: number | null;
};

const XING_FIELDS = 4 + 4 + 4 + 4 + 100 + 4;
const LAME_FIELDS = 36;
const ENCODER = 'LAME3.100';

/**
 * The tag frame for a stream LAME wrote without one: a silent frame of the
 * same kind as the stream's own whose side information is empty and whose
 * body holds the Xing or Info tag (frame count, byte count, seek table) and
 * the LAME extension (encoder delay and padding, music length and CRCs).
 * Players read the length from it, and gapless ones trim the padding.
 *
 * `audio` is the stream as LAME wrote it. Returns the frame to put in front.
 */
export function makeStreamTag(audio: Uint8Array, tag: StreamTag): Uint8Array {
  const frames = listFrames(audio);
  const first = frames[0];
  if (!first || frames.at(-1)!.offset + frames.at(-1)!.header.size !== audio.length) {
    throw new Error('The encoder output is not a whole MP3 stream.');
  }
  const { header } = first;
  const needed = 4 + header.sideInfo + XING_FIELDS + LAME_FIELDS;
  const bitrates = header.version === 1 ? BITRATES_MPEG1 : BITRATES_MPEG2;
  const sizeAt = (kbps: number) =>
    Math.floor(((header.samples / 8) * kbps * 1000) / header.sampleRate);
  // A constant bitrate stream keeps its bitrate in the tag frame too.
  const kbps =
    !tag.vbr && sizeAt(header.bitrateKbps) >= needed
      ? header.bitrateKbps
      : bitrates.find((rate) => sizeAt(rate) >= needed);
  if (kbps === undefined) throw new Error('No layer III frame is large enough for the tag.');
  const size = sizeAt(kbps);
  const frame = new Uint8Array(size);
  const view = new DataView(frame.buffer);

  // Header: the stream's own, unprotected, unpadded, with the chosen bitrate.
  const word = readWord(audio, first.offset);
  const bitrateIndex = bitrates.indexOf(kbps) + 1;
  view.setUint32(0, ((word & ~0x0001f200) | 0x00010000 | (bitrateIndex << 12)) >>> 0);

  const total = size + audio.length;
  let at = 4 + header.sideInfo;
  const ascii = (text: string) => {
    for (const char of text) frame[at++] = char.charCodeAt(0);
  };
  ascii(tag.vbr ? code`Xing` : code`Info`);
  view.setUint32(at, 0x0f); // frames, bytes, seek table and quality are present
  view.setUint32(at + 4, frames.length);
  view.setUint32(at + 8, total);
  at += 12;
  for (let percent = 0; percent < 100; percent += 1) {
    const frame_ = frames[Math.floor((percent * frames.length) / 100)]!;
    frame[at++] = Math.min(255, Math.floor(((size + frame_.offset) * 256) / total));
  }
  // LAME's own quality figure: 100 - 10 x VBR quality - algorithm quality (3).
  view.setUint32(at, Math.max(0, 100 - 10 * (tag.quality ?? 4) - 3));
  at += 4;

  ascii(ENCODER);
  frame[at++] = tag.vbr ? 4 : 1; // tag revision 0; VBR method: mtrh (LAME's default) or CBR
  frame[at++] = 0; // lowpass: not recorded
  at += 4 + 2 + 2; // peak amplitude, radio and audiophile gain: not recorded
  frame[at++] = 0; // encoding flags and ATH type: not recorded
  frame[at++] = tag.vbr ? 0 : Math.min(255, header.bitrateKbps);
  const padding = frames.length * header.samples - LAME_ENCODER_DELAY - tag.samples;
  if (padding < 0 || padding > 0xfff) {
    throw new Error(`The encoder output does not match ${tag.samples} samples.`);
  }
  frame[at++] = LAME_ENCODER_DELAY >> 4;
  frame[at++] = ((LAME_ENCODER_DELAY & 15) << 4) | (padding >> 8);
  frame[at++] = padding & 0xff;
  // Misc: the sample rate's class in the top two bits (32 kHz or less, 44.1, 48).
  frame[at++] = (header.sampleRate === 48000 ? 2 : header.sampleRate === 44100 ? 1 : 0) << 6;
  frame[at++] = 0; // MP3 gain
  at += 2; // surround and preset: not recorded
  view.setUint32(at, total);
  view.setUint16(at + 4, crc16(audio));
  at += 6;
  view.setUint16(at, crc16(frame.subarray(0, at)));
  return frame;
}

export type Mp3Stream = {
  sampleRate: number;
  channels: 1 | 2;
  /** Audio frames, the tag frame not counted. */
  frames: number;
  /** Samples per channel the frames hold, before any trimming. */
  frameSamples: number;
  bitrates: number[];
  /** What the tag frame says, when there is one. */
  tag: {
    kind: 'Xing' | 'Info';
    frames: number;
    bytes: number;
    encoderDelay: number;
    padding: number;
    /** Whether the CRC of the tag frame matches. */
    crcMatches: boolean;
    musicCrcMatches: boolean;
  } | null;
};

/**
 * Reads an MP3 stream the way a player does: the frames from the first one
 * on, and the tag frame in front of them if there is one. Returns null when
 * `bytes` does not start with an MP3 frame.
 */
export function readMp3Stream(bytes: Uint8Array): Mp3Stream | null {
  const frames = listFrames(bytes);
  const first = frames[0];
  if (!first) return null;
  const at = first.header.sideInfo + 4;
  const kind = String.fromCharCode(...bytes.subarray(at, at + 4));
  let tag: Mp3Stream['tag'] = null;
  let audio = frames;
  if (kind === 'Xing' || kind === 'Info') {
    audio = frames.slice(1);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const lame = at + XING_FIELDS;
    const delays = (bytes[lame + 21]! << 16) | (bytes[lame + 22]! << 8) | bytes[lame + 23]!;
    const audioStart = first.header.size;
    const audioEnd =
      audio.length > 0 ? audio.at(-1)!.offset + audio.at(-1)!.header.size : audioStart;
    tag = {
      kind,
      frames: view.getUint32(at + 8),
      bytes: view.getUint32(at + 12),
      encoderDelay: delays >> 12,
      padding: delays & 0xfff,
      crcMatches: view.getUint16(lame + 34) === crc16(bytes.subarray(0, lame + 34)),
      musicCrcMatches: view.getUint16(lame + 32) === crc16(bytes.subarray(audioStart, audioEnd)),
    };
  }
  return {
    sampleRate: first.header.sampleRate,
    channels: first.header.channels,
    frames: audio.length,
    frameSamples: audio.length * first.header.samples,
    bitrates: [...new Set(audio.map((frame) => frame.header.bitrateKbps))].sort((a, b) => a - b),
    tag,
  };
}
