/**
 * Reading a file: its facts from the media-container engine, and for MP4/MOV the sample tables
 * and codec descriptions from mp4box. Only the index (`moov`) is read here; samples are read by
 * offset later, as they are needed. Runs anywhere: tests feed it bytes.
 */
import {
  readMediaContainer,
  type ByteSource,
  type MediaInfo,
  type MediaTrack,
} from '@/engines/media-container';
import { ToolError } from '@/lib/errors';
import { audioFamily, videoFamily } from './codecs';
import { matrixFromFixed } from './geometry';
import { s } from './strings';
import {
  averageRate,
  editShown,
  editStart,
  keyframeTimes,
  makeTable,
  type EditEntry,
} from './timeline';
import type {
  AudioTrackFacts,
  ColorSpace,
  SampleTable,
  SourceFacts,
  VideoTrackFacts,
} from './types';

/** A demuxed track: its index, the codec string and the codec's description bytes. */
export type TrackSamples = {
  table: SampleTable;
  codec: string;
  /** avcC/hvcC/av1C payload, AAC AudioSpecificConfig, or an OpusHead. */
  description: Uint8Array | null;
};

export type Demuxed = {
  facts: SourceFacts;
  video: TrackSamples | null;
  audio: TrackSamples | null;
};

/** Header-only reads of the top level stop after this many boxes: a damaged file can be endless. */
const MAX_TOP_LEVEL = 4096;

type LooseBox = { start?: number; size: number; hdr_size?: number; type?: string };
type LooseColr = LooseBox & {
  colour_type?: string;
  colour_primaries?: number;
  transfer_characteristics?: number;
  matrix_coefficients?: number;
  full_range_flag?: number | boolean;
};
type LooseEntry = LooseBox & {
  avcC?: LooseBox;
  hvcC?: LooseBox;
  av1C?: LooseBox;
  vpcC?: LooseBox;
  dOps?: LooseBox;
  colr?: LooseColr;
  colrs?: LooseColr[];
  esds?: LooseBox & {
    esd?: { descs?: { tag?: number; descs?: { tag?: number; data?: ArrayLike<number> }[] }[] };
  };
};
type LooseSample = {
  dts: number;
  cts: number;
  duration: number;
  offset: number;
  size: number;
  is_sync: boolean;
};
type LooseTrak = {
  samples?: LooseSample[];
  edts?: { elst?: { entries?: { segment_duration: number; media_time: number }[] } };
  mdia?: { minf?: { stbl?: { stsd?: { entries?: LooseEntry[] } } } };
};
type LooseTrack = {
  id: number;
  codec: string;
  timescale: number;
  nb_samples: number;
  matrix?: ArrayLike<number>;
  video?: { width: number; height: number };
  audio?: { sample_rate: number; channel_count: number };
};

/** Reads the facts of any file the media-container engine knows, and the tables of an MP4/MOV. */
export async function demux(source: ByteSource, signal?: AbortSignal): Promise<Demuxed> {
  if (source.size === 0) throw new ToolError(s.emptyFile);
  const info = await readMediaContainer(source, { signal });
  signal?.throwIfAborted();
  const base = factsFromInfo(info);
  if (info.family !== 'iso-bmff')
    return { facts: { ...base, notDemuxed: 'not-mp4' }, video: null, audio: null };
  if (info.fragmented) {
    return { facts: { ...base, notDemuxed: 'fragmented' }, video: null, audio: null };
  }
  const read = await readTables(source, signal);
  if (!read) return { facts: { ...base, notDemuxed: 'fragmented' }, video: null, audio: null };
  const { video, audio, matrix } = read;
  const facts: SourceFacts = {
    ...base,
    demuxed: video !== null,
    notDemuxed: video ? null : 'not-mp4',
  };
  if (facts.video && video) {
    facts.video = {
      ...facts.video,
      codec: video.codec || facts.video.codec,
      family: videoFamily(video.codec || facts.video.codec),
      matrix,
      frameRate: averageRate(video.table) ?? facts.video.frameRate,
      keyframes: keyframeTimes(video.table),
      colorSpace: read.colorSpace,
    };
  }
  if (facts.audio && audio) {
    facts.audio = {
      ...facts.audio,
      codec: audio.codec || facts.audio.codec,
      family: audioFamily(audio.codec),
    };
  }
  return { facts, video, audio };
}

function factsFromInfo(info: MediaInfo): SourceFacts {
  const videoTrack = info.tracks.find((t) => t.kind === 'video' && (t.width ?? 0) > 0);
  const audioTrack = info.tracks.find((t) => t.kind === 'audio');
  return {
    container: info.container,
    demuxed: false,
    notDemuxed: null,
    duration: info.durationSeconds,
    size: info.fileSize,
    video: videoTrack ? videoFacts(videoTrack) : null,
    audio: audioTrack ? audioFacts(audioTrack) : null,
  };
}

function videoFacts(track: MediaTrack): VideoTrackFacts {
  const codec = track.codec.string ?? '';
  return {
    codec,
    family: codec ? videoFamily(codec) : familyFromCodecInfo(track.codec.family),
    width: track.width ?? 0,
    height: track.height ?? 0,
    rotation: track.rotation ?? 0,
    mirrored: track.mirrored,
    matrix: null,
    frameRate: track.frameRate,
    bitRate: track.bitRate,
    frameCount: track.frameCount,
    keyframes: [],
    colorSpace: null,
  };
}

function familyFromCodecInfo(family: string | null): VideoTrackFacts['family'] {
  if (family === 'h264') return 'avc';
  if (family === 'hevc' || family === 'av1' || family === 'vp9' || family === 'vp8') return family;
  return 'other';
}

function audioFacts(track: MediaTrack): AudioTrackFacts {
  const codec = track.codec.string ?? '';
  return {
    codec,
    family: codec ? audioFamily(codec) : track.codec.family === 'opus' ? 'opus' : 'other',
    sampleRate: track.sampleRate ?? 48000,
    channels: track.channels ?? 2,
    bitRate: track.bitRate,
  };
}

/** The top-level boxes, by 16-byte header reads; null if the file is fragmented. */
async function topLevel(
  source: ByteSource,
): Promise<{ type: string; start: number; size: number }[] | null> {
  const boxes: { type: string; start: number; size: number }[] = [];
  let pos = 0;
  while (pos + 8 <= source.size && boxes.length < MAX_TOP_LEVEL) {
    const head = await source.read(pos, 16);
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let size = view.getUint32(0);
    const type = String.fromCharCode(head[4] ?? 0, head[5] ?? 0, head[6] ?? 0, head[7] ?? 0);
    if (size === 1 && head.length >= 16) size = Number(view.getBigUint64(8));
    else if (size === 0) size = source.size - pos;
    if (size < 8) break;
    if (type === 'moof') return null;
    boxes.push({ type, start: pos, size: Math.min(size, source.size - pos) });
    pos += size;
  }
  return boxes;
}

async function readTables(
  source: ByteSource,
  signal?: AbortSignal,
): Promise<{
  video: TrackSamples | null;
  audio: TrackSamples | null;
  matrix: number[] | null;
  colorSpace: ColorSpace | null;
} | null> {
  const boxes = await topLevel(source);
  if (!boxes) return null;
  const moovIndex = boxes.findIndex((b) => b.type === 'moov');
  if (moovIndex < 0) throw new ToolError(s.damaged);
  const { createFile, MP4BoxBuffer } = await import('mp4box');
  signal?.throwIfAborted();
  const file = createFile();
  let failed = false;
  file.onError = () => {
    failed = true;
  };
  for (const ref of boxes.slice(0, moovIndex + 1)) {
    const whole = ref.type === 'ftyp' || ref.type === 'moov' || ref.size <= 4096;
    const bytes = await source.read(ref.start, whole ? ref.size : 16);
    signal?.throwIfAborted();
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    file.appendBuffer(MP4BoxBuffer.fromArrayBuffer(buffer as ArrayBuffer, ref.start));
  }
  file.flush();
  const movie = file.getInfo();
  if (failed || !movie.hasMoov) throw new ToolError(s.damaged);
  if (movie.isFragmented) return null;
  const movieTimescale = movie.timescale;
  const videoTrack = (movie.videoTracks as unknown as LooseTrack[]).find((t) => t.nb_samples > 0);
  const audioTrack = (movie.audioTracks as unknown as LooseTrack[]).find((t) => t.nb_samples > 0);
  const trakOf = (track: LooseTrack) => file.getTrackById(track.id) as unknown as LooseTrak;
  const video = videoTrack
    ? await trackSamples(source, trakOf(videoTrack), videoTrack, movieTimescale, 'video')
    : null;
  const audio = audioTrack
    ? await trackSamples(source, trakOf(audioTrack), audioTrack, movieTimescale, 'audio')
    : null;
  const entry = videoTrack ? trakOf(videoTrack).mdia?.minf?.stbl?.stsd?.entries?.[0] : undefined;
  return {
    video,
    audio,
    matrix: videoTrack?.matrix ? matrixFromFixed(videoTrack.matrix) : null,
    colorSpace: entry ? colorSpaceOf(entry) : null,
  };
}

async function trackSamples(
  source: ByteSource,
  trak: LooseTrak,
  track: LooseTrack,
  movieTimescale: number,
  kind: 'video' | 'audio',
): Promise<TrackSamples> {
  const samples = trak.samples ?? [];
  const entries: EditEntry[] = (trak.edts?.elst?.entries ?? []).map((e) => ({
    segmentDuration: e.segment_duration,
    mediaTime: e.media_time,
  }));
  const { mediaStart, delay } = editStart(entries, movieTimescale);
  const table = makeTable({
    timescale: track.timescale,
    dts: samples.map((x) => x.dts),
    cts: samples.map((x) => x.cts),
    duration: samples.map((x) => x.duration),
    sync: samples.map((x) => x.is_sync),
    offset: samples.map((x) => x.offset),
    size: samples.map((x) => x.size),
    mediaStart,
    delay,
    shown: editShown(entries, movieTimescale),
  });
  const entry = trak.mdia?.minf?.stbl?.stsd?.entries?.[0];
  return {
    table,
    codec: track.codec,
    description: entry ? await describe(source, entry, kind) : null,
  };
}

async function payload(source: ByteSource, box: LooseBox | undefined): Promise<Uint8Array | null> {
  if (!box || box.start === undefined) return null;
  const header = box.hdr_size ?? 8;
  if (box.size <= header) return null;
  return source.read(box.start + header, box.size - header);
}

async function describe(
  source: ByteSource,
  entry: LooseEntry,
  kind: 'video' | 'audio',
): Promise<Uint8Array | null> {
  if (kind === 'video')
    return payload(source, entry.avcC ?? entry.hvcC ?? entry.av1C ?? entry.vpcC);
  const specific = entry.esds?.esd?.descs
    ?.find((d) => d.tag === 4)
    ?.descs?.find((d) => d.tag === 5);
  if (specific?.data) return Uint8Array.from(specific.data);
  if (entry.dOps) {
    const dops = await payload(source, entry.dOps);
    return dops ? opusHeadFromDops(dops) : null;
  }
  return null;
}

/**
 * Converts an MP4 Opus box (`dOps`, big-endian, no magic) to the OpusHead that decoders and
 * mp4-muxer take (RFC 7845: magic, version 1, little-endian fields).
 */
export function opusHeadFromDops(dops: Uint8Array): Uint8Array | null {
  if (dops.length < 11) return null;
  const view = new DataView(dops.buffer, dops.byteOffset, dops.byteLength);
  const channels = view.getUint8(1);
  const preSkip = view.getUint16(2);
  const rate = view.getUint32(4);
  const gain = view.getInt16(8);
  const family = view.getUint8(10);
  const table = family === 0 ? new Uint8Array(0) : dops.subarray(11);
  const out = new Uint8Array(19 + table.length);
  const outView = new DataView(out.buffer);
  out.set([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64], 0);
  outView.setUint8(8, 1);
  outView.setUint8(9, channels);
  outView.setUint16(10, preSkip, true);
  outView.setUint32(12, rate, true);
  outView.setInt16(16, gain, true);
  outView.setUint8(18, family);
  out.set(table, 19);
  return out;
}

const PRIMARIES: Record<number, ColorSpace['primaries']> = {
  1: 'bt709',
  5: 'bt470bg',
  6: 'smpte170m',
};
const TRANSFER: Record<number, ColorSpace['transfer']> = {
  1: 'bt709',
  6: 'smpte170m',
  13: 'iec61966-2-1',
};
const MATRIX: Record<number, ColorSpace['matrix']> = {
  0: 'rgb',
  1: 'bt709',
  5: 'bt470bg',
  6: 'smpte170m',
};

/** The colour description of an `nclx` box, in WebCodecs names, keeping only names mp4-muxer writes. */
export function colorSpaceOf(entry: { colr?: LooseColr; colrs?: LooseColr[] }): ColorSpace | null {
  const colr = (entry.colrs ?? (entry.colr ? [entry.colr] : [])).find(
    (c) => c.colour_type === 'nclx',
  );
  if (!colr) return null;
  const primaries = PRIMARIES[colr.colour_primaries ?? -1];
  const transfer = TRANSFER[colr.transfer_characteristics ?? -1];
  const matrix = MATRIX[colr.matrix_coefficients ?? -1];
  if (!primaries || !transfer || !matrix) return null;
  return { primaries, transfer, matrix, fullRange: Boolean(colr.full_range_flag) };
}
