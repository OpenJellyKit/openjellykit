import {
  ascii,
  decodeText,
  granule,
  startsWith,
  synchsafe,
  u16be,
  u16le,
  u24be,
  u32be,
  u32le,
  u64be,
  u8,
  type ByteSource,
  type TextEncoding,
} from './bytes';
import { code } from '@/lib/strings';

/**
 * Reads what an audio file says about itself: container, codec, rate,
 * channels, length, bitrate and tags. Only headers are read, a slice at a
 * time, and every size is checked against the file, so a damaged or hostile
 * file gives a partial answer rather than a hang or a huge allocation.
 */

export type Format =
  'mp3' | 'wav' | 'aiff' | 'flac' | 'ogg' | 'mp4' | 'aac' | 'matroska' | 'unknown';

export type TagId =
  | 'title'
  | 'artist'
  | 'album'
  | 'albumArtist'
  | 'date'
  | 'genre'
  | 'track'
  | 'disc'
  | 'composer'
  | 'comment'
  | 'encoder'
  | 'copyright';

/** A tag: `id` when it is one of the common ones, else the file's own name for it. */
export type Tag = { id: TagId | null; name: string; value: string };

export type Picture = { mime: string; bytes: number };

export type ContainerInfo = {
  format: Format;
  /** A sub-kind worth naming: the MP4 brand, "webm", "AIFC". */
  variant?: string;
  /** The codec, as a technical name: "MPEG-1 Layer III", "AAC LC", "PCM", "Opus". */
  codec?: string;
  /** For PCM in WAV and AIFF: integer or floating-point samples. */
  sampleKind?: 'integer' | 'float';
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  /** Seconds, from the headers. */
  duration?: number;
  /** Bits per second: the stream's own figure, or the average over the file. */
  bitrate?: number;
  bitrateMode?: 'constant' | 'variable';
  /** The encoder's own name, where the stream records it (LAME, a Vorbis vendor string). */
  encoder?: string;
  tags: Tag[];
  pictures: Picture[];
};

const MAX_TAG_BYTES = 16 * 1024 * 1024;
const MAX_TAGS = 100;
const MAX_VALUE = 500;
const MAX_BOX_READ = 64 * 1024 * 1024;

const ID3_FRAMES: Record<string, TagId> = {
  TIT2: 'title',
  TT2: 'title',
  TPE1: 'artist',
  TP1: 'artist',
  TALB: 'album',
  TAL: 'album',
  TPE2: 'albumArtist',
  TP2: 'albumArtist',
  TYER: 'date',
  TYE: 'date',
  TDRC: 'date',
  TCON: 'genre',
  TCO: 'genre',
  TRCK: 'track',
  TRK: 'track',
  TPOS: 'disc',
  TPA: 'disc',
  TCOM: 'composer',
  TCM: 'composer',
  TSSE: 'encoder',
  TSS: 'encoder',
  TENC: 'encoder',
  TEN: 'encoder',
  TCOP: 'copyright',
  TCR: 'copyright',
};

const VORBIS_KEYS: Record<string, TagId> = {
  TITLE: 'title',
  ARTIST: 'artist',
  ALBUM: 'album',
  ALBUMARTIST: 'albumArtist',
  'ALBUM ARTIST': 'albumArtist',
  DATE: 'date',
  YEAR: 'date',
  GENRE: 'genre',
  TRACKNUMBER: 'track',
  DISCNUMBER: 'disc',
  COMPOSER: 'composer',
  COMMENT: 'comment',
  DESCRIPTION: 'comment',
  ENCODER: 'encoder',
  ENCODED_BY: 'encoder',
  COPYRIGHT: 'copyright',
};

const INFO_KEYS: Record<string, TagId> = {
  INAM: 'title',
  IART: 'artist',
  IPRD: 'album',
  ICRD: 'date',
  IGNR: 'genre',
  ITRK: 'track',
  IPRT: 'track',
  ICMT: 'comment',
  ISFT: 'encoder',
  ICOP: 'copyright',
  NAME: 'title',
  AUTH: 'artist',
  ANNO: 'comment',
  '(c) ': 'copyright',
};

const MP4_ITEMS: Record<string, TagId> = {
  '©nam': 'title',
  '©ART': 'artist',
  '©alb': 'album',
  aART: 'albumArtist',
  '©day': 'date',
  '©gen': 'genre',
  trkn: 'track',
  disk: 'disc',
  '©wrt': 'composer',
  '©cmt': 'comment',
  '©too': 'encoder',
  cprt: 'copyright',
};

function clean(value: string): string {
  const trimmed = value.replace(/[\0\s]+$/, '').trim();
  const characters = [...trimmed];
  return characters.length > MAX_VALUE ? `${characters.slice(0, MAX_VALUE).join('')}…` : trimmed;
}

function addTag(info: ContainerInfo, id: TagId | null, name: string, value: string): void {
  const text = clean(value);
  if (!text || info.tags.length >= MAX_TAGS) return;
  const existing = id ? info.tags.find((tag) => tag.id === id) : undefined;
  if (existing) {
    if (!existing.value.split(' / ').includes(text)) existing.value = `${existing.value} / ${text}`;
    return;
  }
  info.tags.push({ id, name, value: text });
}

const empty = (format: Format): ContainerInfo => ({ format, tags: [], pictures: [] });

/* ID3v2 ------------------------------------------------------------------ */

/** Size of an ID3v2 tag at `at` (header and footer included), or 0. */
export function id3Size(bytes: Uint8Array, at = 0): number {
  if (!startsWith(bytes, at, 'ID3') || u8(bytes, at + 3) > 4) return 0;
  const footer = u8(bytes, at + 3) === 4 && (u8(bytes, at + 5) & 0x10) !== 0 ? 10 : 0;
  return 10 + synchsafe(bytes, at + 6) + footer;
}

function removeUnsync(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let length = 0;
  for (let index = 0; index < bytes.length; index += 1) {
    out[length] = u8(bytes, index);
    length += 1;
    if (u8(bytes, index) === 0xff && u8(bytes, index + 1) === 0) index += 1;
  }
  return out.subarray(0, length);
}

const ID3_ENCODINGS: TextEncoding[] = ['latin1', 'utf-16', 'utf-16be', 'utf-8'];

/** Splits at the encoding's null terminator: one zero byte, or two aligned ones for UTF-16. */
function splitTerminated(bytes: Uint8Array, encoding: number): [Uint8Array, Uint8Array] {
  const wide = encoding === 1 || encoding === 2;
  for (let index = 0; index < bytes.length; index += wide ? 2 : 1) {
    if (u8(bytes, index) === 0 && (!wide || u8(bytes, index + 1) === 0)) {
      return [bytes.subarray(0, index), bytes.subarray(index + (wide ? 2 : 1))];
    }
  }
  return [bytes, new Uint8Array(0)];
}

const id3Text = (bytes: Uint8Array, encoding: number) =>
  decodeText(bytes, ID3_ENCODINGS[encoding] ?? 'latin1');

/** Reads the frames of an ID3v2 tag (versions 2.2, 2.3 and 2.4) into `info`. */
export function parseId3v2(tag: Uint8Array, info: ContainerInfo): void {
  const version = u8(tag, 3);
  const flags = u8(tag, 5);
  if (version < 2 || version > 4) return;
  let body = tag.subarray(10, Math.min(tag.length, id3Size(tag)));
  if (version < 4 && flags & 0x80) body = removeUnsync(body);
  let offset = 0;
  if (flags & 0x40 && version >= 3) {
    offset = version === 3 ? u32be(body, 0) + 4 : synchsafe(body, 0);
  }
  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  while (offset + headerLength <= body.length) {
    const id = ascii(body, offset, idLength);
    if (!/^[A-Z0-9]+$/.test(id)) break;
    const size =
      version === 2
        ? u24be(body, offset + 3)
        : version === 4
          ? synchsafe(body, offset + 4)
          : u32be(body, offset + 4);
    const frameFlags = version === 2 ? 0 : u16be(body, offset + 8);
    const start = offset + headerLength;
    offset = start + size;
    if (size <= 0 || offset > body.length) break;
    // Compressed or encrypted frames cannot be read without more machinery.
    if (version === 3 && frameFlags & 0x00c0) continue;
    if (version === 4 && frameFlags & 0x000c) continue;
    let data = body.subarray(start, start + size);
    if (version === 4) {
      if (frameFlags & 0x0001) data = data.subarray(4);
      if (frameFlags & 0x0002) data = removeUnsync(data);
    }
    readId3Frame(id, data, info);
  }
}

function readId3Frame(id: string, data: Uint8Array, info: ContainerInfo): void {
  const encoding = u8(data, 0);
  if (id === 'APIC' || id === 'PIC') {
    let rest = data.subarray(1);
    let mime: string;
    if (id === 'PIC') {
      const format = ascii(rest, 0, 3).toLowerCase();
      mime = format === 'png' ? 'image/png' : format === 'jpg' ? 'image/jpeg' : `image/${format}`;
      rest = rest.subarray(3);
    } else {
      const [mimeBytes, after] = splitTerminated(rest, 0);
      mime = decodeText(mimeBytes, 'latin1') || 'image/jpeg';
      rest = after;
    }
    const [, picture] = splitTerminated(rest.subarray(1), encoding);
    info.pictures.push({ mime, bytes: picture.length });
    return;
  }
  if (id === 'COMM' || id === 'COM') {
    const [description, text] = splitTerminated(data.subarray(4), encoding);
    // iTunes keeps its own housekeeping in comments with a description; skip those.
    if (description.length === 0) addTag(info, 'comment', id, id3Text(text, encoding));
    return;
  }
  const known = ID3_FRAMES[id];
  if (!known && !(id.startsWith('T') && id !== 'TXXX' && id !== 'TXX')) return;
  const values = id3Text(data.subarray(1), encoding)
    .split('\0')
    .map((value) => value.trim())
    .filter(Boolean);
  for (const value of values) {
    addTag(info, known ?? null, id, known === 'genre' ? genreText(value) : value);
  }
}

/** "(17)Rock" becomes "Rock"; a bare numeric reference stays as written. */
const genreText = (value: string) => value.replace(/^\((\d+)\)(?=\S)/, '');

/** The 128-byte ID3v1 tag at the end of many MP3s. */
export function parseId3v1(tail: Uint8Array, info: ContainerInfo): void {
  if (tail.length < 128 || !startsWith(tail, tail.length - 128, 'TAG')) return;
  const tag = tail.subarray(tail.length - 128);
  const text = (from: number, length: number) =>
    decodeText(tag.subarray(from, from + length), 'latin1');
  addTag(info, 'title', 'TAG', text(3, 30));
  addTag(info, 'artist', 'TAG', text(33, 30));
  addTag(info, 'album', 'TAG', text(63, 30));
  addTag(info, 'date', 'TAG', text(93, 4));
  if (u8(tag, 125) === 0 && u8(tag, 126) !== 0) {
    addTag(info, 'comment', 'TAG', text(97, 28));
    addTag(info, 'track', 'TAG', String(u8(tag, 126)));
  } else {
    addTag(info, 'comment', 'TAG', text(97, 30));
  }
}

/* MPEG audio ------------------------------------------------------------- */

const BITRATES: Record<string, readonly number[]> = {
  '1-1': [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
  '1-2': [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  '1-3': [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  '2-1': [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
  '2-2': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  '2-3': [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MPEG_RATES = [44_100, 48_000, 32_000];

export type MpegFrame = {
  version: '1' | '2' | '2.5';
  layer: 1 | 2 | 3;
  bitrate: number;
  sampleRate: number;
  channels: number;
  samplesPerFrame: number;
  length: number;
};

/** Reads the four-byte header of an MPEG audio frame, or null if it is not one. */
export function mpegFrame(bytes: Uint8Array, at: number): MpegFrame | null {
  const b1 = u8(bytes, at + 1);
  const b2 = u8(bytes, at + 2);
  if (u8(bytes, at) !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const versionBits = (b1 >> 3) & 3;
  const layerBits = (b1 >> 1) & 3;
  const bitrateIndex = b2 >> 4;
  const rateIndex = (b2 >> 2) & 3;
  if (
    versionBits === 1 ||
    layerBits === 0 ||
    bitrateIndex === 0 ||
    bitrateIndex === 15 ||
    rateIndex === 3
  ) {
    return null;
  }
  const version = versionBits === 3 ? '1' : versionBits === 2 ? '2' : '2.5';
  const layer = (4 - layerBits) as 1 | 2 | 3;
  const bitrate = (BITRATES[`${version === '1' ? 1 : 2}-${layer}`]?.[bitrateIndex] ?? 0) * 1000;
  const sampleRate = (MPEG_RATES[rateIndex] ?? 0) / (version === '1' ? 1 : version === '2' ? 2 : 4);
  const padding = (b2 >> 1) & 1;
  const samplesPerFrame = layer === 1 ? 384 : layer === 3 && version !== '1' ? 576 : 1152;
  const length =
    layer === 1
      ? (Math.floor((12 * bitrate) / sampleRate) + padding) * 4
      : Math.floor(((samplesPerFrame / 8) * bitrate) / sampleRate) + padding;
  const channels = u8(bytes, at + 3) >> 6 === 3 ? 1 : 2;
  return { version, layer, bitrate, sampleRate, channels, samplesPerFrame, length };
}

/** The first frame from `from` whose successor is also a frame of the same kind. */
function findMpegFrame(bytes: Uint8Array, from: number): { at: number; frame: MpegFrame } | null {
  for (let at = from; at < bytes.length - 4; at += 1) {
    if (u8(bytes, at) !== 0xff) continue;
    const frame = mpegFrame(bytes, at);
    if (!frame || frame.length < 4) continue;
    const next = mpegFrame(bytes, at + frame.length);
    if (
      at + frame.length + 4 > bytes.length ||
      (next && next.sampleRate === frame.sampleRate && next.layer === frame.layer)
    ) {
      return { at, frame };
    }
  }
  return null;
}

const ROMAN = ['', 'I', 'II', 'III'];

async function parseMpeg(
  source: ByteSource,
  audioStart: number,
  info: ContainerInfo,
): Promise<boolean> {
  const head = await source.read(audioStart, 128 * 1024);
  const found = findMpegFrame(head, 0);
  if (!found) return false;
  const { at, frame } = found;
  info.format = 'mp3';
  info.codec = `MPEG-${frame.version} Layer ${ROMAN[frame.layer]}`;
  info.sampleRate = frame.sampleRate;
  info.channels = frame.channels;

  const tail = await source.read(Math.max(0, source.size - 128), 128);
  const hasV1 = startsWith(tail, 0, 'TAG');
  const audioBytes = source.size - audioStart - at - (hasV1 ? 128 : 0);

  // A Xing or Info header sits after the side information of the first frame.
  const sideInfo =
    frame.version === '1' ? (frame.channels === 1 ? 17 : 32) : frame.channels === 1 ? 9 : 17;
  const xing = at + 4 + sideInfo;
  if (startsWith(head, xing, 'Xing') || startsWith(head, xing, 'Info')) {
    const flags = u32be(head, xing + 4);
    let cursor = xing + 8;
    const frames = flags & 1 ? u32be(head, cursor) : 0;
    if (flags & 1) cursor += 4;
    const bytes = flags & 2 ? u32be(head, cursor) : 0;
    if (flags & 2) cursor += 4;
    if (flags & 4) cursor += 100;
    if (flags & 8) cursor += 4;
    const encoder = ascii(head, cursor, 9);
    if (/^(LAME|Lavc|Lavf|GOGO)/.test(encoder)) info.encoder = clean(encoder);
    info.bitrateMode = startsWith(head, xing, 'Info') ? 'constant' : 'variable';
    if (frames > 0) {
      info.duration = (frames * frame.samplesPerFrame) / frame.sampleRate;
      info.bitrate = Math.round(((bytes > 0 ? bytes : audioBytes) * 8) / info.duration);
      return true;
    }
  } else if (startsWith(head, at + 36, 'VBRI')) {
    const bytes = u32be(head, at + 36 + 10);
    const frames = u32be(head, at + 36 + 14);
    info.bitrateMode = 'variable';
    if (frames > 0) {
      info.duration = (frames * frame.samplesPerFrame) / frame.sampleRate;
      info.bitrate = Math.round((bytes * 8) / info.duration);
      return true;
    }
  }
  info.bitrateMode ??= 'constant';
  info.bitrate = frame.bitrate;
  if (audioBytes > 0) info.duration = (audioBytes * 8) / frame.bitrate;
  return true;
}

/* ADTS AAC --------------------------------------------------------------- */

const AAC_RATES = [
  96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8000,
  7350,
];
const AAC_PROFILES = [code`AAC Main`, 'AAC LC', 'AAC SSR', 'AAC LTP'];

function parseAdts(head: Uint8Array, at: number, info: ContainerInfo): boolean {
  if (u8(head, at) !== 0xff || (u8(head, at + 1) & 0xf6) !== 0xf0) return false;
  const b2 = u8(head, at + 2);
  const rate = AAC_RATES[(b2 >> 2) & 0xf];
  if (!rate) return false;
  info.format = 'aac';
  info.codec = AAC_PROFILES[b2 >> 6];
  info.sampleRate = rate;
  const channels = ((b2 & 1) << 2) | (u8(head, at + 3) >> 6);
  if (channels > 0) info.channels = channels === 7 ? 8 : channels;
  return true;
}

/* RIFF WAVE and AIFF ------------------------------------------------------ */

const WAVE_CODECS: Record<number, string> = {
  0x0001: 'PCM',
  0x0003: 'PCM',
  0x0002: code`Microsoft ADPCM`,
  0x0006: code`A-law`,
  0x0007: 'μ-law',
  0x0011: 'IMA ADPCM',
  0x0050: 'MPEG',
  0x0055: code`MPEG Layer III`,
};

async function parseWave(source: ByteSource, head: Uint8Array, info: ContainerInfo): Promise<void> {
  info.format = 'wav';
  if (startsWith(head, 0, 'RF64')) info.variant = 'RF64';
  let offset = 12;
  let byteRate = 0;
  let dataBytes = 0;
  for (let count = 0; count < 1000 && offset + 8 <= source.size; count += 1) {
    const header = await source.read(offset, 8);
    const id = ascii(header, 0, 4);
    const size = u32le(header, 4);
    const start = offset + 8;
    if (id === 'fmt ') {
      const fmt = await source.read(start, Math.min(size, 64));
      let tag = u16le(fmt, 0);
      // WAVE_FORMAT_EXTENSIBLE names the real format in the first two bytes of its GUID.
      if (tag === 0xfffe && fmt.length >= 26) tag = u16le(fmt, 24);
      info.codec = WAVE_CODECS[tag] ?? `0x${tag.toString(16).padStart(4, '0')}`;
      if (tag === 1) info.sampleKind = 'integer';
      if (tag === 3) info.sampleKind = 'float';
      info.channels = u16le(fmt, 2);
      info.sampleRate = u32le(fmt, 4);
      byteRate = u32le(fmt, 8);
      info.bitsPerSample = u16le(fmt, 14) || undefined;
    } else if (id === 'data') {
      // A streaming or RF64 file may give a placeholder size; the file's own length wins.
      dataBytes = Math.min(size, source.size - start);
    } else if (id === 'LIST') {
      const list = await source.read(start, Math.min(size, 1024 * 1024));
      if (startsWith(list, 0, 'INFO')) readInfoList(list.subarray(4), info);
    } else if (id === 'id3 ' || id === 'ID3 ') {
      parseId3v2(await source.read(start, Math.min(size, MAX_TAG_BYTES)), info);
    }
    if (size === 0xffff_ffff) break;
    offset = start + size + (size & 1);
  }
  if (byteRate > 0) {
    info.bitrate = byteRate * 8;
    info.bitrateMode = 'constant';
    if (dataBytes > 0) info.duration = dataBytes / byteRate;
  }
}

function readInfoList(list: Uint8Array, info: ContainerInfo): void {
  let offset = 0;
  while (offset + 8 <= list.length) {
    const id = ascii(list, offset, 4);
    const size = u32le(list, offset + 4);
    const text = decodeText(list.subarray(offset + 8, offset + 8 + size), 'latin1');
    addTag(info, INFO_KEYS[id] ?? null, id, text);
    offset += 8 + size + (size & 1);
  }
}

/** An 80-bit IEEE 754 extended float, as AIFF stores its sample rate. */
export function extended80(bytes: Uint8Array, at: number): number {
  const exponent = ((u8(bytes, at) & 0x7f) << 8) | u8(bytes, at + 1);
  const mantissa = u32be(bytes, at + 2) * 2 ** 32 + u32be(bytes, at + 6);
  if (exponent === 0 && mantissa === 0) return 0;
  const sign = u8(bytes, at) & 0x80 ? -1 : 1;
  return sign * mantissa * 2 ** (exponent - 16_383 - 63);
}

const AIFC_CODECS: Record<string, string> = {
  NONE: 'PCM',
  sowt: 'PCM',
  twos: 'PCM',
  fl32: 'PCM',
  FL32: 'PCM',
  fl64: 'PCM',
  alaw: code`A-law`,
  ulaw: 'μ-law',
  ima4: 'IMA ADPCM',
};

async function parseAiff(source: ByteSource, head: Uint8Array, info: ContainerInfo): Promise<void> {
  info.format = 'aiff';
  if (startsWith(head, 8, 'AIFC')) info.variant = 'AIFC';
  info.codec = 'PCM';
  let offset = 12;
  for (let count = 0; count < 1000 && offset + 8 <= source.size; count += 1) {
    const header = await source.read(offset, 8);
    const id = ascii(header, 0, 4);
    const size = u32be(header, 4);
    const start = offset + 8;
    if (id === 'COMM') {
      const comm = await source.read(start, Math.min(size, 256));
      const channels = u16be(comm, 0);
      const frames = u32be(comm, 2);
      const bits = u16be(comm, 6);
      const rate = extended80(comm, 8);
      info.channels = channels;
      info.bitsPerSample = bits;
      info.sampleRate = Math.round(rate);
      if (rate > 0) info.duration = frames / rate;
      const compression = info.variant === 'AIFC' ? ascii(comm, 18, 4) : 'NONE';
      info.codec = AIFC_CODECS[compression] ?? compression.trim();
      info.sampleKind = /^fl/i.test(compression) ? 'float' : 'integer';
      if (info.codec === 'PCM') {
        info.bitrate = Math.round(rate * channels * bits);
        info.bitrateMode = 'constant';
      }
    } else if (id === 'NAME' || id === 'AUTH' || id === 'ANNO' || id === '(c) ') {
      const text = await source.read(start, Math.min(size, 64 * 1024));
      addTag(info, INFO_KEYS[id] ?? null, id, decodeText(text, 'latin1'));
    } else if (id === 'ID3 ' || id === 'id3 ') {
      parseId3v2(await source.read(start, Math.min(size, MAX_TAG_BYTES)), info);
    }
    offset = start + size + (size & 1);
  }
}

/* FLAC and Vorbis comments ------------------------------------------------ */

/** Reads a Vorbis comment block (Vorbis, Opus, FLAC): vendor string, then KEY=value pairs. */
export function readVorbisComment(bytes: Uint8Array, info: ContainerInfo): void {
  const vendorLength = u32le(bytes, 0);
  const vendor = decodeText(bytes.subarray(4, 4 + vendorLength), 'utf-8');
  if (vendor && !info.encoder) info.encoder = clean(vendor);
  let offset = 4 + vendorLength;
  const count = u32le(bytes, offset);
  offset += 4;
  for (let index = 0; index < count && offset + 4 <= bytes.length; index += 1) {
    const length = u32le(bytes, offset);
    const entry = bytes.subarray(offset + 4, offset + 4 + length);
    offset += 4 + length;
    const text = decodeText(entry, 'utf-8');
    const equals = text.indexOf('=');
    if (equals <= 0) continue;
    const key = text.slice(0, equals).toUpperCase();
    const value = text.slice(equals + 1);
    if (key === 'METADATA_BLOCK_PICTURE') {
      const picture = pictureFromBase64(value);
      if (picture) info.pictures.push(picture);
      continue;
    }
    addTag(info, VORBIS_KEYS[key] ?? null, key, value);
  }
}

/** A FLAC PICTURE block: type, MIME type, description, size, then the image. */
function readFlacPicture(block: Uint8Array, declaredLength: number): Picture {
  const mimeLength = u32be(block, 4);
  const mime = decodeText(block.subarray(8, 8 + mimeLength), 'latin1');
  const descriptionLength = u32be(block, 8 + mimeLength);
  const dataLengthAt = 8 + mimeLength + 4 + descriptionLength + 16;
  const bytes = u32be(block, dataLengthAt);
  return { mime: mime || 'image', bytes: Math.min(bytes, declaredLength) };
}

function pictureFromBase64(value: string): Picture | null {
  try {
    // Only the start is needed for the type; the size follows from the length.
    const head = atob(value.slice(0, 2048 - (2048 % 4)));
    const bytes = Uint8Array.from(head, (character) => character.charCodeAt(0));
    const total = Math.floor((value.replace(/=+$/, '').length * 3) / 4);
    return readFlacPicture(bytes, total);
  } catch {
    return null;
  }
}

function readStreamInfo(block: Uint8Array, info: ContainerInfo): void {
  info.sampleRate = (u8(block, 10) << 12) | (u8(block, 11) << 4) | (u8(block, 12) >> 4);
  info.channels = ((u8(block, 12) >> 1) & 7) + 1;
  info.bitsPerSample = (((u8(block, 12) & 1) << 4) | (u8(block, 13) >> 4)) + 1;
  const samples = (u8(block, 13) & 0xf) * 2 ** 32 + u32be(block, 14);
  if (samples > 0 && info.sampleRate > 0) info.duration = samples / info.sampleRate;
}

async function parseFlac(source: ByteSource, start: number, info: ContainerInfo): Promise<void> {
  info.format = 'flac';
  info.codec = 'FLAC';
  info.bitrateMode = 'variable';
  let offset = start + 4;
  for (let count = 0; count < 128 && offset + 4 <= source.size; count += 1) {
    const header = await source.read(offset, 4);
    const last = (u8(header, 0) & 0x80) !== 0;
    const type = u8(header, 0) & 0x7f;
    const length = u24be(header, 1);
    const body = offset + 4;
    if (type === 0) readStreamInfo(await source.read(body, Math.min(length, 34)), info);
    if (type === 4)
      readVorbisComment(await source.read(body, Math.min(length, MAX_TAG_BYTES)), info);
    if (type === 6)
      info.pictures.push(readFlacPicture(await source.read(body, Math.min(length, 4096)), length));
    offset = body + length;
    if (last) break;
  }
  if (info.duration) info.bitrate = Math.round(((source.size - offset) * 8) / info.duration);
}

/* Ogg ---------------------------------------------------------------------- */

type OggPage = {
  serial: number;
  granule: number;
  segments: number[];
  bodyStart: number;
  end: number;
};

function oggPage(bytes: Uint8Array, at: number): OggPage | null {
  if (!startsWith(bytes, at, 'OggS')) return null;
  const count = u8(bytes, at + 26);
  const segments: number[] = [];
  for (let index = 0; index < count; index += 1) segments.push(u8(bytes, at + 27 + index));
  const bodyStart = at + 27 + count;
  const end = bodyStart + segments.reduce((total, value) => total + value, 0);
  return {
    serial: u32le(bytes, at + 14),
    granule: granule(bytes, at + 6),
    segments,
    bodyStart,
    end,
  };
}

/** The first `wanted` packets of the stream that starts the file, joined across pages. */
async function oggPackets(
  source: ByteSource,
  wanted: number,
): Promise<{ serial: number; packets: Uint8Array[] }> {
  const packets: Uint8Array[] = [];
  let pending: Uint8Array[] = [];
  let serial = -1;
  let offset = 0;
  let read = 0;
  while (packets.length < wanted && offset < source.size && read < MAX_TAG_BYTES) {
    const head = await source.read(offset, 27 + 255);
    const page = oggPage(head, 0);
    if (!page) break;
    const body = await source.read(offset + page.bodyStart, page.end - page.bodyStart);
    read += body.length;
    if (serial < 0) serial = page.serial;
    if (page.serial === serial) {
      let cursor = 0;
      for (const length of page.segments) {
        pending.push(body.subarray(cursor, cursor + length));
        cursor += length;
        if (length < 255) {
          const size = pending.reduce((total, part) => total + part.length, 0);
          const packet = new Uint8Array(size);
          let at = 0;
          for (const part of pending) {
            packet.set(part, at);
            at += part.length;
          }
          packets.push(packet);
          pending = [];
          if (packets.length >= wanted) break;
        }
      }
    }
    offset += page.end;
  }
  return { serial, packets };
}

/** The granule position of the last page of `serial`, from the end of the file. */
async function lastGranule(source: ByteSource, serial: number): Promise<number> {
  const span = Math.min(source.size, 128 * 1024);
  const tail = await source.read(source.size - span, span);
  for (let at = tail.length - 27; at >= 0; at -= 1) {
    if (u8(tail, at) !== 0x4f || !startsWith(tail, at, 'OggS')) continue;
    const page = oggPage(tail, at);
    if (page && page.serial === serial && page.granule >= 0) return page.granule;
  }
  return -1;
}

async function parseOgg(source: ByteSource, info: ContainerInfo): Promise<void> {
  info.format = 'ogg';
  const { serial, packets } = await oggPackets(source, 2);
  const [id, comments] = packets;
  if (!id) return;
  let granuleRate = 0;
  let preSkip = 0;
  if (u8(id, 0) === 1 && startsWith(id, 1, 'vorbis')) {
    info.codec = code`Vorbis`;
    info.channels = u8(id, 11);
    info.sampleRate = u32le(id, 12);
    granuleRate = info.sampleRate;
    const nominal = u32le(id, 20);
    if (nominal > 0 && nominal < 0x8000_0000) info.bitrate = nominal;
    info.bitrateMode = 'variable';
    if (comments && u8(comments, 0) === 3 && startsWith(comments, 1, 'vorbis')) {
      readVorbisComment(comments.subarray(7), info);
    }
  } else if (startsWith(id, 0, 'OpusHead')) {
    info.codec = code`Opus`;
    info.channels = u8(id, 9);
    preSkip = u16le(id, 10);
    // Opus always decodes at 48 kHz; the header's rate is only the original's.
    info.sampleRate = 48_000;
    granuleRate = 48_000;
    info.bitrateMode = 'variable';
    if (comments && startsWith(comments, 0, 'OpusTags'))
      readVorbisComment(comments.subarray(8), info);
  } else if (u8(id, 0) === 0x7f && startsWith(id, 1, 'FLAC')) {
    info.codec = 'FLAC';
    readStreamInfo(id.subarray(13 + 4), info);
    granuleRate = info.sampleRate ?? 0;
    info.bitrateMode = 'variable';
    if (comments && (u8(comments, 0) & 0x7f) === 4) readVorbisComment(comments.subarray(4), info);
  } else if (startsWith(id, 0, 'Speex   ')) {
    info.codec = code`Speex`;
    info.sampleRate = u32le(id, 36);
    info.channels = u32le(id, 48);
    granuleRate = info.sampleRate;
  }
  if (granuleRate > 0) {
    const last = await lastGranule(source, serial);
    if (last > preSkip) {
      info.duration = (last - preSkip) / granuleRate;
      if (!info.bitrate) info.bitrate = Math.round((source.size * 8) / info.duration);
    }
  }
}

/* MP4 / M4A ---------------------------------------------------------------- */

type Box = { type: string; start: number; end: number };

function* boxes(bytes: Uint8Array, from: number, to: number): Generator<Box> {
  let offset = from;
  while (offset + 8 <= to) {
    let size = u32be(bytes, offset);
    const type = ascii(bytes, offset + 4, 4);
    let header = 8;
    if (size === 1) {
      size = u64be(bytes, offset + 8);
      header = 16;
    } else if (size === 0) {
      size = to - offset;
    }
    if (size < header || offset + size > to) return;
    yield { type, start: offset + header, end: offset + size };
    offset += size;
  }
}

const child = (bytes: Uint8Array, box: Box, type: string, skip = 0): Box | undefined => {
  for (const inner of boxes(bytes, box.start + skip, box.end))
    if (inner.type === type) return inner;
  return undefined;
};

const MP4_CODECS: Record<string, string> = {
  alac: 'ALAC',
  fLaC: 'FLAC',
  Opus: code`Opus`,
  'ac-3': 'AC-3',
  'ec-3': 'E-AC-3',
  samr: 'AMR',
  '.mp3': code`MPEG Layer III`,
  lpcm: 'PCM',
  sowt: 'PCM',
  twos: 'PCM',
};

const AAC_OBJECTS: Record<number, string> = {
  1: code`AAC Main`,
  2: 'AAC LC',
  3: 'AAC SSR',
  4: 'AAC LTP',
  5: 'HE-AAC',
  23: 'AAC LD',
  29: code`HE-AAC v2`,
  39: 'AAC ELD',
};

/** Reads the decoder config inside an esds box: codec and average bitrate. */
function readEsds(bytes: Uint8Array, box: Box, info: ContainerInfo): void {
  let offset = box.start + 4;
  const descriptor = (): { tag: number; length: number } => {
    const tag = u8(bytes, offset);
    offset += 1;
    let length = 0;
    for (let index = 0; index < 4; index += 1) {
      const byte = u8(bytes, offset);
      offset += 1;
      length = (length << 7) | (byte & 0x7f);
      if (!(byte & 0x80)) break;
    }
    return { tag, length };
  };
  if (descriptor().tag !== 3) return;
  const flags = u8(bytes, offset + 2);
  offset += 3;
  if (flags & 0x80) offset += 2;
  if (flags & 0x40) offset += 1 + u8(bytes, offset);
  if (flags & 0x20) offset += 2;
  if (descriptor().tag !== 4) return;
  const objectType = u8(bytes, offset);
  const average = u32be(bytes, offset + 9);
  offset += 13;
  if (objectType === 0x6b || objectType === 0x69) info.codec = code`MPEG Layer III`;
  if (average > 0) {
    info.bitrate = average;
  }
  if (objectType === 0x40 && descriptor().tag === 5) {
    let audioObject = u8(bytes, offset) >> 3;
    if (audioObject === 31)
      audioObject = 32 + (((u8(bytes, offset) & 7) << 3) | (u8(bytes, offset + 1) >> 5));
    info.codec = AAC_OBJECTS[audioObject] ?? 'AAC';
  }
}

function readSampleEntry(bytes: Uint8Array, stsd: Box, info: ContainerInfo): void {
  const entry = boxes(bytes, stsd.start + 8, stsd.end).next().value;
  if (!entry) return;
  info.codec = entry.type === 'mp4a' ? 'AAC' : (MP4_CODECS[entry.type] ?? entry.type.trim());
  const at = entry.start + 8;
  const version = u16be(bytes, at);
  info.channels = u16be(bytes, at + 8);
  info.bitsPerSample = u16be(bytes, at + 10) || undefined;
  info.sampleRate = u32be(bytes, at + 16) / 65_536;
  const extra = version === 1 ? 16 : version === 2 ? 36 : 0;
  const children = { start: at + 20 + extra, end: entry.end, type: entry.type };
  if (version === 2) {
    // Version 2 entries keep the real rate as a 64-bit float.
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    if (at + 32 <= bytes.length) info.sampleRate = view.getFloat64(at + 24);
    info.channels = u32be(bytes, at + 32);
  }
  const esds = child(bytes, children, 'esds');
  if (entry.type === 'mp4a' && esds) readEsds(bytes, esds, info);
  // Lossy codecs have no bit depth; the field holds a placeholder for them.
  if (!LOSSLESS_ENTRIES.has(entry.type)) info.bitsPerSample = undefined;
}

const LOSSLESS_ENTRIES = new Set(['alac', 'fLaC', 'lpcm', 'sowt', 'twos']);

function mediaHeader(bytes: Uint8Array, box: Box): { timescale: number; duration: number } {
  const version = u8(bytes, box.start);
  return version === 1
    ? { timescale: u32be(bytes, box.start + 20), duration: u64be(bytes, box.start + 24) }
    : { timescale: u32be(bytes, box.start + 12), duration: u32be(bytes, box.start + 16) };
}

function readIlst(bytes: Uint8Array, ilst: Box, info: ContainerInfo): void {
  for (const item of boxes(bytes, ilst.start, ilst.end)) {
    const data = child(bytes, item, 'data');
    if (!data) continue;
    const kind = u32be(bytes, data.start) & 0xffffff;
    const value = bytes.subarray(data.start + 8, data.end);
    if (item.type === 'covr') {
      info.pictures.push({ mime: kind === 14 ? 'image/png' : 'image/jpeg', bytes: value.length });
      continue;
    }
    const id = MP4_ITEMS[item.type];
    if (item.type === 'trkn' || item.type === 'disk') {
      const number = u16be(value, 2);
      const total = u16be(value, 4);
      if (number > 0)
        addTag(info, id ?? null, item.type, total > 0 ? `${number}/${total}` : String(number));
      continue;
    }
    if (kind === 1 && item.type !== '----')
      addTag(info, id ?? null, item.type, decodeText(value, 'utf-8'));
  }
}

async function parseMp4(source: ByteSource, info: ContainerInfo): Promise<void> {
  info.format = 'mp4';
  let offset = 0;
  let mdatBytes = 0;
  for (let count = 0; count < 1000 && offset + 8 <= source.size; count += 1) {
    const header = await source.read(offset, 16);
    let size = u32be(header, 0);
    const type = ascii(header, 4, 4);
    if (size === 1) size = u64be(header, 8);
    if (size === 0) size = source.size - offset;
    if (size < 8) break;
    if (type === 'ftyp') info.variant = ascii(await source.read(offset + 8, 4), 0, 4).trim();
    if (type === 'mdat') mdatBytes += Math.min(size, source.size - offset);
    if (type === 'moov' && size <= MAX_BOX_READ) {
      const moov = await source.read(offset, size);
      readMoov(moov, { type, start: 8, end: moov.length }, info);
    }
    offset += size;
  }
  if (info.duration && !info.bitrate && mdatBytes > 0) {
    info.bitrate = Math.round((mdatBytes * 8) / info.duration);
  }
}

function readMoov(bytes: Uint8Array, moov: Box, info: ContainerInfo): void {
  const mvhd = child(bytes, moov, 'mvhd');
  if (mvhd) {
    const { timescale, duration } = mediaHeader(bytes, mvhd);
    if (timescale > 0 && duration > 0) info.duration = duration / timescale;
  }
  for (const trak of boxes(bytes, moov.start, moov.end)) {
    if (trak.type !== 'trak') continue;
    const mdia = child(bytes, trak, 'mdia');
    const hdlr = mdia && child(bytes, mdia, 'hdlr');
    if (!mdia || !hdlr || ascii(bytes, hdlr.start + 8, 4) !== 'soun') continue;
    const mdhd = child(bytes, mdia, 'mdhd');
    if (mdhd) {
      const { timescale, duration } = mediaHeader(bytes, mdhd);
      if (timescale > 0 && duration > 0) info.duration = duration / timescale;
    }
    const minf = child(bytes, mdia, 'minf');
    const stbl = minf && child(bytes, minf, 'stbl');
    const stsd = stbl && child(bytes, stbl, 'stsd');
    if (stsd) readSampleEntry(bytes, stsd, info);
    break;
  }
  const udta = child(bytes, moov, 'udta');
  const meta = udta && child(bytes, udta, 'meta');
  if (meta) {
    // `meta` is a full box (four bytes of version and flags) in MP4, a plain one in QuickTime.
    const skip = ascii(bytes, meta.start + 4, 4) === 'hdlr' ? 0 : 4;
    const ilst = child(bytes, meta, 'ilst', skip);
    if (ilst) readIlst(bytes, ilst, info);
  }
}

/* The entry point ----------------------------------------------------------- */

/** Reads the container's own description of a file. Never throws for a bad file. */
export async function readContainer(source: ByteSource): Promise<ContainerInfo> {
  const info = empty('unknown');
  try {
    const head = await source.read(0, 64);
    let start = 0;
    if (startsWith(head, 0, 'ID3')) {
      const size = Math.min(id3Size(head), source.size);
      parseId3v2(await source.read(0, Math.min(size, MAX_TAG_BYTES)), info);
      start = size;
    }
    const at = start === 0 ? head : await source.read(start, 64);
    if (startsWith(at, 0, 'fLaC')) {
      await parseFlac(source, start, info);
    } else if (
      start === 0 &&
      (startsWith(head, 0, 'RIFF') || startsWith(head, 0, 'RF64')) &&
      startsWith(head, 8, 'WAVE')
    ) {
      await parseWave(source, head, info);
    } else if (
      start === 0 &&
      startsWith(head, 0, 'FORM') &&
      (startsWith(head, 8, 'AIFF') || startsWith(head, 8, 'AIFC'))
    ) {
      await parseAiff(source, head, info);
    } else if (start === 0 && startsWith(head, 0, 'OggS')) {
      await parseOgg(source, info);
    } else if (start === 0 && startsWith(head, 4, 'ftyp')) {
      await parseMp4(source, info);
    } else if (start === 0 && u32be(head, 0) === 0x1a45_dfa3) {
      info.format = 'matroska';
      if (ascii(head, 0, 64).includes('webm')) info.variant = 'webm';
    } else if (!parseAdts(at, 0, info)) {
      await parseMpeg(source, start, info);
    }
    if (info.format === 'mp3' && !info.tags.length) {
      parseId3v1(await source.read(Math.max(0, source.size - 128), 128), info);
    }
  } catch {
    // A truncated or damaged header leaves what was read so far.
  }
  return info;
}
