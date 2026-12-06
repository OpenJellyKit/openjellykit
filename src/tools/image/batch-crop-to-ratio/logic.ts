import type { EncodeType, Size } from '@/engines/image-canvas';
import { outputName } from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import { clamp } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

export type Rect = { x: number; y: number; width: number; height: number };

/** Width divided by height for the chosen ratio. */
export function ratioOf(options: Pick<Options, 'ratio' | 'ratioWidth' | 'ratioHeight'>): number {
  const [w, h] =
    options.ratio === 'custom'
      ? [options.ratioWidth, options.ratioHeight]
      : options.ratio.split(':').map(Number);
  if (!(Number.isFinite(w) && Number.isFinite(h) && (w as number) > 0 && (h as number) > 0)) {
    throw new ToolError(s.badRatio);
  }
  return (w as number) / (h as number);
}

/**
 * The largest rectangle of the given proportions inside the picture, in whole pixels, placed so
 * that the focus point (0 to 100 % across and down) is as close to its centre as the edges allow.
 * One side always keeps the picture's full length; nothing is ever enlarged.
 */
export function cropRect(size: Size, ratio: number, focusX = 50, focusY = 50): Rect {
  if (!(Number.isFinite(ratio) && ratio > 0)) throw new ToolError(s.badRatio);
  const { width: W, height: H } = size;
  let width: number;
  let height: number;
  if (W / H > ratio) {
    height = H;
    width = Math.round(H * ratio);
  } else {
    width = W;
    height = Math.round(W / ratio);
  }
  if (width < 1 || height < 1) {
    throw new ToolError(s.ratioTooExtreme(W, H), { detail: s.ratioTooExtremeHelp });
  }
  width = Math.min(width, W);
  height = Math.min(height, H);
  const fx = clamp(Number.isFinite(focusX) ? focusX : 50, 0, 100) / 100;
  const fy = clamp(Number.isFinite(focusY) ? focusY : 50, 0, 100) / 100;
  return {
    x: clamp(Math.round(fx * W - width / 2), 0, W - width),
    y: clamp(Math.round(fy * H - height / 2), 0, H - height),
    width,
    height,
  };
}

/** "beach.jpg" cropped and saved as JPEG -> "beach-cropped.jpg". */
export function croppedName(inputName: string, type: EncodeType): string {
  return outputName(inputName, type, '-cropped');
}

/** The note shown beside each file in the queue. */
export function describeSource(size: Size, animated: boolean): string {
  return animated ? s.animated(size.width, size.height) : s.dimensions(size.width, size.height);
}
