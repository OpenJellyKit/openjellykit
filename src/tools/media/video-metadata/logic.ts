import {
  presentedSize,
  type CodecFamily,
  type CodecInfo,
  type ContainerKind,
  type MediaInfo,
  type MediaTrack,
  type MediaWarning,
  type TagKey,
  type TrackKind,
} from '@/engines/media-container';
import { formatBytes, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection, ReadoutStat } from '@/lib/readout';
import { s } from './strings';

export type FileFacts = { name: string; size: number };

/** What the browser itself said about the file: a separate fact from the file's structure. */
export type BrowserReport = {
  /** From a `<video>` element given the file: it loaded the metadata, refused, or never said. */
  playback:
    | { status: 'plays'; durationSeconds: number | null; width: number; height: number }
    | { status: 'refused' }
    | { status: 'no-answer' }
    | { status: 'unavailable' };
  /** `canPlayType` for the container type with the codec strings read from the file. */
  codecSupport: 'probably' | 'maybe' | 'no' | null;
};

const CONTAINER_NAMES: Record<ContainerKind, string> = {
  mp4: s.containerMp4,
  mov: s.containerMov,
  m4v: s.containerM4v,
  m4a: s.containerM4a,
  '3gp': s.container3gp,
  webm: s.containerWebm,
  matroska: s.containerMatroska,
  avi: s.containerAvi,
  'mpeg-ts': s.containerTs,
  'mpeg-ps': s.containerPs,
  ogg: s.containerOgg,
};

const CODEC_NAMES: Record<CodecFamily, string> = {
  h264: s.codecH264,
  hevc: s.codecHevc,
  av1: s.codecAv1,
  vp8: s.codecVp8,
  vp9: s.codecVp9,
  mpeg4: s.codecMpeg4,
  mpeg2: s.codecMpeg2,
  mpeg1: s.codecMpeg1,
  h263: s.codecH263,
  prores: s.codecProres,
  mjpeg: s.codecMjpeg,
  theora: s.codecTheora,
  'dolby-vision': s.codecDolbyVision,
  aac: s.codecAac,
  mp3: s.codecMp3,
  mp2: s.codecMp2,
  opus: s.codecOpus,
  vorbis: s.codecVorbis,
  flac: s.codecFlac,
  alac: s.codecAlac,
  ac3: s.codecAc3,
  eac3: s.codecEac3,
  dts: s.codecDts,
  truehd: s.codecTruehd,
  pcm: s.codecPcm,
  amr: s.codecAmr,
  'timed-text': s.codecTimedText,
  webvtt: s.codecWebvtt,
  ttml: s.codecTtml,
  srt: s.codecSrt,
  ass: s.codecAss,
  cea608: s.codecCea608,
  vobsub: s.codecVobsub,
  pgs: s.codecPgs,
};

const AVC_PROFILES: Record<number, string> = {
  66: s.avcBaseline,
  77: s.avcMain,
  88: s.avcExtended,
  100: s.avcHigh,
  110: s.avcHigh10,
  122: s.avcHigh422,
  244: s.avcHigh444,
};

const HEVC_PROFILES: Record<number, string> = {
  1: s.hevcMain,
  2: s.hevcMain10,
  3: s.hevcMainStill,
  4: s.hevcRange,
};

const AV1_PROFILES: Record<number, string> = {
  0: s.av1Main,
  1: s.av1High,
  2: s.av1Professional,
};

const AAC_TYPES: Record<number, string> = {
  1: s.aacMain,
  2: s.aacLc,
  3: s.aacSsr,
  4: s.aacLtp,
  5: s.aacHe,
  29: s.aacHe2,
  23: s.aacLd,
  39: s.aacEld,
  42: s.aacUsac,
};

const TAG_LABELS: Record<TagKey, string> = {
  title: s.tagTitle,
  artist: s.tagArtist,
  album: s.tagAlbum,
  comment: s.tagComment,
  description: s.tagDescription,
  date: s.tagDate,
  encoder: s.tagEncoder,
  copyright: s.tagCopyright,
  author: s.tagAuthor,
  make: s.tagMake,
  model: s.tagModel,
  software: s.tagSoftware,
  creationDate: s.tagCreationDate,
  muxingApp: s.tagMuxingApp,
  writingApp: s.tagWritingApp,
};

const KIND_LABELS: Record<TrackKind, string> = {
  video: s.kindVideo,
  audio: s.kindAudio,
  subtitle: s.kindSubtitle,
  other: s.kindOther,
};

const WARNINGS: Record<MediaWarning, string> = {
  fragmented: s.warnFragmented,
  truncated: s.warnTruncated,
  'duration-missing': s.warnDurationMissing,
  encrypted: s.warnEncrypted,
  damaged: s.warnDamaged,
  'limit-reached': s.warnLimit,
};

function lookup<T>(table: Record<number, T>, key: number | null): T | undefined {
  return key !== null && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

export function containerName(kind: ContainerKind): string {
  return CONTAINER_NAMES[kind];
}

/** `h:mm:ss.mmm`, or `m:ss.mmm` under an hour. Rounded to the millisecond. */
export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return s.notRecorded;
  const totalMs = Math.round(seconds * 1000);
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  const sec = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const min = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  const pad = (n: number, width = 2) => String(n).padStart(width, '0');
  const tail = `${pad(sec)}.${pad(ms, 3)}`;
  return hours > 0 ? `${hours}:${pad(min)}:${tail}` : `${totalMinutes}:${tail}`;
}

export function formatBitRate(bitsPerSecond: number): string {
  if (bitsPerSecond >= 1_000_000) return s.megabits(formatNumber(bitsPerSecond / 1_000_000, 2));
  if (bitsPerSecond >= 1_000) return s.kilobits(formatNumber(bitsPerSecond / 1_000, 0));
  return s.bitsPerSecond(formatNumber(bitsPerSecond, 0));
}

export function formatFrameRate(fps: number): string {
  return s.fps(formatNumber(fps, 3));
}

export function formatSampleRate(hz: number): string {
  return s.kilohertz(formatNumber(hz / 1000, 3));
}

export function channelLayout(channels: number): string {
  if (channels === 1) return s.mono;
  if (channels === 2) return s.stereo;
  if (channels === 6) return s.surround51;
  if (channels === 8) return s.surround71;
  return s.channelCount(channels);
}

/** An ISO time as `YYYY-MM-DD HH:MM:SS UTC`, the same in every browser and time zone. */
export function formatUtc(iso: string): string {
  const match = /^(\d{4,}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(iso);
  return match ? s.utc(match[1] ?? '', match[2] ?? '') : iso;
}

export function formatCoordinate(value: number): string {
  return value.toFixed(6);
}

/** The codec in plain words, with its profile and level where the file gives them. */
export function codecLabel(codec: CodecInfo): string {
  if (!codec.family) return codec.id ? s.unknownCodec(codec.id) : s.noCodecId;
  const name = CODEC_NAMES[codec.family];
  const { profile, level } = codec;
  switch (codec.family) {
    case 'h264': {
      const named = lookup(AVC_PROFILES, profile);
      if (!named) return name;
      return level
        ? s.codecProfileLevel(name, named, formatNumber(level / 10, 1))
        : s.codecProfile(name, named);
    }
    case 'hevc': {
      const named = lookup(HEVC_PROFILES, profile);
      if (!named) return name;
      return level
        ? s.codecProfileLevel(name, named, formatNumber(level / 30, 1))
        : s.codecProfile(name, named);
    }
    case 'av1': {
      const named = lookup(AV1_PROFILES, profile);
      if (!named) return name;
      const levelText = level !== null && level < 24 ? `${2 + (level >> 2)}.${level & 3}` : null;
      return levelText ? s.codecProfileLevel(name, named, levelText) : s.codecProfile(name, named);
    }
    case 'vp9':
      return profile !== null ? s.codecNumberedProfile(name, profile) : name;
    case 'aac':
      return lookup(AAC_TYPES, profile) ?? name;
    default:
      return name;
  }
}

function audioLabel(track: MediaTrack): string {
  const codec = codecLabel(track.codec);
  const channels = track.channels ? channelLayout(track.channels) : null;
  if (channels && track.sampleRate) {
    return s.audioSummary(codec, channels, formatSampleRate(track.sampleRate));
  }
  return channels ? s.audioSummaryShort(codec, channels) : codec;
}

function listOf(labels: string[]): string {
  if (labels.length <= 2) return labels.join(s.listJoin);
  return s.andMore(labels[0] ?? '', labels.length - 1);
}

function sizeText(width: number, height: number): string {
  return s.pixels(width, height);
}

function locationText(info: MediaInfo): string | null {
  const place = info.location;
  if (!place) return null;
  const lat = formatCoordinate(place.latitude);
  const lon = formatCoordinate(place.longitude);
  return place.altitude !== null && Number.isFinite(place.altitude)
    ? s.coordinatesWithAltitude(lat, lon, formatNumber(place.altitude, 1))
    : s.coordinates(lat, lon);
}

function trackRows(track: MediaTrack): ReadoutRow[] {
  const rows: ReadoutRow[] = [];
  const add = (
    label: string,
    value: string | null | undefined,
    extra: Partial<ReadoutRow> = {},
  ) => {
    if (value) rows.push({ label, value, ...extra });
  };
  add(s.codec, codecLabel(track.codec));
  add(s.codecString, track.codec.string, { mono: true, copy: true, hint: s.codecStringHint });
  add(s.codecId, track.codec.id, { mono: true });
  if (track.durationSeconds !== null)
    add(s.duration, formatClock(track.durationSeconds), { mono: true });
  if (track.width && track.height)
    add(s.codedSize, sizeText(track.width, track.height), { mono: true });
  if (
    track.displayWidth &&
    track.displayHeight &&
    (track.displayWidth !== track.width || track.displayHeight !== track.height)
  ) {
    add(s.displaySize, sizeText(track.displayWidth, track.displayHeight), { mono: true });
  }
  if (track.rotation) add(s.rotation, s.degrees(track.rotation));
  if (track.mirrored) add(s.mirrored, s.yes);
  if (track.hdr) add(s.hdr, track.hdr === 'pq' ? s.hdrPq : s.hdrHlg);
  if (track.frameCount) add(s.frames, formatNumber(track.frameCount, 0), { mono: true });
  if (track.frameRate) add(s.frameRate, formatFrameRate(track.frameRate), { mono: true });
  if (track.bitRate) add(s.bitRate, formatBitRate(track.bitRate), { mono: true });
  if (track.totalBytes) add(s.dataSize, formatBytes(track.totalBytes), { mono: true });
  if (track.channels) add(s.channels, channelLayout(track.channels));
  if (track.sampleRate) add(s.sampleRate, formatSampleRate(track.sampleRate), { mono: true });
  if (track.bitDepth) add(s.bitDepth, s.bits(track.bitDepth));
  add(s.language, track.language, { mono: true });
  add(s.name, track.name);
  if (track.isDefault !== null) add(s.isDefault, track.isDefault ? s.yes : s.no);
  if (track.codec.encrypted) add(s.encrypted, s.encryptedYes, { tone: 'warn' });
  if (track.id !== null) add(s.trackId, String(track.id), { mono: true });
  return rows;
}

function browserRows(browser: BrowserReport): ReadoutRow[] {
  const rows: ReadoutRow[] = [];
  const { playback } = browser;
  if (playback.status === 'unavailable') return rows;
  if (playback.status === 'plays') {
    const audioOnly = playback.width === 0 || playback.height === 0;
    rows.push({
      label: s.browserPlays,
      value: audioOnly ? s.browserPlaysAudioOnly : s.browserPlaysYes,
      tone: audioOnly ? 'warn' : 'ok',
    });
    if (playback.durationSeconds !== null) {
      rows.push({
        label: s.browserDuration,
        value: formatClock(playback.durationSeconds),
        mono: true,
      });
    }
    if (!audioOnly) {
      rows.push({
        label: s.browserSize,
        value: sizeText(playback.width, playback.height),
        mono: true,
      });
    }
  } else {
    rows.push({
      label: s.browserPlays,
      value: playback.status === 'refused' ? s.browserPlaysNo : s.browserNoAnswer,
      tone: playback.status === 'refused' ? 'warn' : 'neutral',
    });
  }
  if (browser.codecSupport) {
    const answers = {
      probably: s.browserCodecsProbably,
      maybe: s.browserCodecsMaybe,
      no: s.browserCodecsNo,
    };
    rows.push({
      label: s.browserCodecs,
      value: answers[browser.codecSupport],
      tone: browser.codecSupport === 'no' ? 'warn' : 'neutral',
    });
  }
  return rows;
}

/** The whole report as plain text: one line per row, a heading per section. */
export function readoutToText(readout: Readout, heading: string): string {
  const lines: string[] = [heading];
  if (readout.summary) lines.push(readout.summary.text);
  for (const section of readout.sections) {
    if (section.kind === 'stats') {
      lines.push('');
      for (const stat of section.stats) lines.push(s.textRow(stat.label, stat.value));
    } else if (section.kind === 'rows') {
      lines.push('');
      if (section.title) lines.push(s.textSection(section.title));
      for (const row of section.rows) lines.push(s.textRow(row.label, row.value));
    } else if (section.kind === 'note') {
      lines.push('', section.text);
    }
  }
  return lines.join('\n');
}

/** The facts as JSON: the engine's own fields, plus the file name and what the browser said. */
export function toJson(info: MediaInfo, file: FileFacts, browser: BrowserReport | null): string {
  return JSON.stringify({ file: { name: file.name, size: file.size }, ...info, browser }, null, 2);
}

/** Builds the report: the summary first, then every track, the tags, and what the browser says. */
export function buildReadout(
  info: MediaInfo,
  file: FileFacts,
  browser: BrowserReport | null,
): Readout {
  const container = containerName(info.container);
  const videos = info.tracks.filter((t) => t.kind === 'video');
  const audios = info.tracks.filter((t) => t.kind === 'audio');
  const mainVideo = videos[0] ?? null;
  const sections: ReadoutSection[] = [];

  const summary =
    info.family === 'signature-only'
      ? { tone: 'info' as const, text: s.summarySignature(container) }
      : info.location
        ? { tone: 'warn' as const, text: s.summaryLocation }
        : { tone: 'ok' as const, text: s.summaryTracks(container, videos.length, audios.length) };

  if (info.family !== 'signature-only') {
    const stats: ReadoutStat[] = [];
    stats.push({
      label: s.duration,
      value: info.durationSeconds !== null ? formatClock(info.durationSeconds) : s.notRecorded,
    });
    const shown = mainVideo ? presentedSize(mainVideo) : null;
    if (shown && mainVideo) {
      const storedWidth = mainVideo.width ?? shown.width;
      const storedHeight = mainVideo.height ?? shown.height;
      const hint = mainVideo.rotation
        ? s.rotatedHint(mainVideo.rotation, storedWidth, storedHeight)
        : storedWidth !== shown.width || storedHeight !== shown.height
          ? s.storedHint(storedWidth, storedHeight)
          : undefined;
      stats.push({ label: s.resolution, value: sizeText(shown.width, shown.height), hint });
    }
    if (mainVideo?.frameRate) {
      stats.push({
        label: s.frameRate,
        value: formatFrameRate(mainVideo.frameRate),
        hint: s.variableHint,
      });
    }
    if (info.overallBitRate) {
      stats.push({
        label: s.bitRate,
        value: formatBitRate(info.overallBitRate),
        hint: s.overallHint,
      });
    }
    sections.push({ kind: 'stats', stats });
  }

  const overview: ReadoutRow[] = [];
  const containerHint = info.brands
    ? s.brandsHint(
        info.brands.major.trim(),
        info.brands.compatible
          .map((b) => b.trim())
          .filter(Boolean)
          .join(s.listJoin) || s.none,
      )
    : info.docType
      ? s.docTypeHint(info.docType.name, info.docType.version)
      : undefined;
  overview.push({ label: s.container, value: container, hint: containerHint });
  if (videos.length)
    overview.push({ label: s.video, value: listOf(videos.map((t) => codecLabel(t.codec))) });
  if (audios.length) overview.push({ label: s.audio, value: listOf(audios.map(audioLabel)) });
  overview.push({
    label: s.fileSize,
    value: s.bytesExact(formatBytes(file.size), formatNumber(file.size, 0)),
    mono: true,
  });
  if (info.created) overview.push({ label: s.created, value: formatUtc(info.created), mono: true });
  if (info.modified && info.modified !== info.created) {
    overview.push({ label: s.modified, value: formatUtc(info.modified), mono: true });
  }
  const place = locationText(info);
  if (place) {
    overview.push({
      label: s.location,
      value: place,
      mono: true,
      copy: true,
      tone: 'danger',
      hint: s.locationHint,
    });
  }
  if (info.fragmented) overview.push({ label: s.fragmented, value: s.yes });
  sections.push({ kind: 'rows', title: s.overview, rows: overview });

  info.tracks.forEach((track, index) => {
    const rows = trackRows(track);
    if (rows.length) {
      sections.push({
        kind: 'rows',
        title: s.trackTitle(index + 1, KIND_LABELS[track.kind]),
        rows,
      });
    }
  });

  if (info.tags.length) {
    sections.push({
      kind: 'rows',
      title: s.tags,
      rows: info.tags.map((tag) => ({ label: TAG_LABELS[tag.key], value: tag.value })),
    });
  }

  for (const warning of info.warnings) {
    sections.push({
      kind: 'note',
      tone: warning === 'encrypted' ? 'warn' : 'info',
      text: WARNINGS[warning],
    });
  }
  if (info.family === 'signature-only') {
    sections.push({ kind: 'note', tone: 'info', text: s.signatureOnly(container) });
  }

  if (browser) {
    const rows = browserRows(browser);
    if (rows.length) {
      sections.push({ kind: 'rows', title: s.browser, rows });
      sections.push({ kind: 'note', tone: 'neutral', text: s.browserNote });
    } else {
      sections.push({ kind: 'note', tone: 'neutral', text: s.browserUnavailable });
    }
  }

  const readout: Readout = { summary, sections };
  sections.push({
    kind: 'code',
    title: s.asText,
    text: readoutToText(readout, file.name),
    wrap: true,
  });
  sections.push({ kind: 'code', title: s.asJson, text: toJson(info, file, browser) });
  return readout;
}
