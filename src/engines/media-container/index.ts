/**
 * Media container engine: reads the structure of a video (or audio) file without loading it whole.
 * MP4/MOV/M4V/M4A/3GP (ISO base media) and Matroska/WebM are read in full detail; AVI, MPEG-TS,
 * MPEG-PS and Ogg are recognised by signature only. No library: every reader here is original and
 * works over a `read(offset, length)` function, so it runs on a File in the browser and on byte
 * arrays in tests alike. See README.md.
 */
import { ToolError } from '@/lib/errors';
import { blobSource, bytesSource, fourcc, u32, type ByteSource, type ReadBytes } from './bytes';
import { readIsoBmff, MAX_MOOV_BYTES } from './iso-bmff';
import { readMatroska } from './matroska';
import { parseIso6709 } from './iso6709';
import { s } from './strings';
import type { ContainerKind, MediaInfo, MediaTrack } from './types';

export { blobSource, bytesSource, parseIso6709, MAX_MOOV_BYTES, type ByteSource, type ReadBytes };
export type {
  CodecFamily,
  CodecInfo,
  ContainerFamily,
  ContainerKind,
  GeoLocation,
  MediaInfo,
  MediaTag,
  MediaTrack,
  MediaWarning,
  TagKey,
  TrackKind,
} from './types';

const TOP_LEVEL_BOXES = new Set(['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide', 'pnot', 'uuid']);

/** What kind of container the first bytes of a file announce, or null if none this engine knows. */
export function sniffContainer(
  head: Uint8Array,
): { kind: ContainerKind; detailed: boolean } | null {
  if (head.length >= 8 && TOP_LEVEL_BOXES.has(fourcc(head, 4))) {
    const size = u32(head, 0);
    if (size === 0 || size === 1 || size >= 8) return { kind: 'mp4', detailed: true };
  }
  if (head.length >= 4 && u32(head, 0) === 0x1a45dfa3) return { kind: 'matroska', detailed: true };
  if (head.length >= 12 && fourcc(head, 0) === 'RIFF' && fourcc(head, 8).startsWith('AVI')) {
    return { kind: 'avi', detailed: false };
  }
  if (head.length >= 4 && u32(head, 0) === 0x000001ba) return { kind: 'mpeg-ps', detailed: false };
  if (head.length >= 4 && fourcc(head, 0) === 'OggS') return { kind: 'ogg', detailed: false };
  if (isTransportStream(head)) return { kind: 'mpeg-ts', detailed: false };
  return null;
}

/** MPEG-TS: a 0x47 sync byte every 188 bytes (or every 192, with the 4-byte M2TS prefix). */
function isTransportStream(head: Uint8Array): boolean {
  for (const [first, step] of [
    [0, 188],
    [4, 192],
  ] as const) {
    let syncs = 0;
    let steady = true;
    for (let at = first; at < head.length && syncs < 5; at += step) {
      if (head[at] !== 0x47) {
        steady = false;
        break;
      }
      syncs++;
    }
    if (steady && syncs >= 2) return true;
  }
  return false;
}

function signatureOnly(kind: ContainerKind, size: number): MediaInfo {
  return {
    container: kind,
    family: 'signature-only',
    brands: null,
    docType: null,
    durationSeconds: null,
    created: null,
    modified: null,
    fragmented: false,
    fileSize: size,
    overallBitRate: null,
    tracks: [],
    tags: [],
    location: null,
    warnings: [],
  };
}

/**
 * Reads a container's structure: duration, tracks and their codecs, tags and location. Reads only
 * the ranges it needs. Throws `ToolError` for an empty, unknown or unreadable file.
 */
export async function readMediaContainer(
  source: ByteSource,
  options: { signal?: AbortSignal } = {},
): Promise<MediaInfo> {
  if (source.size === 0) throw new ToolError(s.empty);
  const head = await source.read(0, 1024);
  options.signal?.throwIfAborted();
  const sniffed = sniffContainer(head);
  if (!sniffed) throw new ToolError(s.unsupported);
  if (!sniffed.detailed) return signatureOnly(sniffed.kind, source.size);
  if (sniffed.kind === 'matroska') return readMatroska(source, options.signal);
  return readIsoBmff(source, options.signal);
}

/** Reads a File or Blob; see `readMediaContainer`. */
export function readMediaFile(blob: Blob, options: { signal?: AbortSignal } = {}) {
  return readMediaContainer(blobSource(blob), options);
}

/** The size a video track is shown at: display size (or coded size), rotation applied. */
export function presentedSize(track: MediaTrack): { width: number; height: number } | null {
  const width = track.displayWidth ?? track.width;
  const height = track.displayHeight ?? track.height;
  if (!width || !height) return null;
  return track.rotation === 90 || track.rotation === 270
    ? { width: height, height: width }
    : { width, height };
}

/**
 * The MIME type with codecs that a browser's `canPlayType` or `MediaSource.isTypeSupported` can
 * judge (`video/mp4; codecs="avc1.640028, mp4a.40.2"`). Null when the container has no standard
 * playback type or any video or audio track has no codec string: an answer about only some of
 * the tracks would be about a different file.
 */
export function playbackType(info: MediaInfo): string | null {
  const base: Partial<Record<ContainerKind, string>> = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mov: 'video/quicktime',
    m4a: 'audio/mp4',
    '3gp': 'video/3gpp',
    webm: 'video/webm',
    matroska: 'video/x-matroska',
  };
  const type = base[info.container];
  if (!type) return null;
  // WebM's VP9 usually carries no configuration to build vp09.… from; `vp9` is the name WebM
  // playback types use for it.
  const codecs = info.tracks
    .filter((t) => t.kind === 'video' || t.kind === 'audio')
    .map((t) => t.codec.string ?? (t.codec.family === 'vp9' ? 'vp9' : null));
  if (codecs.length === 0 || codecs.some((c) => !c)) return null;
  return `${type}; codecs="${[...new Set(codecs)].join(', ')}"`;
}
