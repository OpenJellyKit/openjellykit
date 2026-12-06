import {
  centredCrop,
  fitCrop,
  makeRequest,
  shownSize,
  type JobRequest,
  type Plan,
  type Rect,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes, formatDuration } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };

/** The picture as players show it: crop rectangles are in these pixels. */
export function shownOf(facts: SourceFacts): Size {
  const video = facts.video;
  return video ? shownSize(video.width, video.height, video.rotation) : { width: 0, height: 0 };
}

/** Width over height for a shape choice, or null for free. */
export function ratioOf(ratio: Options['ratio']): number | null {
  if (ratio === 'free') return null;
  const [w, h] = ratio.split(':').map(Number);
  return w && h ? w / h : null;
}

export function rectOf(options: Pick<Options, 'x' | 'y' | 'width' | 'height'>): Rect {
  return { x: options.x, y: options.y, width: options.width, height: options.height };
}

/** The largest centred rectangle of the chosen shape, or the whole picture when free. */
export function startingRect(shown: Size, ratio: Options['ratio']): Rect {
  const r = ratioOf(ratio);
  if (r === null) return fitCrop({ x: 0, y: 0, ...shown }, shown.width, shown.height);
  const [w, h] = ratio.split(':').map(Number);
  return centredCrop(shown.width, shown.height, w ?? 1, h ?? 1);
}

/**
 * The numbers after one of them was typed. With a fixed shape, typing the width sets the height
 * and the other way round; nothing else is corrected here, so typing "150" is not changed under
 * the person's fingers at "1" or "15". `effectiveRect` makes the result safe.
 */
export function typedRect(
  rect: Rect,
  changed: 'x' | 'y' | 'width' | 'height',
  ratio: Options['ratio'],
): Rect {
  const r = ratioOf(ratio);
  if (r === null || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) return rect;
  if (changed === 'width') return { ...rect, height: Math.round(rect.width / r) };
  if (changed === 'height') return { ...rect, width: Math.round(rect.height * r) };
  return rect;
}

/**
 * The rectangle that is drawn and cropped: with a fixed shape, scaled down to fit the picture
 * if it is larger; then inside the picture, whole and even.
 */
export function effectiveRect(rect: Rect, ratio: Options['ratio'], shown: Size): Rect {
  let { width, height } = rect;
  if (ratioOf(ratio) !== null && width > 0 && height > 0) {
    const fit = Math.min(1, shown.width / width, shown.height / height);
    width *= fit;
    height *= fit;
  }
  return fitCrop({ x: rect.x, y: rect.y, width, height }, shown.width, shown.height);
}

/** One nudge: a twentieth of the picture's shorter side, even, at least 2 pixels. */
export function nudgeStep(shown: Size): number {
  return Math.max(2, Math.round(Math.min(shown.width, shown.height) / 40) * 2);
}

/** The rectangle moved by `dx`, `dy` pixels, kept inside the picture. */
export function moveRect(rect: Rect, dx: number, dy: number, shown: Size): Rect {
  return fitCrop({ ...rect, x: rect.x + dx, y: rect.y + dy }, shown.width, shown.height);
}

/** The rectangle centred in the picture, its size kept. */
export function centreRect(rect: Rect, shown: Size): Rect {
  const safe = fitCrop(rect, shown.width, shown.height);
  return fitCrop(
    {
      ...safe,
      x: Math.floor((shown.width - safe.width) / 2),
      y: Math.floor((shown.height - safe.height) / 2),
    },
    shown.width,
    shown.height,
  );
}

/** Where the rectangle sits in the picture, in percent, for the preview overlay. */
export function overlayBox(
  rect: Rect,
  shown: Size,
): Record<'left' | 'top' | 'width' | 'height', string> {
  const pct = (value: number, of: number) => `${of > 0 ? (value / of) * 100 : 0}%`;
  return {
    left: pct(rect.x, shown.width),
    top: pct(rect.y, shown.height),
    width: pct(rect.width, shown.width),
    height: pct(rect.height, shown.height),
  };
}

/** The engine request for the rectangle. Throws when it would keep the whole picture. */
export function requestFor(facts: SourceFacts, options: Options): JobRequest {
  const shown = shownOf(facts);
  // An emptied or zero side would otherwise be made safe as a 2-pixel strip and encoded.
  if (!(options.width > 0) || !(options.height > 0)) throw new ToolError(s.noRect);
  const crop = effectiveRect(rectOf(options), options.ratio, shown);
  const whole =
    crop.x === 0 &&
    crop.y === 0 &&
    crop.width >= shown.width - 1 &&
    crop.height >= shown.height - 1;
  if (whole) throw new ToolError(s.nothingToDo);
  return makeRequest({ crop });
}

/** "dog.MOV" -> "dog-cropped.mp4". */
export function outputName(name: string, extension: string): string {
  return `${baseName(name)}-cropped.${extension}`;
}

export function progressLabel(plan: Plan): string {
  return plan.source === 'element' ? s.reencodingSlow : s.reencoding;
}

export function describeFacts(facts: SourceFacts): string | undefined {
  if (facts.duration === null || !facts.video) return undefined;
  const { width, height } = shownOf(facts);
  return s.facts(formatDuration(facts.duration), width, height);
}

/** What the cropped video will be, before anything is encoded. */
export function describePlan(plan: Plan, facts: SourceFacts): Readout {
  const shown = shownOf(facts);
  const stats: ReadoutSection = { kind: 'stats', stats: [] };
  if (plan.video.mode === 'encode') {
    const kept = Math.round(
      ((plan.video.width * plan.video.height) / Math.max(1, shown.width * shown.height)) * 100,
    );
    stats.stats.push({
      label: s.outputSize,
      value: s.sizeValue(plan.video.width, plan.video.height),
      hint: s.kept(kept),
    });
  }
  stats.stats.push({ label: s.estimate, value: formatBytes(plan.estimatedBytes) });
  const notes: ReadoutSection[] = [];
  const note = (text: string, tone: 'info' | 'warn' | 'neutral' = 'neutral') =>
    notes.push({ kind: 'note', tone, text });
  note(s.reencoded);
  if (plan.audio.mode === 'copy') note(s.soundCopied);
  else if (plan.audio.mode === 'encode') note(s.soundReencoded);
  else if (plan.audio.why === 'cannot-encode') note(s.soundDropped, 'warn');
  else if (plan.audio.why === 'none') note(s.noSound);
  if (plan.notes.includes('not-mp4') || plan.notes.includes('fragmented')) note(s.notMp4);
  if (plan.notes.includes('webm-output')) note(s.webm);
  return { sections: [stats, ...notes] };
}
