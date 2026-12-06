import { formatTimecode, parseTimecode } from '@/engines/audio-buffer';
import {
  anchorOf,
  layoutText,
  placeBlock,
  type Measure,
  type Position,
  type TextAlign,
} from '@/engines/image-text-layer';
import {
  makeRequest,
  MAX_OVERLAYS,
  type JobRequest,
  type Plan,
  type VideoOverlay,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Most captions on one video: each is a form of its own, and all are drawn on every frame. */
export const MAX_CAPTIONS = Math.min(10, MAX_OVERLAYS);
/** Longest video this tool re-encodes, in seconds. */
export const MAX_SECONDS = 30 * 60;
/** Line height as a multiple of the text size. */
export const LINE_HEIGHT = 1.25;

export type Caption = Options;
export type Size = { width: number; height: number };

/** A caption's place in time, in seconds of the video. */
export type CaptionTimes = { start: number; end: number };

/** Everything needed to draw one caption onto a frame of `frame` size, in its pixels. */
export type CaptionLayout = {
  /** Which caption (0-based) of the list. */
  index: number;
  start: number;
  end: number;
  lines: string[];
  fontSize: number;
  lineHeight: number;
  align: TextAlign;
  direction: 'ltr' | 'rtl';
  /** The image drawn over the picture: the text block with its padding, in frame pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Space around the text inside the image: room for the box's margin or the outline. */
  pad: number;
  /** Width of the outline outside the letters, 0 for none. */
  outline: number;
};

/** Refuses a video this tool will not re-encode, before anything is read. */
export function checkLength(duration: number | null): void {
  if (duration !== null && duration > MAX_SECONDS + 1e-6) {
    throw new ToolError(s.tooLong(MAX_SECONDS / 60));
  }
}

/** The captions that have text, with their numbers (1-based) as the list shows them. */
export function captionsWithText(captions: readonly Caption[]): { caption: Caption; n: number }[] {
  return captions
    .map((caption, i) => ({ caption, n: i + 1 }))
    .filter(({ caption }) => caption.text.trim() !== '');
}

/** When caption `n` is on show. A blank end means the end of the video. */
export function captionTimes(caption: Caption, n: number, duration: number): CaptionTimes {
  const start = Math.max(0, parseTimecode(caption.start) ?? 0);
  const asked = parseTimecode(caption.end);
  const end = asked === null ? duration : Math.min(duration, asked);
  if (start >= duration - 1e-6) throw new ToolError(s.startPastEnd(n, formatTimecode(duration)));
  if (end <= start + 1e-6) throw new ToolError(s.emptyRange(n));
  return { start, end };
}

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]|\ud802[\udc00-\udfff]|\ud803[\udc00-\ude7f]/;
const LETTER = /\p{L}/u;

/** The base direction of a text: that of its first letter (Hebrew, Arabic and others are rtl). */
export function textDirection(text: string): 'ltr' | 'rtl' {
  for (const char of text) {
    if (RTL.test(char)) return 'rtl';
    if (LETTER.test(char)) return 'ltr';
  }
  return 'ltr';
}

/** Lines follow the side the caption is anchored to; centred ones are centred. */
export function alignFor(position: Position): TextAlign {
  const { x } = anchorOf(position);
  return x === 0 ? 'left' : x === 1 ? 'right' : 'center';
}

/**
 * Where and how caption `index` is drawn on a frame of `frame` size: the text wrapped to the
 * picture's width, placed at its anchor inside a margin, then moved by the offsets. Pure: the
 * width of text comes from `measure`, so the same layout serves the preview and the saved video.
 */
export function layoutCaption(
  caption: Caption,
  index: number,
  times: CaptionTimes,
  frame: Size,
  measure: Measure,
): CaptionLayout {
  const fontSize = Math.max(6, Math.round((frame.height * caption.size) / 100));
  const pad =
    caption.backing === 'box'
      ? Math.max(2, Math.round(fontSize * 0.3))
      : Math.max(1, Math.round(fontSize * 0.12));
  const outline = caption.backing === 'outline' ? Math.max(1, Math.round(fontSize * 0.08)) : 0;
  const margin = Math.round(Math.min(frame.width, frame.height) * 0.04);
  const wrapWidth = Math.max(fontSize, frame.width - 2 * margin - 2 * pad);
  const block = layoutText(caption.text.trimEnd(), wrapWidth, fontSize, LINE_HEIGHT, measure);
  const width = Math.max(1, Math.ceil(block.width) + 2 * pad);
  const height = Math.max(1, Math.ceil(block.height) + 2 * pad);
  // Text taller than the picture would mostly fall outside it, and its image could pass the
  // largest canvas a phone can draw.
  if (height > frame.height) throw new ToolError(s.tooTall(index + 1));
  const position: Position = caption.position;
  const at = placeBlock(frame, { width, height }, anchorOf(position), margin);
  return {
    index,
    start: times.start,
    end: times.end,
    lines: block.lines,
    fontSize,
    lineHeight: LINE_HEIGHT,
    align: alignFor(position),
    direction: textDirection(caption.text),
    x: Math.round(at.x + (frame.width * caption.moveRight) / 100),
    y: Math.round(at.y + (frame.height * caption.moveDown) / 100),
    width,
    height,
    pad,
    outline,
  };
}

/**
 * Lays out every caption with text for a frame of `frame` size and a video of `duration`
 * seconds, each measured in its own font. Throws in words: no text at all, too many captions, a time it cannot read or use.
 */
export function layoutCaptions(
  captions: readonly Caption[],
  frame: Size,
  duration: number,
  measureFor: (caption: Caption) => Measure,
): CaptionLayout[] {
  if (captions.length > MAX_CAPTIONS) throw new ToolError(s.tooManyCaptions(MAX_CAPTIONS));
  const used = captionsWithText(captions);
  if (used.length === 0) throw new ToolError(s.noText);
  return used.map(({ caption, n }) =>
    layoutCaption(caption, n - 1, captionTimes(caption, n, duration), frame, measureFor(caption)),
  );
}

/** The layouts on show at `time`, in list order (later captions are drawn over earlier ones). */
export function onShow(layouts: readonly CaptionLayout[], time: number): CaptionLayout[] {
  return layouts.filter((l) => time >= l.start - 1e-6 && time < l.end - 1e-6);
}

/**
 * A stand-in caption for planning: the planner needs to know there is something to draw, to
 * work out the size of the picture it will be drawn on, and never looks at the image.
 */
export function planningRequest(): JobRequest {
  const image = {} as ImageBitmap;
  return makeRequest({
    audio: 'keep',
    overlays: [{ start: 0, end: 1, x: 0, y: 0, width: 1, height: 1, image }],
  });
}

/** The engine request: each layout with the image drawn for it. */
export function requestFor(
  layouts: readonly CaptionLayout[],
  images: readonly ImageBitmap[],
): JobRequest {
  const overlays: VideoOverlay[] = layouts.map((l, i) => {
    const image = images[i];
    if (!image) throw new ToolError(s.noText);
    return { start: l.start, end: l.end, x: l.x, y: l.y, width: l.width, height: l.height, image };
  });
  return makeRequest({ audio: 'keep', overlays });
}

/** The picture size the plan draws on: the output's, upright. */
export function frameOf(plan: Plan): Size | null {
  return plan.video.mode === 'encode'
    ? { width: plan.video.width, height: plan.video.height }
    : null;
}

/** "trip.MOV" -> "trip-captioned.mp4". */
export function outputName(name: string, extension: string): string {
  return `${baseName(name)}-${s.suffix}.${extension}`;
}

export function progressLabel(plan: Plan): string {
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

/** What the new video will be, before anything is encoded. */
export function describePlan(plan: Plan, captions: number): Readout {
  const frame = frameOf(plan);
  const stats: ReadoutSection = {
    kind: 'stats',
    stats: [
      { label: s.length, value: formatTimecode(plan.outputDuration) },
      { label: s.shown, value: String(captions) },
      { label: s.estimate, value: formatBytes(plan.estimatedBytes) },
    ],
  };
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  if (frame) note(s.reencoded);
  if (plan.audio.mode === 'copy') note(s.soundCopied);
  else if (plan.audio.mode === 'encode') note(s.soundReencoded);
  else if (plan.audio.why === 'cannot-encode') note(s.soundDropped, 'warn');
  if (plan.notes.includes('webm-output')) note(s.webm);
  if (plan.notes.includes('slow-source')) note(s.slow);
  note(s.fonts, 'info');
  return { sections: [stats, ...notes] };
}
