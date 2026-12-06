import { code } from '@/lib/strings';

/*
 * Just enough of MPEG audio to tell an MP3 from everything else, and to make
 * silent MP3 frames for the sample and the tests. Bit layouts follow ISO/IEC
 * 11172-3 and 13818-3.
 */

export type MpegVersion = '1' | '2' | '2.5';
export type ChannelMode = 'stereo' | 'joint' | 'dual' | 'mono';

export type MpegFrame = {
  version: MpegVersion;
  /** 1, 2 or 3. */
  layer: number;
  bitrate: number;
  sampleRate: number;
  channelMode: ChannelMode;
  /** Bytes, header included. */
  length: number;
};

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const BITRATES_V1_L1 = [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448];
const BITRATES_V1_L2 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384];
const BITRATES_V2_L1 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256];
const SAMPLE_RATES: Record<MpegVersion, number[]> = {
  '1': [44_100, 48_000, 32_000],
  '2': [22_050, 24_000, 16_000],
  '2.5': [11_025, 12_000, 8_000],
};
const MODES: ChannelMode[] = ['stereo', 'joint', 'dual', 'mono'];

/** Reads an MPEG audio frame header at `at`, or null if there is none there. */
export function readFrameHeader(bytes: Uint8Array, at: number): MpegFrame | null {
  if (at + 4 > bytes.length) return null;
  const b1 = bytes[at] ?? 0;
  const b2 = bytes[at + 1] ?? 0;
  const b3 = bytes[at + 2] ?? 0;
  const b4 = bytes[at + 3] ?? 0;
  if (b1 !== 0xff || (b2 & 0xe0) !== 0xe0) return null;
  const versionBits = (b2 >> 3) & 3;
  const layerBits = (b2 >> 1) & 3;
  if (versionBits === 1 || layerBits === 0) return null;
  const version: MpegVersion = versionBits === 3 ? '1' : versionBits === 2 ? '2' : '2.5';
  const layer = 4 - layerBits;
  const bitrateIndex = b3 >> 4;
  const rateIndex = (b3 >> 2) & 3;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;
  const table =
    layer === 3
      ? version === '1'
        ? BITRATES_V1_L3
        : BITRATES_V2_L3
      : layer === 2
        ? version === '1'
          ? BITRATES_V1_L2
          : BITRATES_V2_L3
        : version === '1'
          ? BITRATES_V1_L1
          : BITRATES_V2_L1;
  const bitrate = table[bitrateIndex] ?? 0;
  const sampleRate = SAMPLE_RATES[version][rateIndex] ?? 0;
  const padding = (b3 >> 1) & 1;
  const channelMode = MODES[b4 >> 6] ?? 'stereo';
  let length: number;
  if (layer === 1) length = (Math.floor((12 * bitrate * 1000) / sampleRate) + padding) * 4;
  else if (layer === 3 && version !== '1')
    length = Math.floor((72 * bitrate * 1000) / sampleRate) + padding;
  else length = Math.floor((144 * bitrate * 1000) / sampleRate) + padding;
  return { version, layer, bitrate, sampleRate, channelMode, length };
}

/**
 * Finds the first MPEG audio frame that is followed by another of the same kind
 * (or by the end of the data), skipping stray bytes before it. Two frames in a
 * row is what tells real audio from a chance 0xFF byte.
 */
export function findFirstFrame(
  bytes: Uint8Array,
  dataEndsHere: boolean,
): { offset: number; frame: MpegFrame } | null {
  for (let at = 0; at + 4 <= bytes.length; at++) {
    if (bytes[at] !== 0xff) continue;
    const frame = readFrameHeader(bytes, at);
    if (!frame) continue;
    const next = at + frame.length;
    if (next === bytes.length && dataEndsHere) return { offset: at, frame };
    const following = readFrameHeader(bytes, next);
    if (
      following &&
      following.version === frame.version &&
      following.layer === frame.layer &&
      following.sampleRate === frame.sampleRate
    ) {
      return { offset: at, frame };
    }
  }
  return null;
}

/**
 * True when the frame at `at` is a Xing or VBRI header frame of a variable bit
 * rate stream, whose own bit rate says nothing about the rest. The Xing header
 * follows the side information; "Info" is the same header for a constant rate.
 */
export function isVbrHeader(bytes: Uint8Array, at: number, frame: MpegFrame): boolean {
  const mono = frame.channelMode === 'mono';
  const side = frame.version === '1' ? (mono ? 17 : 32) : mono ? 9 : 17;
  return ascii(bytes, at + 4 + side, code`Xing`) || ascii(bytes, at + 36, code`VBRI`);
}

export type OtherFormat =
  'flac' | 'wav' | 'ogg' | 'mp4' | 'aiff' | 'matroska' | 'wma' | 'aac' | 'midi' | 'amr';

function ascii(bytes: Uint8Array, at: number, text: string): boolean {
  for (let i = 0; i < text.length; i++) if (bytes[at + i] !== text.charCodeAt(i)) return false;
  return true;
}

/** Names a common audio container from its first bytes, so the refusal can say what it is. */
export function sniffOtherFormat(bytes: Uint8Array): OtherFormat | null {
  if (ascii(bytes, 0, 'fLaC')) return 'flac';
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WAVE')) return 'wav';
  if (ascii(bytes, 0, 'RF64') && ascii(bytes, 8, 'WAVE')) return 'wav';
  if (ascii(bytes, 0, code`OggS`)) return 'ogg';
  if (ascii(bytes, 4, 'ftyp')) return 'mp4';
  if (ascii(bytes, 0, 'FORM') && (ascii(bytes, 8, 'AIFF') || ascii(bytes, 8, 'AIFC')))
    return 'aiff';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return 'matroska';
  if (bytes[0] === 0x30 && bytes[1] === 0x26 && bytes[2] === 0xb2 && bytes[3] === 0x75)
    return 'wma';
  if (ascii(bytes, 0, code`MThd`)) return 'midi';
  if (ascii(bytes, 0, '#!AMR')) return 'amr';
  // ADTS: the MPEG sync word with the layer bits at zero.
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xf6) === 0xf0) return 'aac';
  return null;
}

/**
 * Silent MPEG-1 Layer III frames: 128 kbps, 44.1 kHz, mono. An all-zero side
 * information block means no coded audio, which every decoder plays as silence.
 * Each frame is 1152 samples, so 39 frames are about a second.
 */
export function silentMp3(frames: number): Uint8Array<ArrayBuffer> {
  const length = 417;
  const out = new Uint8Array(length * frames);
  for (let i = 0; i < frames; i++) out.set([0xff, 0xfb, 0x90, 0xc4], i * length);
  return out;
}
