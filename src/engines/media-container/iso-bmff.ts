/**
 * ISO base media files (MP4, MOV, M4V, M4A, 3GP): the top-level boxes are walked with small
 * reads, and only `ftyp` and `moov` are read whole. Nothing is trusted: every size is checked
 * against its parent and the file, and every loop is capped.
 */
import { ToolError } from '@/lib/errors';
import { fixed16, fourcc, i32, textOf, u8, u16, u24, u32, u64, type ByteSource } from './bytes';
import {
  familyOfFourcc,
  fromAv1C,
  fromAvcC,
  fromEsds,
  fromHvcC,
  fromVpcC,
  plainCodecString,
  readEsds,
  type CodecDetails,
} from './codecs';
import { parseIso6709 } from './iso6709';
import { s } from './strings';
import type {
  CodecFamily,
  ContainerKind,
  GeoLocation,
  MediaInfo,
  MediaTag,
  MediaTrack,
  MediaWarning,
  TagKey,
  TrackKind,
} from './types';

/** Largest `moov` read into memory. A two-hour film's index is a few megabytes. */
export const MAX_MOOV_BYTES = 64 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 10_000;
const MAX_BOXES = 200_000;
const MAX_DEPTH = 16;
const MAX_TRACKS = 64;
const MAX_TAGS = 100;
/** Seconds between 1904-01-01 (the MP4 epoch) and 1970-01-01. */
const MAC_EPOCH_OFFSET = 2_082_844_800;

type Box = { type: string; start: number; payload: number; end: number };

type State = {
  boxes: number;
  warnings: Set<MediaWarning>;
  tags: MediaTag[];
  location: GeoLocation | null;
};

/** The child boxes between `from` and `to`. Stops (and says why) at the first one that lies. */
function* children(b: Uint8Array, from: number, to: number, state: State): Generator<Box> {
  let at = from;
  while (at + 8 <= to) {
    if (++state.boxes > MAX_BOXES) {
      state.warnings.add('limit-reached');
      return;
    }
    let size = u32(b, at);
    const type = fourcc(b, at + 4);
    let header = 8;
    if (size === 1) {
      if (at + 16 > to) {
        state.warnings.add('truncated');
        return;
      }
      size = u64(b, at + 8);
      header = 16;
    } else if (size === 0) {
      size = to - at;
    }
    if (size < header) {
      state.warnings.add('damaged');
      return;
    }
    if (type === 'uuid') header += 16;
    let end = at + size;
    if (end > to) {
      state.warnings.add('truncated');
      end = to;
    }
    yield { type, start: at, payload: Math.min(at + header, end), end };
    at = end;
  }
}

function find(b: Uint8Array, box: Box, type: string, state: State): Box | null {
  for (const child of children(b, box.payload, box.end, state)) {
    if (child.type === type) return child;
  }
  return null;
}

function path(b: Uint8Array, box: Box, types: string[], state: State): Box | null {
  let current: Box | null = box;
  for (const type of types) {
    if (!current) return null;
    current = find(b, current, type, state);
  }
  return current;
}

function macTime(seconds: number): string | null {
  if (!seconds || !Number.isFinite(seconds)) return null;
  const date = new Date((seconds - MAC_EPOCH_OFFSET) * 1000);
  const year = date.getUTCFullYear();
  if (Number.isNaN(date.getTime()) || year < 1904 || year > 9999) return null;
  return date.toISOString();
}

function containerOf(major: string | null, compatible: string[]): ContainerKind {
  if (major === null) return 'mov';
  if (major === 'qt  ') return 'mov';
  if (major.startsWith('M4V')) return 'm4v';
  if (major === 'M4A ' || major === 'M4B ') return 'm4a';
  if (major.startsWith('3g')) return '3gp';
  if (compatible.includes('qt  ') && !compatible.includes('isom')) return 'mov';
  return 'mp4';
}

function kindOf(handler: string | null, family: CodecFamily | null): TrackKind {
  switch (handler) {
    case 'vide':
    case 'auxv':
      return 'video';
    case 'soun':
      return 'audio';
    case 'subt':
    case 'text':
    case 'sbtl':
    case 'clcp':
      return 'subtitle';
    default:
      if (family === 'timed-text' || family === 'webvtt' || family === 'ttml') return 'subtitle';
      return 'other';
  }
}

function languageOf(packed: number): string | null {
  const code = packed & 0x7fff;
  // Below 0x400 is a classic Mac OS language number, not letters; 0x7FFF means "not set".
  if (code < 0x400 || code === 0x7fff) return null;
  const letters = [(code >> 10) & 31, (code >> 5) & 31, code & 31].map((n) => n + 0x60);
  if (letters.some((c) => c < 0x61 || c > 0x7a)) return null;
  const text = String.fromCharCode(...letters);
  return text === 'und' ? null : text;
}

/**
 * Clockwise rotation from a track matrix (the 90° phone-portrait matrix is a=0, b=1, c=-1, d=0).
 * A mirrored matrix has its flip taken out first, so a plain left-right flip reads as 0°.
 */
function rotationOf(a: number, b: number, c: number, d: number) {
  const mirrored = a * d - b * c < 0;
  const angle = (Math.atan2(b, mirrored ? -a : a) * 180) / Math.PI;
  const rounded = Math.round(angle / 90) * 90;
  const rotation = Math.abs(angle - rounded) < 1 ? ((rounded % 360) + 360) % 360 : null;
  return { rotation: rotation as 0 | 90 | 180 | 270 | null, mirrored };
}

function emptyTrack(): MediaTrack {
  return {
    id: null,
    kind: 'other',
    codec: { id: '', family: null, string: null, profile: null, level: null, encrypted: false },
    durationSeconds: null,
    language: null,
    name: null,
    isDefault: null,
    width: null,
    height: null,
    displayWidth: null,
    displayHeight: null,
    rotation: null,
    mirrored: false,
    frameCount: null,
    frameRate: null,
    hdr: null,
    channels: null,
    sampleRate: null,
    bitDepth: null,
    totalBytes: null,
    bitRate: null,
  };
}

const VISUAL_CHILDREN_AT = 78;

/** The first sample entry of `stsd`: the codec, its configuration and its basic shape. */
function readSampleEntry(
  b: Uint8Array,
  stsd: Box,
  handler: string | null,
  track: MediaTrack,
  state: State,
): void {
  const first = children(b, stsd.payload + 8, stsd.end, state).next();
  if (first.done) return;
  const entry = first.value;
  const p = entry.payload;
  let id = entry.type;
  let encrypted = false;
  const isVisual = handler === 'vide' || handler === 'auxv' || id === 'encv';
  const isAudio = handler === 'soun' || id === 'enca';

  let childrenAt = p + 8;
  if (isVisual) {
    track.width = u16(b, p + 24) || null;
    track.height = u16(b, p + 26) || null;
    childrenAt = p + VISUAL_CHILDREN_AT;
  } else if (isAudio) {
    const version = u16(b, p + 8);
    if (version === 2) {
      const view = p + 40 <= b.length ? new DataView(b.buffer, b.byteOffset + p + 32, 8) : null;
      const rate = view ? view.getFloat64(0) : 0;
      track.sampleRate = Number.isFinite(rate) && rate > 0 ? Math.round(rate) : null;
      track.channels = u32(b, p + 40) || null;
      track.bitDepth = u32(b, p + 48) || null;
      childrenAt = p + 64;
    } else {
      track.channels = u16(b, p + 16) || null;
      track.bitDepth = u16(b, p + 18) || null;
      track.sampleRate = u16(b, p + 24) || null;
      childrenAt = p + (version === 1 ? 44 : 28);
    }
  }

  const config = new Map<string, Box>();
  const collect = (from: number, to: number, depth: number) => {
    if (depth > 2) return;
    for (const child of children(b, from, to, state)) {
      if (!config.has(child.type)) config.set(child.type, child);
      if (child.type === 'wave' || child.type === 'sinf')
        collect(child.payload, child.end, depth + 1);
    }
  };
  if (childrenAt < entry.end) collect(childrenAt, entry.end, 0);

  if (id === 'encv' || id === 'enca') {
    encrypted = true;
    const frma = config.get('frma');
    if (frma && frma.end - frma.payload >= 4) id = fourcc(b, frma.payload);
  }

  const slice = (box: Box | undefined) => (box ? b.subarray(box.payload, box.end) : null);
  let family = familyOfFourcc(id);
  let details: CodecDetails = { string: plainCodecString(id), profile: null, level: null };
  const avcC = slice(config.get('avcC'));
  const hvcC = slice(config.get('hvcC'));
  const av1C = slice(config.get('av1C'));
  const vpcC = slice(config.get('vpcC'));
  const dvcC = slice(config.get('dvcC') ?? config.get('dvvC'));
  const esds = slice(config.get('esds'));
  if ((family === 'h264' || family === 'dolby-vision') && avcC && !dvcC) {
    details = fromAvcC(id, avcC);
  } else if (family === 'dolby-vision' && dvcC && dvcC.length >= 4) {
    const profile = u8(dvcC, 2) >> 1;
    const level = ((u8(dvcC, 2) & 1) << 5) | (u8(dvcC, 3) >> 3);
    const two = (n: number) => String(n).padStart(2, '0');
    details = { string: `${id}.${two(profile)}.${two(level)}`, profile, level };
  } else if ((family === 'hevc' || family === 'dolby-vision') && hvcC) {
    details = fromHvcC(id, hvcC);
  } else if (family === 'av1' && av1C) {
    details = fromAv1C(av1C);
  } else if (family === 'vp9' && vpcC) {
    details = fromVpcC(vpcC);
  } else if ((id === 'mp4a' || id === 'mp4v') && esds) {
    const info = readEsds(esds);
    if (info) {
      const named = fromEsds(id, info);
      family = named.family;
      details = named;
      if (info.audio) {
        if (!track.sampleRate || track.sampleRate < 1000) track.sampleRate = info.audio.sampleRate;
        if (!track.channels) track.channels = info.audio.channels;
      }
    }
  }
  if (family === 'aac' || family === 'mp3' || family === 'opus') track.bitDepth = null;

  const colr = config.get('colr');
  if (colr && colr.end - colr.payload >= 10) {
    const kind = fourcc(b, colr.payload);
    if (kind === 'nclx' || kind === 'nclc') {
      const transfer = u16(b, colr.payload + 6);
      track.hdr = transfer === 16 ? 'pq' : transfer === 18 ? 'hlg' : null;
    }
  }
  const btrt = config.get('btrt');
  if (btrt && btrt.end - btrt.payload >= 12) {
    const average = u32(b, btrt.payload + 8);
    if (average > 0) track.bitRate = average;
  }

  track.codec = {
    id,
    family,
    string: details.string,
    profile: details.profile,
    level: details.level,
    encrypted,
  };
}

/** Sample count and total duration (in media timescale units) from `stts`. */
function readStts(b: Uint8Array, box: Box, state: State) {
  const declared = u32(b, box.payload + 4);
  const room = Math.max(0, Math.floor((box.end - box.payload - 8) / 8));
  const count = Math.min(declared, room);
  if (declared > room) state.warnings.add('truncated');
  let samples = 0;
  let duration = 0;
  for (let i = 0, at = box.payload + 8; i < count; i++, at += 8) {
    const n = u32(b, at);
    samples += n;
    duration += n * u32(b, at + 4);
  }
  return { samples, duration };
}

/** Sample count and total bytes from `stsz` or the compact `stz2`. */
function readSampleSizes(b: Uint8Array, box: Box, state: State) {
  const p = box.payload;
  const declared = u32(b, p + 8);
  if (box.type === 'stsz') {
    const fixed = u32(b, p + 4);
    if (fixed > 0) return { samples: declared, bytes: fixed * declared };
    const room = Math.max(0, Math.floor((box.end - p - 12) / 4));
    if (declared > room) state.warnings.add('truncated');
    const count = Math.min(declared, room);
    let bytes = 0;
    for (let i = 0, at = p + 12; i < count; i++, at += 4) bytes += u32(b, at);
    return { samples: count, bytes };
  }
  const field = u8(b, p + 7);
  if (field !== 4 && field !== 8 && field !== 16) {
    state.warnings.add('damaged');
    return { samples: 0, bytes: 0 };
  }
  const room = Math.max(0, Math.floor(((box.end - p - 12) * 8) / field));
  if (declared > room) state.warnings.add('truncated');
  const count = Math.min(declared, room);
  let bytes = 0;
  for (let i = 0; i < count; i++) {
    if (field === 16) bytes += u16(b, p + 12 + i * 2);
    else if (field === 8) bytes += u8(b, p + 12 + i);
    else {
      const byte = u8(b, p + 12 + (i >> 1));
      bytes += i % 2 === 0 ? byte >> 4 : byte & 15;
    }
  }
  return { samples: count, bytes };
}

function readTrack(b: Uint8Array, trak: Box, movieTimescale: number, state: State): MediaTrack {
  const track = emptyTrack();
  let tkhdDuration = 0;

  const tkhd = find(b, trak, 'tkhd', state);
  if (tkhd) {
    const p = tkhd.payload;
    const v1 = u8(b, p) === 1;
    const flags = u24(b, p + 1);
    track.isDefault = (flags & 1) === 1;
    track.id = u32(b, p + (v1 ? 20 : 12)) || null;
    tkhdDuration = v1 ? u64(b, p + 28) : u32(b, p + 20);
    const m = p + (v1 ? 52 : 40);
    if (m + 44 <= tkhd.end) {
      const { rotation, mirrored } = rotationOf(
        fixed16(b, m, true),
        fixed16(b, m + 4, true),
        fixed16(b, m + 12, true),
        fixed16(b, m + 16, true),
      );
      track.rotation = rotation;
      track.mirrored = mirrored;
      track.displayWidth = Math.round(fixed16(b, m + 36)) || null;
      track.displayHeight = Math.round(fixed16(b, m + 40)) || null;
    }
  }

  const mdia = find(b, trak, 'mdia', state);
  let timescale = 0;
  let mediaDuration = 0;
  let handler: string | null = null;
  let timing: { samples: number; duration: number } | null = null;
  if (mdia) {
    const mdhd = find(b, mdia, 'mdhd', state);
    if (mdhd) {
      const p = mdhd.payload;
      const v1 = u8(b, p) === 1;
      timescale = u32(b, p + (v1 ? 20 : 12));
      mediaDuration = v1 ? u64(b, p + 24) : u32(b, p + 16);
      if (!v1 && mediaDuration === 0xffffffff) mediaDuration = 0;
      track.language = languageOf(u16(b, p + (v1 ? 32 : 20)));
    }
    const hdlr = find(b, mdia, 'hdlr', state);
    if (hdlr) handler = fourcc(b, hdlr.payload + 8);

    const stbl = path(b, mdia, ['minf', 'stbl'], state);
    if (stbl) {
      let stts: Box | null = null;
      let sizes: Box | null = null;
      for (const child of children(b, stbl.payload, stbl.end, state)) {
        if (child.type === 'stsd') readSampleEntry(b, child, handler, track, state);
        else if (child.type === 'stts') stts = child;
        else if (child.type === 'stsz' || child.type === 'stz2') sizes = child;
      }
      timing = stts ? readStts(b, stts, state) : null;
      const totals = sizes ? readSampleSizes(b, sizes, state) : null;
      if (!mediaDuration && timing?.duration) mediaDuration = timing.duration;
      const samples = totals?.samples || timing?.samples || 0;
      if (samples > 0) track.frameCount = samples;
      if (totals && totals.bytes > 0) track.totalBytes = totals.bytes;
    }
  }

  // The track header's duration is the presented one (the edit list's total). The media header's
  // also counts the encoder delay an edit list cuts, which with B-frames or AAC is tens of ms.
  if (
    movieTimescale > 0 &&
    tkhdDuration > 0 &&
    Number.isFinite(tkhdDuration) &&
    tkhdDuration !== 0xffffffff
  ) {
    track.durationSeconds = tkhdDuration / movieTimescale;
  } else if (timescale > 0 && mediaDuration > 0 && Number.isFinite(mediaDuration)) {
    track.durationSeconds = mediaDuration / timescale;
  }

  track.kind = kindOf(handler, track.codec.family);
  if (track.kind !== 'video') {
    track.width = track.height = track.displayWidth = track.displayHeight = null;
    track.rotation = null;
    track.mirrored = false;
  }
  if (track.kind !== 'audio') {
    track.channels = track.sampleRate = track.bitDepth = null;
  }
  const seconds = track.durationSeconds;
  // Frames over the time the frames themselves cover, so no edit or delay can skew the rate.
  if (
    track.kind === 'video' &&
    timing &&
    timing.samples > 0 &&
    timing.duration > 0 &&
    timescale > 0
  ) {
    track.frameRate = timing.samples / (timing.duration / timescale);
  } else if (seconds && seconds > 0 && track.kind === 'video' && track.frameCount) {
    track.frameRate = track.frameCount / seconds;
  }
  if (seconds && seconds > 0 && track.totalBytes) track.bitRate = (track.totalBytes * 8) / seconds;
  return track;
}

const ILST_KEYS: Record<string, TagKey> = {
  '©nam': 'title',
  '©ART': 'artist',
  '©alb': 'album',
  '©cmt': 'comment',
  desc: 'description',
  '©des': 'description',
  '©day': 'date',
  '©too': 'encoder',
  '©enc': 'encoder',
  cprt: 'copyright',
  '©cpy': 'copyright',
  '©aut': 'author',
  '©mak': 'make',
  '©mod': 'model',
  '©swr': 'software',
};

const MDTA_KEYS: Record<string, TagKey> = {
  'com.apple.quicktime.title': 'title',
  'com.apple.quicktime.artist': 'artist',
  'com.apple.quicktime.author': 'author',
  'com.apple.quicktime.album': 'album',
  'com.apple.quicktime.comment': 'comment',
  'com.apple.quicktime.description': 'description',
  'com.apple.quicktime.copyright': 'copyright',
  'com.apple.quicktime.make': 'make',
  'com.apple.quicktime.model': 'model',
  'com.apple.quicktime.software': 'software',
  'com.apple.quicktime.creationdate': 'creationDate',
  'com.android.manufacturer': 'make',
  'com.android.model': 'model',
};

const LOCATION_KEY = 'com.apple.quicktime.location.ISO6709';

function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined;
}

function addTag(state: State, key: TagKey, value: string) {
  if (!value || state.tags.length >= MAX_TAGS) return;
  if (state.tags.some((tag) => tag.key === key)) return;
  state.tags.push({ key, value });
}

function addLocation(state: State, text: string) {
  if (state.location) return;
  state.location = parseIso6709(text);
}

/** The value of an `ilst` item's `data` box, when it is text. */
function dataText(b: Uint8Array, item: Box, state: State): string | null {
  const data = find(b, item, 'data', state);
  if (!data || data.end - data.payload < 8) return null;
  const type = u32(b, data.payload) & 0xffffff;
  const bytes = b.subarray(data.payload + 8, data.end);
  if (type === 1 || type === 0) return textOf(bytes);
  if (type === 2) return textOf(bytes, 'utf-16be');
  return null;
}

function readMeta(b: Uint8Array, meta: Box, state: State, depth: number) {
  if (depth > MAX_DEPTH) return;
  // In MP4 `meta` is a full box; in QuickTime it is not. Tell them apart by where `hdlr` sits.
  const offset = fourcc(b, meta.payload + 4) === 'hdlr' ? 0 : 4;
  const inner: Box = { ...meta, payload: meta.payload + offset };
  const keys: string[] = [];
  let ilst: Box | null = null;
  for (const child of children(b, inner.payload, inner.end, state)) {
    if (child.type === 'keys') {
      const count = Math.min(u32(b, child.payload + 4), 1000);
      let at = child.payload + 8;
      for (let i = 0; i < count && at + 8 <= child.end; i++) {
        const size = u32(b, at);
        if (size < 8 || at + size > child.end) break;
        keys.push(textOf(b.subarray(at + 8, at + size)));
        at += size;
      }
    } else if (child.type === 'ilst') {
      ilst = child;
    }
  }
  if (!ilst) return;
  for (const item of children(b, ilst.payload, ilst.end, state)) {
    const index = u32(b, item.start + 4);
    const keyName = keys.length > 0 && index >= 1 && index <= keys.length ? keys[index - 1] : null;
    if (keyName) {
      const text = dataText(b, item, state);
      if (text === null) continue;
      if (keyName === LOCATION_KEY) addLocation(state, text);
      const key = own(MDTA_KEYS, keyName);
      if (key) addTag(state, key, text);
    } else {
      const key = own(ILST_KEYS, item.type);
      if (!key) continue;
      const text = dataText(b, item, state);
      if (text !== null) addTag(state, key, text);
    }
  }
}

const THREE_GPP_KEYS: Record<string, TagKey> = {
  titl: 'title',
  auth: 'author',
  dscp: 'description',
  cprt: 'copyright',
  perf: 'artist',
  albm: 'album',
};

/** 3GPP asset text: a full box, a packed language, then UTF-8 or UTF-16 (with its BOM). */
function threeGppText(b: Uint8Array, box: Box): string {
  const text = b.subarray(box.payload + 6, box.end);
  if (text[0] === 0xfe && text[1] === 0xff) return textOf(text.subarray(2), 'utf-16be');
  return textOf(text);
}

function readUdta(b: Uint8Array, udta: Box, state: State, depth: number) {
  for (const child of children(b, udta.payload, udta.end, state)) {
    const type = child.type;
    if (type === 'meta') {
      readMeta(b, child, state, depth + 1);
    } else if (type === '©xyz') {
      const length = u16(b, child.payload);
      addLocation(
        state,
        textOf(b.subarray(child.payload + 4, Math.min(child.end, child.payload + 4 + length))),
      );
    } else if (type === 'loci') {
      // Full box, language, a NUL-terminated place name, role, then 16.16 longitude and latitude.
      let at = child.payload + 6;
      while (at < child.end && b[at] !== 0) at++;
      at += 2;
      if (at + 12 <= child.end) {
        const longitude = i32(b, at) / 65536;
        const latitude = i32(b, at + 4) / 65536;
        const altitude = i32(b, at + 8) / 65536;
        if (!state.location && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
          state.location = { latitude, longitude, altitude, raw: '' };
        }
      }
    } else if (type.charCodeAt(0) === 0xa9) {
      const key = own(ILST_KEYS, type);
      if (!key) continue;
      if (fourcc(b, child.payload + 4) === 'data') {
        const text = dataText(b, child, state);
        if (text !== null) addTag(state, key, text);
      } else {
        const length = u16(b, child.payload);
        addTag(
          state,
          key,
          textOf(b.subarray(child.payload + 4, Math.min(child.end, child.payload + 4 + length))),
        );
      }
    } else {
      const key = own(THREE_GPP_KEYS, type);
      if (key) addTag(state, key, threeGppText(b, child));
    }
  }
}

/** Reads an ISO base media file through `source`, which must start with a box. */
export async function readIsoBmff(source: ByteSource, signal?: AbortSignal): Promise<MediaInfo> {
  const state: State = { boxes: 0, warnings: new Set(), tags: [], location: null };
  let brands: MediaInfo['brands'] = null;
  let moov: Uint8Array | null = null;
  let offset = 0;
  let count = 0;

  while (offset + 8 <= source.size) {
    signal?.throwIfAborted();
    if (++count > MAX_TOP_LEVEL_BOXES) {
      state.warnings.add('limit-reached');
      break;
    }
    const head = await source.read(offset, 16);
    let size = u32(head, 0);
    const type = fourcc(head, 4);
    let header = 8;
    if (size === 1) {
      size = u64(head, 8);
      header = 16;
    } else if (size === 0) {
      size = source.size - offset;
    }
    if (size < header) {
      state.warnings.add('damaged');
      break;
    }
    const declaredEnd = offset + size;
    if (declaredEnd > source.size) state.warnings.add('truncated');
    const end = Math.min(declaredEnd, source.size);

    if (type === 'ftyp' && !brands) {
      const body = await source.read(offset + header, Math.min(end - offset - header, 4096));
      const compatible: string[] = [];
      for (let at = 8; at + 4 <= body.length && compatible.length < 64; at += 4) {
        compatible.push(fourcc(body, at));
      }
      brands = { major: fourcc(body, 0), minor: u32(body, 4), compatible };
    } else if (type === 'moov') {
      if (size > MAX_MOOV_BYTES) {
        throw new ToolError(s.indexTooLarge(Math.round(MAX_MOOV_BYTES / (1024 * 1024))));
      }
      moov = await source.read(offset, end - offset);
      break;
    }
    offset = end;
  }

  signal?.throwIfAborted();
  if (!moov) {
    if (state.warnings.has('damaged') && count <= 1) throw new ToolError(s.damaged);
    throw new ToolError(s.noIndex);
  }

  const root: Box = { type: 'moov', start: 0, payload: 8, end: moov.length };
  if (u32(moov, 0) === 1) root.payload = 16;
  let timescale = 0;
  let duration = 0;
  let created: string | null = null;
  let modified: string | null = null;
  let fragmented = false;
  let fragmentDuration = 0;
  const tracks: MediaTrack[] = [];

  for (const child of children(moov, root.payload, root.end, state)) {
    const p = child.payload;
    if (child.type === 'mvhd') {
      const v1 = u8(moov, p) === 1;
      created = macTime(v1 ? u64(moov, p + 4) : u32(moov, p + 4));
      modified = macTime(v1 ? u64(moov, p + 12) : u32(moov, p + 8));
      timescale = u32(moov, p + (v1 ? 20 : 12));
      duration = v1 ? u64(moov, p + 24) : u32(moov, p + 16);
      if (!Number.isFinite(duration) || (!v1 && duration === 0xffffffff)) duration = 0;
    } else if (child.type === 'trak') {
      if (tracks.length >= MAX_TRACKS) {
        state.warnings.add('limit-reached');
        continue;
      }
      tracks.push(readTrack(moov, child, timescale, state));
    } else if (child.type === 'mvex') {
      fragmented = true;
      const mehd = find(moov, child, 'mehd', state);
      if (mehd) {
        const v1 = u8(moov, mehd.payload) === 1;
        fragmentDuration = v1 ? u64(moov, mehd.payload + 4) : u32(moov, mehd.payload + 4);
        if (!Number.isFinite(fragmentDuration)) fragmentDuration = 0;
      }
    } else if (child.type === 'udta') {
      readUdta(moov, child, state, 1);
    } else if (child.type === 'meta') {
      readMeta(moov, child, state, 1);
    }
  }

  let durationSeconds: number | null = null;
  if (timescale > 0 && duration > 0) durationSeconds = duration / timescale;
  else if (timescale > 0 && fragmentDuration > 0) durationSeconds = fragmentDuration / timescale;
  else {
    const longest = Math.max(0, ...tracks.map((t) => t.durationSeconds ?? 0));
    if (longest > 0) durationSeconds = longest;
  }
  if (fragmented) state.warnings.add('fragmented');
  if (tracks.some((t) => t.codec.encrypted)) state.warnings.add('encrypted');

  const compatible = brands?.compatible ?? [];
  return {
    container: containerOf(brands?.major ?? null, compatible),
    family: 'iso-bmff',
    brands,
    docType: null,
    durationSeconds,
    created,
    modified,
    fragmented,
    fileSize: source.size,
    overallBitRate: durationSeconds ? (source.size * 8) / durationSeconds : null,
    tracks,
    tags: state.tags,
    location: state.location,
    warnings: [...state.warnings],
  };
}
