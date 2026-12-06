import { waveformPeaks, type Peaks } from '@/engines/audio-analysis';
import { gainToDb } from '@/engines/audio-buffer';
import { formatBytes, formatDuration, formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { ContainerInfo, TagId } from './container';
import { s } from './strings';

export { readContainer, type ContainerInfo } from './container';
export { blobSource, memorySource } from './bytes';

export const WAVE_BUCKETS = 600;
export const WAVE_SIZE = { width: 600, height: 120 } as const;
// The largest 16-bit sample is 32767/32768 of full scale; count it as full scale.
const FULL_SCALE = 32_767 / 32_768;

export type Levels = {
  sampleRate: number;
  channels: number;
  seconds: number;
  /** Highest absolute sample, 0 to 1 (or beyond, for float files). */
  peak: number;
  rms: number;
  /** Samples at or beyond full scale, over all channels. */
  fullScale: number;
  peaks: Peaks;
};

/** Measures decoded audio: levels and a waveform. Runs in the tool's worker. */
export function measureLevels(audio: { sampleRate: number; channels: Float32Array[] }): Levels {
  let peak = 0;
  let sum = 0;
  let count = 0;
  let fullScale = 0;
  for (const channel of audio.channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const value = Math.abs(channel[index] ?? 0);
      if (value > peak) peak = value;
      if (value >= FULL_SCALE) fullScale += 1;
      sum += value * value;
    }
    count += channel.length;
  }
  const frames = audio.channels[0]?.length ?? 0;
  return {
    sampleRate: audio.sampleRate,
    channels: audio.channels.length,
    seconds: frames / audio.sampleRate,
    peak,
    rms: count > 0 ? Math.sqrt(sum / count) : 0,
    fullScale,
    peaks: waveformPeaks(audio.channels, WAVE_BUCKETS),
  };
}

/** An SVG path outlining the waveform: along the highs, back along the lows. */
export function waveformPath(peaks: Peaks, width: number, height: number): string {
  const count = peaks.max.length;
  if (count === 0) return '';
  const half = height / 2;
  const y = (value: number) =>
    Math.round((half - Math.max(-1, Math.min(1, value)) * half) * 10) / 10;
  const x = (index: number) => Math.round(((index + 0.5) * width * 10) / count) / 10;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const high = y(peaks.max[index] ?? 0);
    const low = y(peaks.min[index] ?? 0);
    // Keep at least a hairline so that silence still shows.
    const gap = low - high < 1 ? (1 - (low - high)) / 2 : 0;
    top.push(code`${x(index)},${Math.round((high - gap) * 10) / 10}`);
    bottom.push(code`${x(index)},${Math.round((low + gap) * 10) / 10}`);
  }
  return code`M${top.join('L')}L${bottom.reverse().join('L')}Z`;
}

const TAG_LABELS: Record<TagId, string> = {
  title: s.title,
  artist: s.artist,
  album: s.album,
  albumArtist: s.albumArtist,
  date: s.date,
  genre: s.genre,
  track: s.track,
  disc: s.disc,
  composer: s.composer,
  comment: s.comment,
  encoder: s.encoderTag,
  copyright: s.copyright,
};

export function formatLabel(info: ContainerInfo): string {
  switch (info.format) {
    case 'mp3':
      return s.formatMp3;
    case 'wav':
      return info.variant === 'RF64' ? s.formatRf64 : s.formatWav;
    case 'aiff':
      return info.variant === 'AIFC' ? s.formatAifc : s.formatAiff;
    case 'flac':
      return s.formatFlac;
    case 'ogg':
      return s.formatOgg;
    case 'mp4':
      return info.variant ? s.formatMp4Brand(info.variant) : s.formatMp4;
    case 'aac':
      return s.formatAac;
    case 'matroska':
      return info.variant === 'webm' ? s.formatWebm : s.formatMatroska;
    case 'unknown':
      return s.formatUnknown;
  }
}

const channelsText = (count: number) =>
  count === 1 ? s.mono : count === 2 ? s.stereo : s.channelCount(count);

const dbText = (gain: number) => (gain > 0 ? s.dbfs(formatNumber(gainToDb(gain), 1)) : s.silent);

const pictureType = (mime: string) => mime.replace(/^image\//, '').toUpperCase();

/**
 * The readout: the container's own description first, the levels measured
 * from the decoded audio after. Either may be missing: a format this tool
 * does not parse can still decode, and a format the browser cannot decode
 * still has headers.
 */
export function inspectorReadout(
  fileSize: number,
  info: ContainerInfo,
  levels: Levels | null,
  decodeFailed: boolean,
): Readout {
  const seconds = info.duration ?? levels?.seconds;
  const rate = info.sampleRate ?? levels?.sampleRate;
  const channels = info.channels ?? levels?.channels;
  const format = formatLabel(info);
  const length = seconds === undefined ? '–' : formatDuration(seconds);

  let summary: Readout['summary'];
  if (info.format === 'unknown' && !levels) {
    summary = {
      tone: decodeFailed ? 'danger' : 'neutral',
      text: decodeFailed ? s.unreadable : s.unknownSummary,
    };
  } else {
    summary = {
      tone: 'ok',
      text: info.codec ? s.summaryCodec(format, info.codec, length) : s.summary(format, length),
    };
  }

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.duration,
          value: length,
          ...(seconds === undefined ? {} : { hint: s.seconds(formatNumber(seconds, 3)) }),
        },
        { label: s.sampleRate, value: rate ? s.hertz(formatNumber(rate, 0)) : '–' },
        { label: s.channels, value: channels ? channelsText(channels) : '–' },
        {
          label: s.bitrate,
          value: info.bitrate ? s.kbps(formatNumber(info.bitrate / 1000, 0)) : '–',
        },
      ],
    },
  ];

  const file: ReadoutRow[] = [{ label: s.container, value: format }];
  if (info.codec) file.push({ label: s.codec, value: info.codec });
  if (info.bitsPerSample) {
    file.push({
      label: s.bitDepth,
      value:
        info.sampleKind === 'float' ? s.bitsFloat(info.bitsPerSample) : s.bits(info.bitsPerSample),
    });
  }
  if (info.bitrateMode) {
    file.push({
      label: s.bitrateMode,
      value: info.bitrateMode === 'constant' ? s.constant : s.variable,
    });
  }
  if (info.encoder) file.push({ label: s.encoder, value: info.encoder });
  file.push({ label: s.fileSize, value: formatBytes(fileSize) });
  if (info.pictures.length > 0) {
    file.push({
      label: s.pictures,
      value: info.pictures
        .map((picture) => s.picture(pictureType(picture.mime), formatBytes(picture.bytes)))
        .join('; '),
    });
  }
  sections.push({ kind: 'rows', title: s.fileSection, rows: file });

  if (info.tags.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.tagsSection,
      rows: info.tags.map((tag) => ({
        label: tag.id ? TAG_LABELS[tag.id] : tag.name,
        value: tag.value,
        copy: true,
      })),
    });
  } else if (info.format !== 'unknown') {
    sections.push({ kind: 'note', tone: 'neutral', text: s.noTags });
  }

  if (levels) {
    const rows: ReadoutRow[] = [
      { label: s.peak, value: dbText(levels.peak) },
      { label: s.rms, value: dbText(levels.rms) },
      {
        label: s.fullScale,
        value: formatNumber(levels.fullScale, 0),
        ...(levels.fullScale > 0 ? { tone: 'warn' as const, hint: s.fullScaleHint } : {}),
      },
    ];
    sections.push({ kind: 'rows', title: s.levelsSection, rows });
    if (info.sampleRate && Math.round(info.sampleRate) !== levels.sampleRate) {
      sections.push({
        kind: 'note',
        tone: 'info',
        text: s.resampled(formatNumber(levels.sampleRate, 0)),
      });
    }
  } else if (decodeFailed && info.format !== 'unknown') {
    sections.push({ kind: 'note', tone: 'warn', text: s.decodeFailed });
  }
  return { summary, sections };
}
