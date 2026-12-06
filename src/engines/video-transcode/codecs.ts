/** Codec strings and figures for asking the browser what it can encode. Pure. */
import type { AudioFamily, VideoFamily } from './types';

export function videoFamily(codec: string): VideoFamily {
  const id = codec.toLowerCase();
  if (id.startsWith('avc1') || id.startsWith('avc3')) return 'avc';
  if (id.startsWith('hvc1') || id.startsWith('hev1')) return 'hevc';
  if (id.startsWith('av01')) return 'av1';
  if (id.startsWith('vp09')) return 'vp9';
  if (id.startsWith('vp08') || id === 'vp8') return 'vp8';
  return 'other';
}

export function audioFamily(codec: string): AudioFamily {
  const id = codec.toLowerCase();
  if (id.startsWith('mp4a.40')) return 'aac';
  if (id === 'opus') return 'opus';
  if (id === 'mp4a.6b' || id === 'mp4a.69' || id === 'mp3') return 'mp3';
  return 'other';
}

/** H.264 levels: id ×10, largest frame, macroblock rate and max bit rate (Rec. ITU-T H.264, table A-1). */
const AVC_LEVELS: [level: number, maxFrame: number, maxRate: number, maxBitrate: number][] = [
  [10, 99, 1485, 64_000],
  [11, 396, 3000, 192_000],
  [12, 396, 6000, 384_000],
  [13, 396, 11880, 768_000],
  [20, 396, 11880, 2_000_000],
  [21, 792, 19800, 4_000_000],
  [22, 1620, 20250, 4_000_000],
  [30, 1620, 40500, 10_000_000],
  [31, 3600, 108000, 14_000_000],
  [32, 5120, 216000, 20_000_000],
  [40, 8192, 245760, 20_000_000],
  [42, 8704, 522240, 50_000_000],
  [50, 22080, 589824, 135_000_000],
  [51, 36864, 983040, 240_000_000],
  [52, 36864, 2073600, 240_000_000],
  [60, 139264, 4177920, 240_000_000],
  [61, 139264, 8355840, 480_000_000],
  [62, 139264, 16711680, 800_000_000],
];

/** The lowest H.264 level that holds a picture of this size, rate and bit rate. */
export function avcLevel(width: number, height: number, frameRate: number, bitrate = 0): number {
  const across = Math.ceil(width / 16);
  const down = Math.ceil(height / 16);
  const frame = across * down;
  const rate = frame * Math.max(1, frameRate);
  for (const [level, maxFrame, maxRate, maxBitrate] of AVC_LEVELS) {
    const side = Math.sqrt(maxFrame * 8);
    if (
      frame <= maxFrame &&
      rate <= maxRate &&
      bitrate <= maxBitrate &&
      across <= side &&
      down <= side
    ) {
      return level;
    }
  }
  return 62;
}

/** H.264 profiles to ask for, best first: High, Main, Baseline. */
export const AVC_PROFILES = ['64', '4d', '42'] as const;

export function avcCodecString(
  profile: (typeof AVC_PROFILES)[number],
  width: number,
  height: number,
  frameRate: number,
  bitrate = 0,
): string {
  const level = avcLevel(width, height, frameRate, bitrate).toString(16).padStart(2, '0');
  return `avc1.${profile}00${level}`;
}

/** VP9 levels by picture size (luma samples) and max bit rate, from the VP9 level definitions. */
const VP9_LEVELS: [level: string, maxPicture: number, maxBitrate: number][] = [
  ['10', 36864, 200_000],
  ['11', 73728, 800_000],
  ['20', 122880, 1_800_000],
  ['21', 245760, 3_600_000],
  ['30', 552960, 7_200_000],
  ['31', 983040, 12_000_000],
  ['40', 2228224, 18_000_000],
  ['50', 8912896, 60_000_000],
  ['60', 35651584, 180_000_000],
];

export function vp9CodecString(width: number, height: number, bitrate = 0): string {
  const picture = width * height;
  const level =
    VP9_LEVELS.find(([, max, maxBitrate]) => picture <= max && bitrate <= maxBitrate)?.[0] ?? '62';
  return `vp09.00.${level}.08`;
}

export const AAC_CODEC = 'mp4a.40.2';
export const OPUS_CODEC = 'opus';

/** Video codecs whose samples mp4-muxer can write unchanged into an MP4. */
export function copyableVideo(family: VideoFamily): boolean {
  return family === 'avc' || family === 'hevc' || family === 'av1';
}

/**
 * The video bit rate for re-encoding: the source's, scaled to the new picture area and rate, kept
 * between a floor that stays watchable and a ceiling of 0.25 bits per pixel; or 0.1 bits per pixel
 * when the source's is unknown.
 */
export function chooseBitrate(input: {
  sourceBitRate: number | null;
  sourceWidth: number;
  sourceHeight: number;
  sourceRate: number | null;
  width: number;
  height: number;
  frameRate: number;
}): number {
  const pixelsPerSecond = input.width * input.height * Math.max(1, input.frameRate);
  const ceiling = Math.max(400_000, Math.round(pixelsPerSecond * 0.25));
  const floor = Math.min(ceiling, bitrateFloor(input.width, input.height, input.frameRate));
  if (!input.sourceBitRate || input.sourceBitRate <= 0) {
    return Math.min(ceiling, Math.max(floor, Math.round(pixelsPerSecond * 0.1)));
  }
  const area = (input.width * input.height) / Math.max(1, input.sourceWidth * input.sourceHeight);
  const rate = input.sourceRate ? input.frameRate / input.sourceRate : 1;
  const scaled = Math.round(input.sourceBitRate * area * Math.min(1, rate));
  return Math.min(ceiling, Math.max(floor, scaled));
}

/**
 * The lowest video bit rate that stays watchable for this size and rate: 0.02 bits per pixel,
 * and never under 200 kb/s. Below it, blocks and smearing show on anything that moves.
 */
export function bitrateFloor(width: number, height: number, frameRate: number): number {
  return Math.max(200_000, Math.round(width * height * Math.max(1, frameRate) * 0.02));
}

/** Audio bit rate for re-encoding: 64 kb/s a channel, at most 192 kb/s. */
export function audioBitrate(channels: number): number {
  return Math.min(192_000, 64_000 * Math.max(1, channels));
}
