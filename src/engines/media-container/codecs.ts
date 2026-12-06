/**
 * Codec configuration records (avcC, hvcC, av1C, vpcC, esds and the AAC AudioSpecificConfig) and
 * the codec strings they give. The same records appear in MP4 sample entries and in Matroska's
 * CodecPrivate, so both readers use these.
 */
import { hex, u8, u32 } from './bytes';
import type { CodecFamily } from './types';

export type CodecDetails = { string: string | null; profile: number | null; level: number | null };

const NONE: CodecDetails = { string: null, profile: null, level: null };

/** H.264 `AVCDecoderConfigurationRecord`: avc1.PPCCLL from profile, constraint flags and level. */
export function fromAvcC(fourcc: string, b: Uint8Array): CodecDetails {
  if (b.length < 4 || u8(b, 0) !== 1) return NONE;
  const profile = u8(b, 1);
  const level = u8(b, 3);
  return {
    string: `${fourcc}.${hex(profile, 2)}${hex(u8(b, 2), 2)}${hex(level, 2)}`,
    profile,
    level,
  };
}

/** HEVC `HEVCDecoderConfigurationRecord`, written out as ISO/IEC 14496-15 Annex E describes. */
export function fromHvcC(fourcc: string, b: Uint8Array): CodecDetails {
  if (b.length < 13) return NONE;
  const first = u8(b, 1);
  const space = first >> 6;
  const tier = (first >> 5) & 1;
  const profile = first & 0x1f;
  const compatibility = u32(b, 2);
  let reversed = 0;
  for (let i = 0; i < 32; i++) {
    if (compatibility & (2 ** i)) reversed += 2 ** (31 - i);
  }
  const level = u8(b, 12);
  const constraints: string[] = [];
  for (let i = 0; i < 6; i++) constraints.push(hex(u8(b, 6 + i), 2));
  while (constraints.length > 0 && constraints[constraints.length - 1] === '00') constraints.pop();
  const parts = [
    fourcc,
    `${['', 'A', 'B', 'C'][space] ?? ''}${profile}`,
    reversed.toString(16).toUpperCase(),
    `${tier ? 'H' : 'L'}${level}`,
    ...constraints,
  ];
  return { string: parts.join('.'), profile, level };
}

/** AV1 `AV1CodecConfigurationRecord`: av01.P.LLT.DD. */
export function fromAv1C(b: Uint8Array): CodecDetails {
  if (b.length < 4 || (u8(b, 0) & 0x80) === 0) return NONE;
  const profile = u8(b, 1) >> 5;
  const level = u8(b, 1) & 0x1f;
  const flags = u8(b, 2);
  const tier = flags >> 7;
  const highBitDepth = (flags >> 6) & 1;
  const twelveBit = (flags >> 5) & 1;
  const depth = highBitDepth ? (twelveBit ? 12 : 10) : 8;
  return {
    string: `av01.${profile}.${String(level).padStart(2, '0')}${tier ? 'H' : 'M'}.${String(depth).padStart(2, '0')}`,
    profile,
    level,
  };
}

/** VP9 `vpcC` (a full box, so the version and flags come first): vp09.PP.LL.DD. */
export function fromVpcC(b: Uint8Array): CodecDetails {
  if (b.length < 7) return NONE;
  const profile = u8(b, 4);
  const level = u8(b, 5);
  const depth = u8(b, 6) >> 4;
  return { string: vp9String(profile, level, depth), profile, level };
}

function vp9String(profile: number, level: number, depth: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `vp09.${two(profile)}.${two(level)}.${two(depth)}`;
}

/**
 * VP9 CodecPrivate in Matroska: id, length, value triples (1 profile, 2 level, 3 bit depth).
 * Without at least the profile and level there is no complete codec string.
 */
export function fromVp9Private(b: Uint8Array): CodecDetails {
  const found = new Map<number, number>();
  let at = 0;
  while (at + 2 <= b.length && found.size < 8) {
    const id = u8(b, at);
    const length = u8(b, at + 1);
    if (length === 1 && at + 3 <= b.length) found.set(id, u8(b, at + 2));
    at += 2 + length;
  }
  const profile = found.get(1);
  const level = found.get(2);
  if (profile === undefined || level === undefined) return NONE;
  return { string: vp9String(profile, level, found.get(3) ?? 8), profile, level };
}

const AAC_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

export type AudioSpecificConfig = {
  objectType: number;
  sampleRate: number | null;
  channels: number | null;
};

/** The first fields of an MPEG-4 `AudioSpecificConfig`: object type, rate and channel layout. */
export function readAudioSpecificConfig(b: Uint8Array): AudioSpecificConfig | null {
  if (b.length < 2) return null;
  let bit = 0;
  const take = (count: number): number | null => {
    let value = 0;
    for (let i = 0; i < count; i++) {
      const byte = b[(bit + i) >> 3];
      if (byte === undefined) return null;
      value = value * 2 + ((byte >> (7 - ((bit + i) & 7))) & 1);
    }
    bit += count;
    return value;
  };
  const objectTypeOf = (): number | null => {
    const first = take(5);
    if (first === null) return null;
    if (first !== 31) return first;
    const extra = take(6);
    return extra === null ? null : 32 + extra;
  };
  const rateOf = (): number | null => {
    const index = take(4);
    if (index === null) return null;
    if (index === 15) return take(24);
    return AAC_RATES[index] ?? null;
  };
  let objectType = objectTypeOf();
  if (objectType === null || objectType === 0) return null;
  let sampleRate = rateOf();
  let channelConfig = take(4);
  // Explicit SBR or parametric stereo: the rate that follows is the one the decoder outputs.
  if (objectType === 5 || objectType === 29) {
    const extended = rateOf();
    if (extended) sampleRate = extended;
  } else if (objectType === 2 && channelConfig !== null && channelConfig > 0) {
    // HE-AAC signalled the backward-compatible way (as Apple's encoder writes it): an AAC-LC
    // config, then a sync extension that announces SBR (and perhaps parametric stereo).
    const frameLengthAndCore = take(2);
    if (frameLengthAndCore !== null && (frameLengthAndCore & 1) === 1) take(14);
    const extensionFlag = take(1);
    if (extensionFlag === 0 && b.length * 8 - bit >= 16 && take(11) === 0x2b7) {
      if (objectTypeOf() === 5 && take(1) === 1) {
        const extended = rateOf();
        objectType = 5;
        if (extended) sampleRate = extended;
        if (b.length * 8 - bit >= 12 && take(11) === 0x548 && take(1) === 1) {
          objectType = 29;
          if (channelConfig === 1) channelConfig = 2;
        }
      }
    }
  }
  const channels =
    channelConfig === null || channelConfig === 0
      ? null
      : channelConfig === 7
        ? 8
        : channelConfig <= 6
          ? channelConfig
          : null;
  return { objectType, sampleRate: sampleRate || null, channels };
}

export type EsdsInfo = {
  objectTypeIndication: number;
  averageBitRate: number | null;
  audio: AudioSpecificConfig | null;
};

/** The `esds` full box: the ES descriptor, its decoder configuration and decoder-specific info. */
export function readEsds(b: Uint8Array): EsdsInfo | null {
  let at = 4;
  const descriptor = (): { tag: number; start: number; end: number } | null => {
    if (at >= b.length) return null;
    const tag = u8(b, at++);
    let size = 0;
    for (let i = 0; i < 4; i++) {
      if (at >= b.length) return null;
      const byte = u8(b, at++);
      size = (size << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) break;
    }
    const start = at;
    return { tag, start, end: Math.min(b.length, start + size) };
  };
  const es = descriptor();
  if (!es || es.tag !== 3) return null;
  at = es.start + 2;
  const flags = u8(b, at++);
  if (flags & 0x80) at += 2;
  if (flags & 0x40) at += 1 + u8(b, at);
  if (flags & 0x20) at += 2;
  const config = descriptor();
  if (!config || config.tag !== 4 || config.end - config.start < 13) return null;
  const objectTypeIndication = u8(b, config.start);
  const average = u32(b, config.start + 9);
  at = config.start + 13;
  let audio: AudioSpecificConfig | null = null;
  if (at < config.end) {
    const specific = descriptor();
    if (specific && specific.tag === 5) {
      audio = readAudioSpecificConfig(b.subarray(specific.start, specific.end));
    }
  }
  return { objectTypeIndication, averageBitRate: average || null, audio };
}

/** What an `esds` object type indication names, and the codec string it gives. */
export function fromEsds(fourcc: string, esds: EsdsInfo): CodecDetails & { family: CodecFamily } {
  const oti = esds.objectTypeIndication;
  if (oti === 0x40) {
    const type = esds.audio?.objectType ?? null;
    return {
      family: 'aac',
      string: type === null ? `${fourcc}.40` : `${fourcc}.40.${type}`,
      profile: type,
      level: null,
    };
  }
  if (oti >= 0x66 && oti <= 0x68) {
    return { family: 'aac', string: `${fourcc}.${hex(oti, 2)}`, profile: null, level: null };
  }
  if (oti === 0x69 || oti === 0x6b) {
    return { family: 'mp3', string: `${fourcc}.${hex(oti, 2)}`, profile: null, level: null };
  }
  if (oti === 0x20) {
    return { family: 'mpeg4', string: `${fourcc}.20`, profile: null, level: null };
  }
  if (oti >= 0x60 && oti <= 0x65) {
    return { family: 'mpeg2', string: `${fourcc}.${hex(oti, 2)}`, profile: null, level: null };
  }
  if (oti === 0x6a) {
    return { family: 'mpeg1', string: `${fourcc}.6A`, profile: null, level: null };
  }
  return { family: fourcc === 'mp4a' ? 'aac' : 'mpeg4', string: null, profile: null, level: null };
}

/** The family of an MP4/QuickTime sample entry, by its fourcc. */
export function familyOfFourcc(fourcc: string): CodecFamily | null {
  switch (fourcc) {
    case 'avc1':
    case 'avc2':
    case 'avc3':
    case 'avc4':
      return 'h264';
    case 'hvc1':
    case 'hev1':
      return 'hevc';
    case 'dvh1':
    case 'dvhe':
    case 'dva1':
    case 'dvav':
      return 'dolby-vision';
    case 'av01':
      return 'av1';
    case 'vp08':
      return 'vp8';
    case 'vp09':
      return 'vp9';
    case 'mp4v':
      return 'mpeg4';
    case 's263':
    case 'h263':
      return 'h263';
    case 'apcn':
    case 'apch':
    case 'apcs':
    case 'apco':
    case 'ap4h':
    case 'ap4x':
      return 'prores';
    case 'jpeg':
    case 'mjpa':
    case 'mjpb':
      return 'mjpeg';
    case 'mp4a':
      return 'aac';
    case '.mp3':
      return 'mp3';
    case 'Opus':
      return 'opus';
    case 'fLaC':
      return 'flac';
    case 'alac':
      return 'alac';
    case 'ac-3':
      return 'ac3';
    case 'ec-3':
      return 'eac3';
    case 'dtsc':
    case 'dtsh':
    case 'dtsl':
    case 'dtse':
      return 'dts';
    case 'samr':
    case 'sawb':
      return 'amr';
    case 'lpcm':
    case 'sowt':
    case 'twos':
    case 'in24':
    case 'in32':
    case 'fl32':
    case 'fl64':
    case 'ipcm':
    case 'fpcm':
    case 'raw ':
      return 'pcm';
    case 'tx3g':
    case 'text':
      return 'timed-text';
    case 'wvtt':
      return 'webvtt';
    case 'stpp':
      return 'ttml';
    case 'c608':
      return 'cea608';
    default:
      return null;
  }
}

/** Codec strings that need no configuration record. */
export function plainCodecString(fourcc: string): string | null {
  switch (fourcc) {
    case 'Opus':
      return 'opus';
    case 'fLaC':
      return 'flac';
    case 'alac':
      return 'alac';
    case 'ac-3':
      return 'ac-3';
    case 'ec-3':
      return 'ec-3';
    case '.mp3':
      return 'mp3';
    case 'vp08':
      return 'vp8';
    default:
      return null;
  }
}

/** The family of a Matroska CodecID. Ids are matched on their documented prefixes. */
export function familyOfMatroskaId(id: string): CodecFamily | null {
  const exact: Record<string, CodecFamily> = {
    V_VP8: 'vp8',
    V_VP9: 'vp9',
    V_AV1: 'av1',
    'V_MPEG4/ISO/AVC': 'h264',
    'V_MPEGH/ISO/HEVC': 'hevc',
    V_MPEG1: 'mpeg1',
    V_MPEG2: 'mpeg2',
    V_THEORA: 'theora',
    V_PRORES: 'prores',
    V_MJPEG: 'mjpeg',
    A_OPUS: 'opus',
    A_VORBIS: 'vorbis',
    A_FLAC: 'flac',
    A_ALAC: 'alac',
    A_AC3: 'ac3',
    A_EAC3: 'eac3',
    A_DTS: 'dts',
    A_TRUEHD: 'truehd',
    'A_MPEG/L3': 'mp3',
    'A_MPEG/L2': 'mp2',
    'S_TEXT/UTF8': 'srt',
    'S_TEXT/ASS': 'ass',
    'S_TEXT/SSA': 'ass',
    'S_TEXT/WEBVTT': 'webvtt',
    S_VOBSUB: 'vobsub',
    'S_HDMV/PGS': 'pgs',
  };
  const found = Object.prototype.hasOwnProperty.call(exact, id) ? exact[id] : undefined;
  if (found) return found;
  if (id.startsWith('V_MPEG4/ISO/')) return 'mpeg4';
  if (id.startsWith('A_AAC')) return 'aac';
  if (id.startsWith('A_PCM/')) return 'pcm';
  if (id.startsWith('A_DTS')) return 'dts';
  if (id.startsWith('A_AC3')) return 'ac3';
  return null;
}
