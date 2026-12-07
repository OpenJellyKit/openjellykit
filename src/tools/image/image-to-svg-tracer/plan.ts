/*
 * What the page itself needs to know about a trace: the size a picture is traced at, the name of
 * the file, how much of the code is shown. Kept apart from logic.ts so that the page does not
 * carry the tracing code, which only the worker runs.
 */

import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Size = { width: number; height: number };

/**
 * The longest side a picture is traced at. Larger ones are reduced to it and smaller ones enlarged
 * towards it, because the soft edge of a drawing says where its outline really runs between the
 * pixels, and tracing it larger recovers that.
 */
export const WORK_SIDE = 1536;
/** A tiny picture is not enlarged beyond this: past it there is nothing more to recover. */
const MAX_ENLARGE = 4;
export type WorkSize = Size & {
  /** Traced pixels per pixel of the picture, when it was enlarged; otherwise 1. */
  unit: number;
};

/** The size a picture is traced at: `WORK_SIDE` on its longer side, or four times its own. */
export function planWorkSize(source: Size): WorkSize {
  const longest = Math.max(source.width, source.height);
  if (!(longest >= 1) || !(Math.min(source.width, source.height) >= 1)) {
    throw new ToolError(s.noPicture);
  }
  const scale = Math.min(MAX_ENLARGE, WORK_SIDE / longest);
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
    unit: Math.max(1, scale),
  };
}

/** `logo.png` → `logo.svg`. */
export function svgName(name: string): string {
  const base = name.replace(/\.[^./\\]*$/, '').trim();
  return code`${base || 'traced'}.svg`;
}

/** What is shown of a long SVG in the code view, and whether that is all of it. */
export function codeExcerpt(svg: string, limit = 60_000): { text: string; cut: boolean } {
  if (svg.length <= limit) return { text: svg, cut: false };
  return { text: svg.slice(0, limit), cut: true };
}
