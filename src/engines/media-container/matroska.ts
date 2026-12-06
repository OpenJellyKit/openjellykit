/**
 * Matroska and WebM: the EBML header, then the Segment's children are walked with small reads
 * until the first Cluster. Info, Tracks and Tags are read whole; when they sit after the media
 * (or past a Cluster of unknown size, as browser recordings write), the SeekHead says where.
 */
import { ToolError } from '@/lib/errors';
import { floatN, hex, intN, textOf, uintN, type ByteSource } from './bytes';
import {
  familyOfMatroskaId,
  fromAv1C,
  fromAvcC,
  fromHvcC,
  fromVp9Private,
  readAudioSpecificConfig,
  type CodecDetails,
} from './codecs';
import { s } from './strings';
import type { MediaInfo, MediaTag, MediaTrack, MediaWarning, TagKey, TrackKind } from './types';

const ID = {
  ebml: 0x1a45dfa3,
  docType: 0x4282,
  docTypeVersion: 0x4287,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  duration: 0x4489,
  dateUtc: 0x4461,
  title: 0x7ba9,
  muxingApp: 0x4d80,
  writingApp: 0x5741,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackUid: 0x73c5,
  trackType: 0x83,
  codecId: 0x86,
  codecPrivate: 0x63a2,
  name: 0x536e,
  language: 0x22b59c,
  languageBcp47: 0x22b59d,
  flagDefault: 0x88,
  defaultDuration: 0x23e383,
  video: 0xe0,
  pixelWidth: 0xb0,
  pixelHeight: 0xba,
  displayWidth: 0x54b0,
  displayHeight: 0x54ba,
  displayUnit: 0x54b2,
  colour: 0x55b0,
  transfer: 0x55ba,
  audio: 0xe1,
  samplingFrequency: 0xb5,
  outputSamplingFrequency: 0x78b5,
  channels: 0x9f,
  bitDepth: 0x6264,
  contentEncodings: 0x6d80,
  contentEncoding: 0x6240,
  contentEncryption: 0x5035,
  cluster: 0x1f43b675,
  tags: 0x1254c367,
  tag: 0x7373,
  targets: 0x63c0,
  tagTrackUid: 0x63c5,
  simpleTag: 0x67c8,
  tagName: 0x45a3,
  tagString: 0x4487,
} as const;

/** Largest Info, Tracks or Tags element read into memory. */
const MAX_ELEMENT_BYTES = 16 * 1024 * 1024;
const MAX_SEGMENT_CHILDREN = 10_000;
const MAX_ELEMENTS = 200_000;
const MAX_TRACKS = 64;
const MAX_TAGS = 100;
/** Milliseconds between 1970-01-01 and 2001-01-01, the Matroska date epoch. */
const MATROSKA_EPOCH_MS = 978_307_200_000;

type State = { elements: number; warnings: Set<MediaWarning> };

type Vint = { length: number; value: number; unknown: boolean };

/** An EBML variable-length size. Null when the bytes run out or the first byte is zero. */
export function readVint(b: Uint8Array, at: number): Vint | null {
  const first = b[at];
  if (first === undefined || first === 0) return null;
  let length = 1;
  while (length <= 8 && (first & (0x80 >> (length - 1))) === 0) length++;
  if (at + length > b.length) return null;
  let value = first & (0xff >> length);
  let allOnes = value === 0xff >> length;
  for (let i = 1; i < length; i++) {
    const byte = b[at + i] ?? 0;
    value = value * 256 + byte;
    if (byte !== 0xff) allOnes = false;
  }
  return { length, value: value > Number.MAX_SAFE_INTEGER ? Infinity : value, unknown: allOnes };
}

/** An EBML element id, marker bits kept, as the specification writes ids. At most 4 bytes. */
function readId(b: Uint8Array, at: number): { length: number; id: number } | null {
  const first = b[at];
  if (first === undefined || first < 0x10) return null;
  const length = first >= 0x80 ? 1 : first >= 0x40 ? 2 : first >= 0x20 ? 3 : 4;
  if (at + length > b.length) return null;
  return { length, id: uintN(b, at, length) };
}

type Header = { id: number; headerLength: number; size: number; unknown: boolean };

function readHeader(b: Uint8Array, at: number): Header | null {
  const id = readId(b, at);
  if (!id) return null;
  const size = readVint(b, at + id.length);
  if (!size) return null;
  return {
    id: id.id,
    headerLength: id.length + size.length,
    size: size.value,
    unknown: size.unknown,
  };
}

type Element = { id: number; payload: number; end: number };

function* elements(b: Uint8Array, from: number, to: number, state: State): Generator<Element> {
  let at = from;
  while (at < to) {
    if (++state.elements > MAX_ELEMENTS) {
      state.warnings.add('limit-reached');
      return;
    }
    const header = readHeader(b, at);
    if (!header) {
      state.warnings.add(at + 2 > b.length ? 'truncated' : 'damaged');
      return;
    }
    const payload = at + header.headerLength;
    let end = header.unknown ? to : payload + header.size;
    if (end > to) {
      state.warnings.add('truncated');
      end = to;
    }
    if (payload > to) return;
    yield { id: header.id, payload, end };
    at = end;
  }
}

function uintOf(b: Uint8Array, el: Element): number {
  const length = el.end - el.payload;
  return length > 8 ? 0 : uintN(b, el.payload, length);
}

function floatOf(b: Uint8Array, el: Element): number | null {
  const value = floatN(b, el.payload, el.end - el.payload);
  return value !== null && Number.isFinite(value) ? value : null;
}

function stringOf(b: Uint8Array, el: Element): string {
  return textOf(b.subarray(el.payload, el.end));
}

function bytesKey(b: Uint8Array, el: Element): string {
  let out = '';
  for (let i = el.payload; i < el.end && i < el.payload + 8; i++) out += hex(b[i] ?? 0, 2);
  return out.replace(/^0+(?=.)/, '');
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

const AAC_PROFILES: Record<string, number> = { MAIN: 1, LC: 2, SSR: 3, LTP: 4, SBR: 5 };

function codecDetails(id: string, priv: Uint8Array | null): CodecDetails {
  const family = familyOfMatroskaId(id);
  const none: CodecDetails = { string: null, profile: null, level: null };
  switch (family) {
    case 'h264':
      return priv ? fromAvcC('avc1', priv) : none;
    case 'hevc':
      return priv ? fromHvcC('hvc1', priv) : none;
    case 'av1':
      return priv ? fromAv1C(priv) : none;
    case 'vp9':
      return priv ? fromVp9Private(priv) : none;
    case 'vp8':
      return { ...none, string: 'vp8' };
    case 'opus':
      return { ...none, string: 'opus' };
    case 'vorbis':
      return { ...none, string: 'vorbis' };
    case 'flac':
      return { ...none, string: 'flac' };
    case 'mp3':
      return { ...none, string: 'mp3' };
    case 'ac3':
      return { ...none, string: 'ac-3' };
    case 'eac3':
      return { ...none, string: 'ec-3' };
    case 'aac': {
      const config = priv ? readAudioSpecificConfig(priv) : null;
      const suffix = id.split('/').pop() ?? '';
      const type =
        config?.objectType ??
        (Object.prototype.hasOwnProperty.call(AAC_PROFILES, suffix)
          ? AAC_PROFILES[suffix]
          : null) ??
        null;
      return { string: type === null ? null : `mp4a.40.${type}`, profile: type, level: null };
    }
    default:
      return none;
  }
}

function kindOf(type: number): TrackKind {
  if (type === 1) return 'video';
  if (type === 2) return 'audio';
  if (type === 0x11) return 'subtitle';
  return 'other';
}

type RawTrack = { track: MediaTrack; uid: string | null };

function readTrackEntry(b: Uint8Array, entry: Element, state: State): RawTrack {
  const track = emptyTrack();
  let uid: string | null = null;
  let type = 0;
  let codecId = '';
  let priv: Uint8Array | null = null;
  let defaultDuration = 0;
  let encrypted = false;
  let bcp47: string | null = null;
  let isDefault = true;

  for (const el of elements(b, entry.payload, entry.end, state)) {
    switch (el.id) {
      case ID.trackNumber:
        track.id = uintOf(b, el) || null;
        break;
      case ID.trackUid:
        uid = bytesKey(b, el);
        break;
      case ID.trackType:
        type = uintOf(b, el);
        break;
      case ID.codecId:
        codecId = stringOf(b, el);
        break;
      case ID.codecPrivate:
        priv = b.subarray(el.payload, Math.min(el.end, el.payload + 4096));
        break;
      case ID.name:
        track.name = stringOf(b, el) || null;
        break;
      case ID.language: {
        const language = stringOf(b, el);
        track.language = language && language !== 'und' ? language : null;
        break;
      }
      case ID.languageBcp47: {
        const language = stringOf(b, el);
        bcp47 = language && language !== 'und' ? language : null;
        break;
      }
      case ID.flagDefault:
        isDefault = uintOf(b, el) === 1;
        break;
      case ID.defaultDuration:
        defaultDuration = uintOf(b, el);
        break;
      case ID.contentEncodings:
        for (const encoding of elements(b, el.payload, el.end, state)) {
          if (encoding.id !== ID.contentEncoding) continue;
          for (const part of elements(b, encoding.payload, encoding.end, state)) {
            if (part.id === ID.contentEncryption) encrypted = true;
          }
        }
        break;
      case ID.video: {
        let displayUnit = 0;
        let displayWidth: number | null = null;
        let displayHeight: number | null = null;
        for (const v of elements(b, el.payload, el.end, state)) {
          if (v.id === ID.pixelWidth) track.width = uintOf(b, v) || null;
          else if (v.id === ID.pixelHeight) track.height = uintOf(b, v) || null;
          else if (v.id === ID.displayWidth) displayWidth = uintOf(b, v) || null;
          else if (v.id === ID.displayHeight) displayHeight = uintOf(b, v) || null;
          else if (v.id === ID.displayUnit) displayUnit = uintOf(b, v);
          else if (v.id === ID.colour) {
            for (const c of elements(b, v.payload, v.end, state)) {
              if (c.id !== ID.transfer) continue;
              const transfer = uintOf(b, c);
              track.hdr = transfer === 16 ? 'pq' : transfer === 18 ? 'hlg' : null;
            }
          }
        }
        // Display sizes in other units (centimetres, inches, an aspect ratio) say only the shape.
        if (displayUnit === 0 || displayUnit === 3) {
          if (displayWidth && displayHeight && track.width && track.height && displayUnit === 3) {
            track.displayWidth = Math.round((track.height * displayWidth) / displayHeight);
            track.displayHeight = track.height;
          } else if (displayUnit === 0) {
            track.displayWidth = displayWidth ?? track.width;
            track.displayHeight = displayHeight ?? track.height;
          }
        }
        break;
      }
      case ID.audio: {
        let rate: number | null = 8000;
        let output: number | null = null;
        let channels = 1;
        for (const a of elements(b, el.payload, el.end, state)) {
          if (a.id === ID.samplingFrequency) rate = floatOf(b, a);
          else if (a.id === ID.outputSamplingFrequency) output = floatOf(b, a);
          else if (a.id === ID.channels) channels = uintOf(b, a);
          else if (a.id === ID.bitDepth) track.bitDepth = uintOf(b, a) || null;
        }
        const chosen = output ?? rate;
        track.sampleRate = chosen && chosen > 0 ? Math.round(chosen) : null;
        track.channels = channels || null;
        break;
      }
      default:
        break;
    }
  }

  track.kind = kindOf(type);
  track.isDefault = isDefault;
  if (bcp47) track.language = bcp47;
  const details = codecDetails(codecId, priv);
  track.codec = {
    id: codecId,
    family: familyOfMatroskaId(codecId),
    string: details.string,
    profile: details.profile,
    level: details.level,
    encrypted,
  };
  if (track.kind === 'video') {
    track.rotation = 0;
    if (defaultDuration > 0 && Number.isFinite(defaultDuration)) {
      track.frameRate = 1e9 / defaultDuration;
    }
  } else {
    track.width = track.height = track.displayWidth = track.displayHeight = null;
    track.hdr = null;
  }
  if (track.kind !== 'audio') track.channels = track.sampleRate = track.bitDepth = null;
  return { track, uid };
}

/** `HH:MM:SS.nnnnnnnnn`, as muxers write a track's DURATION tag. */
export function parseTagDuration(text: string): number | null {
  const match = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(text.trim());
  if (!match) return null;
  const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(seconds) ? seconds : null;
}

const GLOBAL_TAGS: Record<string, TagKey> = {
  TITLE: 'title',
  ARTIST: 'artist',
  ALBUM: 'album',
  COMMENT: 'comment',
  DESCRIPTION: 'description',
  DATE: 'date',
  DATE_RECORDED: 'date',
  DATE_RELEASED: 'date',
  ENCODER: 'encoder',
  COPYRIGHT: 'copyright',
  AUTHOR: 'author',
};

type Collected = {
  timestampScale: number;
  duration: number | null;
  created: string | null;
  tags: MediaTag[];
  tracks: RawTrack[];
  sawInfo: boolean;
  sawTracks: boolean;
};

function addTag(collected: Collected, key: TagKey, value: string) {
  if (!value || collected.tags.length >= MAX_TAGS) return;
  if (collected.tags.some((tag) => tag.key === key)) return;
  collected.tags.push({ key, value });
}

function readInfo(b: Uint8Array, info: Element, collected: Collected, state: State) {
  collected.sawInfo = true;
  for (const el of elements(b, info.payload, info.end, state)) {
    if (el.id === ID.timestampScale) collected.timestampScale = uintOf(b, el) || 1_000_000;
    else if (el.id === ID.duration) collected.duration = floatOf(b, el);
    else if (el.id === ID.dateUtc && el.end - el.payload === 8) {
      const ms = MATROSKA_EPOCH_MS + Math.round(intN(b, el.payload, 8) / 1e6);
      const date = new Date(ms);
      if (!Number.isNaN(date.getTime())) collected.created = date.toISOString();
    } else if (el.id === ID.title) addTag(collected, 'title', stringOf(b, el));
    else if (el.id === ID.muxingApp) addTag(collected, 'muxingApp', stringOf(b, el));
    else if (el.id === ID.writingApp) addTag(collected, 'writingApp', stringOf(b, el));
  }
}

function readTracks(b: Uint8Array, tracks: Element, collected: Collected, state: State) {
  collected.sawTracks = true;
  for (const el of elements(b, tracks.payload, tracks.end, state)) {
    if (el.id !== ID.trackEntry) continue;
    if (collected.tracks.length >= MAX_TRACKS) {
      state.warnings.add('limit-reached');
      break;
    }
    collected.tracks.push(readTrackEntry(b, el, state));
  }
}

function readTags(b: Uint8Array, tags: Element, collected: Collected, state: State) {
  for (const tag of elements(b, tags.payload, tags.end, state)) {
    if (tag.id !== ID.tag) continue;
    const targets: string[] = [];
    const simple: { name: string; value: string }[] = [];
    for (const el of elements(b, tag.payload, tag.end, state)) {
      if (el.id === ID.targets) {
        for (const t of elements(b, el.payload, el.end, state)) {
          if (t.id === ID.tagTrackUid) targets.push(bytesKey(b, t));
        }
      } else if (el.id === ID.simpleTag) {
        let name = '';
        let value = '';
        for (const t of elements(b, el.payload, el.end, state)) {
          if (t.id === ID.tagName) name = stringOf(b, t).toUpperCase();
          else if (t.id === ID.tagString) value = stringOf(b, t);
        }
        if (name && value) simple.push({ name, value });
      }
    }
    const trackTargets = targets.filter((t) => t !== '0');
    if (trackTargets.length === 0) {
      for (const { name, value } of simple) {
        const key = Object.prototype.hasOwnProperty.call(GLOBAL_TAGS, name)
          ? GLOBAL_TAGS[name]
          : undefined;
        if (key) addTag(collected, key, value);
      }
      continue;
    }
    for (const raw of collected.tracks) {
      if (!raw.uid || !trackTargets.includes(raw.uid)) continue;
      for (const { name, value } of simple) {
        const number = Number(value);
        if (name === 'BPS' && number > 0) raw.track.bitRate = number;
        else if (name === 'NUMBER_OF_FRAMES' && number > 0) raw.track.frameCount = number;
        else if (name === 'NUMBER_OF_BYTES' && number > 0) raw.track.totalBytes = number;
        else if (name === 'DURATION') raw.track.durationSeconds = parseTagDuration(value);
      }
    }
  }
}

type Located = { id: number; offset: number };

/** Reads a whole element at `offset` when it is the one expected and not too large. */
async function fetchElement(
  source: ByteSource,
  offset: number,
  expected: number,
  state: State,
): Promise<{ bytes: Uint8Array; element: Element } | null> {
  const head = await source.read(offset, 12);
  const header = readHeader(head, 0);
  if (!header || header.id !== expected) {
    state.warnings.add('damaged');
    return null;
  }
  if (header.unknown || header.size > MAX_ELEMENT_BYTES) {
    state.warnings.add('limit-reached');
    return null;
  }
  const total = header.headerLength + header.size;
  if (offset + total > source.size) state.warnings.add('truncated');
  const bytes = await source.read(offset, total);
  return {
    bytes,
    element: { id: header.id, payload: header.headerLength, end: Math.min(bytes.length, total) },
  };
}

/** Reads a Matroska or WebM file through `source`, which must start with an EBML header. */
export async function readMatroska(source: ByteSource, signal?: AbortSignal): Promise<MediaInfo> {
  const state: State = { elements: 0, warnings: new Set() };
  const head = await source.read(0, 4096);
  const ebml = readHeader(head, 0);
  if (!ebml || ebml.id !== ID.ebml || ebml.unknown) throw new ToolError(s.damaged);
  let docName = 'matroska';
  let docVersion = 0;
  const ebmlEnd = ebml.headerLength + ebml.size;
  for (const el of elements(head, ebml.headerLength, Math.min(ebmlEnd, head.length), state)) {
    if (el.id === ID.docType) docName = stringOf(head, el) || docName;
    else if (el.id === ID.docTypeVersion) docVersion = uintOf(head, el);
  }

  // The Segment follows the header, perhaps after Void elements.
  let offset = ebmlEnd;
  let segment: { data: number; end: number } | null = null;
  for (let i = 0; i < 16 && offset < source.size; i++) {
    const bytes = await source.read(offset, 12);
    const header = readHeader(bytes, 0);
    if (!header) break;
    const data = offset + header.headerLength;
    if (header.id === ID.segment) {
      const declared = header.unknown ? source.size : data + header.size;
      if (declared > source.size) state.warnings.add('truncated');
      segment = { data, end: Math.min(declared, source.size) };
      break;
    }
    if (header.unknown) break;
    offset = data + header.size;
  }
  if (!segment) throw new ToolError(s.damaged);

  const collected: Collected = {
    timestampScale: 1_000_000,
    duration: null,
    created: null,
    tags: [],
    tracks: [],
    sawInfo: false,
    sawTracks: false,
  };
  const located: Located[] = [];
  let sawTags = false;
  const wanted = new Set<number>([ID.info, ID.tracks, ID.tags]);

  offset = segment.data;
  for (let count = 0; offset < segment.end; count++) {
    signal?.throwIfAborted();
    if (count >= MAX_SEGMENT_CHILDREN) {
      state.warnings.add('limit-reached');
      break;
    }
    const bytes = await source.read(offset, 12);
    const header = readHeader(bytes, 0);
    if (!header) {
      state.warnings.add(offset + 12 > source.size ? 'truncated' : 'damaged');
      break;
    }
    if (header.id === ID.cluster) break;
    if (header.unknown) break;
    if (header.id === ID.seekHead) {
      const found = await fetchElement(source, offset, ID.seekHead, state);
      if (found) {
        for (const seek of elements(found.bytes, found.element.payload, found.element.end, state)) {
          if (seek.id !== ID.seek) continue;
          let id = 0;
          let position = -1;
          for (const el of elements(found.bytes, seek.payload, seek.end, state)) {
            if (el.id === ID.seekId) id = uintOf(found.bytes, el);
            else if (el.id === ID.seekPosition) position = uintOf(found.bytes, el);
          }
          if (wanted.has(id) && position >= 0 && Number.isFinite(position)) {
            located.push({ id, offset: segment.data + position });
          }
        }
      }
    } else if (wanted.has(header.id)) {
      const found = await fetchElement(source, offset, header.id, state);
      if (found) {
        if (header.id === ID.info) readInfo(found.bytes, found.element, collected, state);
        else if (header.id === ID.tracks) readTracks(found.bytes, found.element, collected, state);
        else {
          readTags(found.bytes, found.element, collected, state);
          sawTags = true;
        }
      }
    }
    offset += header.headerLength + header.size;
  }

  // What the walk did not reach, the SeekHead points to (Tags last: they refer to tracks).
  const order = [ID.info, ID.tracks, ID.tags];
  for (const id of order) {
    const done =
      id === ID.info ? collected.sawInfo : id === ID.tracks ? collected.sawTracks : sawTags;
    if (done) continue;
    const place = located.find((l) => l.id === id && l.offset < source.size);
    if (!place) continue;
    signal?.throwIfAborted();
    const found = await fetchElement(source, place.offset, id, state);
    if (!found) continue;
    if (id === ID.info) readInfo(found.bytes, found.element, collected, state);
    else if (id === ID.tracks) readTracks(found.bytes, found.element, collected, state);
    else {
      readTags(found.bytes, found.element, collected, state);
      sawTags = true;
    }
  }

  if (!collected.sawInfo && !collected.sawTracks) throw new ToolError(s.damaged);

  let durationSeconds =
    collected.duration !== null && collected.duration > 0
      ? (collected.duration * collected.timestampScale) / 1e9
      : null;
  const tracks = collected.tracks.map((raw) => raw.track);
  if (durationSeconds === null) {
    const longest = Math.max(0, ...tracks.map((t) => t.durationSeconds ?? 0));
    if (longest > 0) durationSeconds = longest;
    else state.warnings.add('duration-missing');
  }
  for (const track of tracks) {
    if (track.kind === 'video' && track.frameRate === null && track.frameCount) {
      const seconds = track.durationSeconds ?? durationSeconds;
      if (seconds) track.frameRate = track.frameCount / seconds;
    }
  }
  if (tracks.some((t) => t.codec.encrypted)) state.warnings.add('encrypted');

  return {
    container: docName === 'webm' ? 'webm' : 'matroska',
    family: 'matroska',
    brands: null,
    docType: { name: docName, version: docVersion },
    durationSeconds,
    created: collected.created,
    modified: null,
    fragmented: false,
    fileSize: source.size,
    overallBitRate: durationSeconds ? (source.size * 8) / durationSeconds : null,
    tracks,
    tags: collected.tags,
    location: null,
    warnings: [...state.warnings],
  };
}
