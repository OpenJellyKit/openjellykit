import { ENCODE_INFO, type EncodeType, type Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** WebP is saved at this quality: high, so the rounding costs little. */
export const WEBP_QUALITY = 90;

/** The part of a canvas context the path needs, so it can be tested without a canvas. */
export type PathSink = {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
};

/** The radius in pixels for a picture of this size, never more than half its shorter side. */
export function radiusFor(
  size: Size,
  options: Pick<Options, 'unit' | 'percent' | 'pixels'>,
): number {
  const shorter = Math.min(size.width, size.height);
  const [value, max] = options.unit === 'percent' ? [options.percent, 50] : [options.pixels, 8192];
  if (!Number.isFinite(value) || value < 0 || value > max) throw new ToolError(s.badRadius);
  const radius = options.unit === 'percent' ? (shorter * value) / 100 : value;
  return Math.min(radius, shorter / 2);
}

/**
 * Traces a rectangle with rounded corners. `arcTo` is used rather than `roundRect`, which older
 * Safari and Firefox versions still in use do not have.
 */
export function roundedRectPath(
  path: PathSink,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  path.moveTo(r, 0);
  path.lineTo(width - r, 0);
  path.arcTo(width, 0, width, r, r);
  path.lineTo(width, height - r);
  path.arcTo(width, height, width - r, height, r);
  path.lineTo(r, height);
  path.arcTo(0, height, 0, height - r, r);
  path.lineTo(0, r);
  path.arcTo(0, 0, r, 0, r);
  path.closePath();
}

export function outputType(options: Pick<Options, 'format'>): EncodeType {
  return options.format === 'webp' ? 'image/webp' : 'image/png';
}

/** "Team photo.jpg" -> "Team photo-rounded.png". */
export function outputName(inputName: string, type: EncodeType): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-rounded.${ENCODE_INFO[type].extension}`;
}
