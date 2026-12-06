import {
  audioBitrate,
  estimateBytes,
  frameCount,
  videoBitrate,
  type Quality,
} from '@/engines/video-render';
import { ToolError } from '@/lib/errors';
import { extensionOf } from '@/lib/files';
import { formatBytes, formatDuration, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** The longest clip taken: its sound and the video are held in memory, on a phone too. */
export const MAX_SECONDS = 5 * 60;
/** Waveform levels measured per second of sound. */
export const LEVELS_PER_SECOND = 30;
/** Seconds of sound the moving waveform spans, half before the moment heard and half after. */
export const MOVING_WINDOW_SECONDS = 6;

export const SIZES: Record<Options['size'], { width: number; height: number }> = {
  'square-1080': { width: 1080, height: 1080 },
  'portrait-1080': { width: 1080, height: 1920 },
  'landscape-1080': { width: 1920, height: 1080 },
  'landscape-720': { width: 1280, height: 720 },
};

const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'jfif',
  'png',
  'webp',
  'gif',
  'avif',
  'bmp',
  'heic',
  'heif',
  'tif',
  'tiff',
]);

/** Whether a dropped file is the cover rather than the sound (by type, else by extension). */
export function isImageFile(file: { name: string; type: string }): boolean {
  if (file.type.startsWith('image/')) return true;
  if (file.type) return false;
  return IMAGE_EXTENSIONS.has(extensionOf(file.name));
}

/** The sound and the cover among dropped files: the last of each; `extra` if more came. */
export function splitInputs<T extends { name: string; type: string }>(
  files: readonly T[],
): { audio: T | null; cover: T | null; extra: boolean } {
  const images = files.filter(isImageFile);
  const sounds = files.filter((file) => !isImageFile(file));
  return {
    audio: sounds.at(-1) ?? null,
    cover: images.at(-1) ?? null,
    extra: images.length > 1 || sounds.length > 1,
  };
}

/* ---------------------------------------------------------------- Timed captions (SRT, WebVTT) */

export type Cue = { start: number; end: number; text: string };

const TIME = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?$/;

/** "01:02:03,500", "02:03.5" or "1:02:03.25" as seconds; null for anything else. */
export function parseCueTime(text: string): number | null {
  const match = TIME.exec(text.trim());
  if (!match) return null;
  const [, hours = '0', minutes = '0', seconds = '0', fraction = '0'] = match;
  if (Number(minutes) > 59 && match[1] !== undefined) return null;
  if (Number(seconds) > 59) return null;
  return (
    Number(hours) * 3600 +
    Number(minutes) * 60 +
    Number(seconds) +
    Number(fraction.padEnd(3, '0')) / 1000
  );
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lrm: '',
  rlm: '',
};

/** Caption text as shown: tags and styling codes removed, entities read, blank lines gone. */
export function cleanCueText(lines: readonly string[]): string {
  return lines
    .map((line) =>
      line
        .replace(/<[^>\n]*>/g, '')
        .replace(/\{\\[^}\n]*\}/g, '')
        .replace(/&(#\d{1,6}|[a-z]{2,6});/gi, (whole: string, name: string) => {
          if (name.startsWith('#')) {
            const value = Number(name.slice(1));
            return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : whole;
          }
          return ENTITIES[name.toLowerCase()] ?? whole;
        })
        .trim(),
    )
    .filter((line) => line.length > 0)
    .join('\n');
}

/**
 * Reads pasted SRT or WebVTT: blocks separated by blank lines, each a time range (after an
 * optional number or name) and its text. WebVTT's header, notes, styles and regions are skipped,
 * and cue settings after the end time are ignored. Throws the person's words, with the line, for
 * a time range that cannot be read, one that ends before it starts, or text with no time range.
 * Returns the cues by start time; empty text gives none.
 */
export function parseCaptions(input: string): Cue[] {
  const lines = input.replace(/^﻿/, '').split(/\r\n|\r|\n/);
  const cues: Cue[] = [];
  let i = 0;
  const blank = (line: string | undefined) => line === undefined || line.trim() === '';
  if ((lines[0] ?? '').trim().startsWith('WEBVTT')) {
    while (i < lines.length && !blank(lines[i])) i += 1;
  }
  while (i < lines.length) {
    while (i < lines.length && blank(lines[i])) i += 1;
    if (i >= lines.length) break;
    const first = i;
    const block: string[] = [];
    while (i < lines.length && !blank(lines[i])) {
      block.push(lines[i] as string);
      i += 1;
    }
    const head = (block[0] ?? '').trim();
    if (/^(NOTE|STYLE|REGION)(\s|$)/.test(head)) continue;
    const at = (block[0] ?? '').includes('-->') ? 0 : (block[1] ?? '').includes('-->') ? 1 : -1;
    if (at < 0) throw new ToolError(s.noTimeLine(first + 1));
    const line = block[at] as string;
    const lineNumber = first + at + 1;
    const [left = '', right = ''] = line.split('-->');
    const start = parseCueTime(left);
    const end = parseCueTime(right.trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null) {
      throw new ToolError(s.badTime(lineNumber, line.trim().slice(0, 80)));
    }
    if (end <= start) throw new ToolError(s.endBeforeStart(lineNumber));
    const text = cleanCueText(block.slice(at + 1));
    if (text) cues.push({ start, end, text });
  }
  if (cues.length === 0 && input.trim() !== '') throw new ToolError(s.noCues);
  return cues
    .map((cue, index) => ({ cue, index }))
    .sort((a, b) => a.cue.start - b.cue.start || a.index - b.index)
    .map(({ cue }) => cue);
}

/**
 * The caption text at `time` from cues sorted by start: every cue that has started and not ended,
 * in order, one per line; null between captions. Found by binary search, so a frame costs the
 * same with ten cues or ten thousand.
 */
export function captionTrack(cues: readonly Cue[]): (time: number) => string | null {
  const longest = cues.reduce((most, cue) => Math.max(most, cue.end - cue.start), 0);
  return (time) => {
    let low = 0;
    let high = cues.length - 1;
    let last = -1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      if ((cues[middle] as Cue).start <= time) {
        last = middle;
        low = middle + 1;
      } else high = middle - 1;
    }
    const showing: string[] = [];
    for (let k = last; k >= 0; k -= 1) {
      const cue = cues[k] as Cue;
      if (time - cue.start > longest) break;
      if (cue.end > time) showing.unshift(cue.text);
    }
    return showing.length ? showing.join('\n') : null;
  };
}

/* ---------------------------------------------------------------------------- Text and layout */

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter('en', { granularity: 'grapheme' })
    : null;

function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text);
}

/**
 * Text broken into lines no wider than `maxWidth` by `measure`: at spaces, and inside a word
 * only when the word alone is too wide (between characters as people see them, never inside an
 * emoji or an accented letter). At most `maxLines`; text that does not fit ends in "…".
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined) <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      for (const piece of graphemes(word)) {
        if (line && measure(line + piece) > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += piece;
      }
    }
    if (line) lines.push(line);
  }
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, Math.max(0, maxLines));
  if (kept.length === 0) return kept;
  let last = `${kept[kept.length - 1] as string}…`;
  const parts = graphemes(kept[kept.length - 1] as string);
  while (parts.length > 0 && measure(last) > maxWidth) {
    parts.pop();
    last = `${parts.join('').trimEnd()}…`;
  }
  kept[kept.length - 1] = last;
  return kept;
}

export type Box = { x: number; y: number; width: number; height: number };
export type TextBlock = Box & { size: number; lines: number };

export type Layout = {
  cover: Box | null;
  align: 'center' | 'left';
  title: TextBlock;
  caption: TextBlock;
  /** Where timed captions appear. */
  subtitle: TextBlock;
  wave: Box;
  time: TextBlock | null;
};

const LINE = 1.25;

/**
 * Where everything goes in a frame. Square and portrait: cover centred at the top, then title and
 * caption, with timed captions, waveform and time from the bottom up. Landscape: cover on the
 * left, the rest in a column beside it. Space is kept for every block, so nothing moves while the
 * video plays and nothing overlaps (tested for every size).
 */
export function layoutFrame(
  width: number,
  height: number,
  has: { cover: boolean; time: boolean },
): Layout {
  const unit = Math.min(width, height);
  const pad = Math.round(unit * 0.06);
  const landscape = width > height * 1.2;
  const titleSize = Math.round(unit * 0.05);
  const captionSize = Math.round(unit * 0.032);
  const subtitleSize = Math.round(unit * 0.04);
  const timeSize = Math.round(unit * 0.028);
  const block = (x: number, y: number, w: number, size: number, lines: number): TextBlock => ({
    x,
    y,
    width: w,
    height: Math.round(size * LINE * lines),
    size,
    lines,
  });

  let cover: Box | null = null;
  let columnX = pad;
  let top = pad;
  if (has.cover) {
    if (landscape) {
      const side = Math.round(Math.min(height - 2 * pad, width * 0.4));
      cover = { x: pad, y: Math.round((height - side) / 2), width: side, height: side };
      columnX = pad + side + pad;
    } else {
      const side = Math.round(Math.min(width - 2 * pad, height * (height > width ? 0.4 : 0.3)));
      cover = { x: Math.round((width - side) / 2), y: pad, width: side, height: side };
      top = pad + side + Math.round(pad * 0.6);
    }
  }
  const columnWidth = width - columnX - pad;
  const portrait = height > width * 1.2;

  const title = block(columnX, top, columnWidth, titleSize, 2);
  const caption = block(
    columnX,
    title.y + title.height + Math.round(pad * 0.25),
    columnWidth,
    captionSize,
    portrait || landscape ? 3 : 2,
  );

  let bottom = height - pad;
  let time: TextBlock | null = null;
  if (has.time) {
    time = block(columnX, bottom - Math.round(timeSize * LINE), columnWidth, timeSize, 1);
    bottom = time.y - Math.round(pad * 0.25);
  }
  const waveHeight = Math.round(height * (portrait ? 0.09 : landscape ? 0.16 : 0.11));
  const wave: Box = {
    x: columnX,
    y: bottom - waveHeight,
    width: columnWidth,
    height: waveHeight,
  };
  const subtitleLines = 2;
  const subtitleHeight = Math.round(subtitleSize * LINE * subtitleLines);
  const subtitle = block(
    columnX,
    wave.y - Math.round(pad * 0.4) - subtitleHeight,
    columnWidth,
    subtitleSize,
    subtitleLines,
  );
  return {
    cover,
    align: has.cover && landscape ? 'left' : 'center',
    title,
    caption,
    subtitle,
    wave,
    time,
  };
}

/* ----------------------------------------------------------------------------------- Waveform */

/**
 * Loudness per stretch of sound, 0 to 1: each stretch's RMS over the loudest stretch's, so quiet
 * and loud clips both fill the waveform. All zeros for silence.
 */
export function levelsFromRms(rms: Float32Array): Float32Array {
  let loudest = 0;
  for (const value of rms) loudest = Math.max(loudest, value);
  const levels = new Float32Array(rms.length);
  if (loudest <= 0) return levels;
  for (let i = 0; i < rms.length; i += 1) levels[i] = Math.min(1, (rms[i] ?? 0) / loudest);
  return levels;
}

/** `count` bars over the whole clip, each the loudest level in its share. */
export function wholeBars(levels: Float32Array, count: number): Float32Array {
  const bars = new Float32Array(Math.max(0, count));
  if (levels.length === 0) return bars;
  for (let b = 0; b < bars.length; b += 1) {
    const from = Math.floor((b * levels.length) / bars.length);
    const to = Math.max(from + 1, Math.floor(((b + 1) * levels.length) / bars.length));
    let most = 0;
    for (let i = from; i < Math.min(to, levels.length); i += 1)
      most = Math.max(most, levels[i] ?? 0);
    bars[b] = most;
  }
  return bars;
}

/**
 * `count` bars spanning `window` seconds centred on `time`: the sound just heard on the left,
 * what comes next on the right. Bars before the start or after the end are zero.
 */
export function movingBars(
  levels: Float32Array,
  perSecond: number,
  time: number,
  window: number,
  count: number,
): Float32Array {
  const bars = new Float32Array(Math.max(0, count));
  const span = window / Math.max(1, count);
  for (let b = 0; b < bars.length; b += 1) {
    const from = (time - window / 2 + b * span) * perSecond;
    const to = from + span * perSecond;
    let most = 0;
    for (
      let i = Math.max(0, Math.floor(from));
      i < Math.min(levels.length, Math.ceil(to));
      i += 1
    ) {
      most = Math.max(most, levels[i] ?? 0);
    }
    bars[b] = most;
  }
  return bars;
}

/** How many bars fit a waveform this wide: about one per 1.6% of the frame's shorter side. */
export function barCount(waveWidth: number, unit: number): number {
  return Math.max(16, Math.min(240, Math.round(waveWidth / Math.max(1, unit * 0.016))));
}

/* ------------------------------------------------------------------------------------- Plan */

export type AudiogramPlan = {
  width: number;
  height: number;
  frameRate: number;
  seconds: number;
  frames: number;
  estimatedBytes: number;
};

/** The video's shape for a clip of `seconds`. Throws the person's words for a clip too long. */
export function planAudiogram(seconds: number, options: Options): AudiogramPlan {
  if (!(seconds > 0)) throw new ToolError(s.needAudio);
  if (seconds > MAX_SECONDS + 0.5) {
    throw new ToolError(s.tooLong(MAX_SECONDS / 60), { detail: s.tooLongDetail });
  }
  const { width, height } = SIZES[options.size];
  const frameRate = Number(options.frameRate);
  return {
    width,
    height,
    frameRate,
    seconds,
    frames: frameCount(seconds, frameRate),
    estimatedBytes: estimateBytes({
      seconds,
      videoBitrate: videoBitrate(width, height, frameRate, options.quality as Quality),
      audioBitrate: audioBitrate(2),
    }),
  };
}

/** The figures shown before anything is made. */
export function describePlan(plan: AudiogramPlan, cueCount: number): Readout {
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.length, value: formatDuration(plan.seconds) },
          { label: s.frames, value: formatNumber(plan.frames) },
          ...(cueCount > 0 ? [{ label: s.cues, value: formatNumber(cueCount) }] : []),
          { label: s.largest, value: formatBytes(plan.estimatedBytes), hint: s.largestHint },
        ],
      },
    ],
  };
}

/** The saved file's name. */
export function outputName(extension: string): string {
  return code`audiogram.${extension}`;
}
