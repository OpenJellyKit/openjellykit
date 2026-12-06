import { code } from '@/lib/strings';

/**
 * Finds the sample rate a compressed file was made at, from its headers, so
 * that the browser can decode it at that rate instead of resampling it to a
 * rate of its own choosing. Returns null when the format is not recognised or
 * the rate is not certain; the caller then picks a rate.
 */

const MPEG_RATES: Record<number, readonly number[]> = {
  3: [44_100, 48_000, 32_000],
  2: [22_050, 24_000, 16_000],
  0: [11_025, 12_000, 8000],
};

const AAC_RATES = [
  96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000,
  7350,
];

// HE-AAC stores half the rate it decodes to, and nothing in the headers read
// here says which kind a file is, so low AAC rates are left to the browser.
const MIN_CERTAIN_AAC_RATE = 32_000;

const tagAt = (bytes: Uint8Array, offset: number, tag: string): boolean => {
  for (let index = 0; index < tag.length; index += 1) {
    if (bytes[offset + index] !== tag.charCodeAt(index)) return false;
  }
  return true;
};

const u8 = (bytes: Uint8Array, offset: number): number => bytes[offset] ?? 0;

function mpegFrameRate(bytes: Uint8Array, offset: number): number | null {
  if (u8(bytes, offset) !== 0xff || (u8(bytes, offset + 1) & 0xe0) !== 0xe0) return null;
  const b1 = u8(bytes, offset + 1);
  const b2 = u8(bytes, offset + 2);
  const version = (b1 >> 3) & 3;
  const layer = (b1 >> 1) & 3;
  if (version === 1) return null;
  if (layer === 0) {
    // ADTS (AAC): version bits 0 or 2, layer 0.
    const index = (b2 >> 2) & 0xf;
    const rate = AAC_RATES[index];
    return rate !== undefined && rate >= MIN_CERTAIN_AAC_RATE ? rate : null;
  }
  const rateIndex = (b2 >> 2) & 3;
  if (rateIndex === 3 || b2 >> 4 === 15) return null;
  return MPEG_RATES[version]?.[rateIndex] ?? null;
}

function sniffMpeg(bytes: Uint8Array): number | null {
  let start = 0;
  if (tagAt(bytes, 0, 'ID3') && bytes.length >= 10) {
    const size =
      ((u8(bytes, 6) & 0x7f) << 21) |
      ((u8(bytes, 7) & 0x7f) << 14) |
      ((u8(bytes, 8) & 0x7f) << 7) |
      (u8(bytes, 9) & 0x7f);
    start = 10 + size + (u8(bytes, 5) & 0x10 ? 10 : 0);
  }
  // Frames should begin right after the tag; skip only zero padding before the
  // first. Searching further finds frame-like bytes inside the samples of
  // other formats (AIFF, CAF…) and would decode them at a wrong, low rate.
  const end = Math.min(bytes.length - 3, start + 4096);
  let offset = start;
  while (offset < end && bytes[offset] === 0) offset += 1;
  return offset < end ? mpegFrameRate(bytes, offset) : null;
}

function sniffFlac(bytes: Uint8Array): number | null {
  // "fLaC", then the STREAMINFO block: a 4-byte header and 10 bytes of block
  // and frame sizes before the 20-bit sample rate.
  const rate = (u8(bytes, 18) << 12) | (u8(bytes, 19) << 4) | (u8(bytes, 20) >> 4);
  return rate > 0 ? rate : null;
}

function sniffOgg(bytes: Uint8Array): number | null {
  const segments = u8(bytes, 26);
  const packet = 27 + segments;
  if (tagAt(bytes, packet, code`OpusHead`)) return 48_000;
  if (u8(bytes, packet) === 1 && tagAt(bytes, packet + 1, 'vorbis')) {
    const at = packet + 12;
    const rate =
      (u8(bytes, at) |
        (u8(bytes, at + 1) << 8) |
        (u8(bytes, at + 2) << 16) |
        (u8(bytes, at + 3) << 24)) >>>
      0;
    return rate > 0 ? rate : null;
  }
  return null;
}

function sniffMp4(bytes: Uint8Array): number | null {
  // The audio sample entry ('mp4a', 'alac' or code`Opus`) holds the rate as a
  // 16.16 fixed-point number 24 bytes after its type.
  for (let offset = 4; offset + 30 <= bytes.length; offset += 1) {
    if (u8(bytes, offset) !== 0x6d && u8(bytes, offset) !== 0x61 && u8(bytes, offset) !== 0x4f)
      continue;
    const opus = tagAt(bytes, offset, code`Opus`);
    const alac = tagAt(bytes, offset, 'alac');
    if (!opus && !alac && !tagAt(bytes, offset, 'mp4a')) continue;
    if (opus) return 48_000;
    const at = offset + 4 + 24;
    const rate = (u8(bytes, at) << 8) | u8(bytes, at + 1);
    if (rate === 0) continue;
    return alac || rate >= MIN_CERTAIN_AAC_RATE ? rate : null;
  }
  return null;
}

export function sniffSampleRate(bytes: Uint8Array): number | null {
  if (tagAt(bytes, 0, 'fLaC')) return sniffFlac(bytes);
  if (tagAt(bytes, 0, code`OggS`)) return sniffOgg(bytes);
  if (tagAt(bytes, 4, 'ftyp')) return sniffMp4(bytes);
  // WebM and Matroska: Opus is always decoded at 48 kHz; other codecs are rare.
  if (
    u8(bytes, 0) === 0x1a &&
    u8(bytes, 1) === 0x45 &&
    u8(bytes, 2) === 0xdf &&
    u8(bytes, 3) === 0xa3
  ) {
    return null;
  }
  return sniffMpeg(bytes);
}
