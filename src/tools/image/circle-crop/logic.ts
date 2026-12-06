import { MAX_SIDE, type Size } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

export type CirclePlan = {
  /** The square of the source inside which the circle sits, in source pixels. */
  sx: number;
  sy: number;
  side: number;
  /** Width and height of the output, in pixels. */
  diameter: number;
  /** Width of the ring in output pixels; 0 for none. */
  ring: number;
};

function within(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max) throw new ToolError(s.badNumber);
  return value;
}

/**
 * Where to cut the circle and how big to make it. At 100% zoom the circle's diameter is the
 * picture's shorter side; zooming in shrinks the square it is cut from. Positions from -100 to
 * 100 slide that square from one edge of the picture to the other, so it never leaves the picture
 * and no transparent gap appears inside the circle.
 */
export function planCircle(source: Size, options: Options): CirclePlan {
  if (!(source.width > 0 && source.height > 0)) throw new ToolError(s.badNumber);
  const zoom = within(options.zoom, 100, 500) / 100;
  const x = within(options.x, -100, 100) / 100;
  const y = within(options.y, -100, 100) / 100;
  const ringShare = within(options.outline, 0, 15) / 100;
  const side = Math.min(source.width, source.height) / zoom;
  const sx = ((source.width - side) / 2) * (1 + x);
  const sy = ((source.height - side) / 2) * (1 + y);
  const diameter = Math.min(
    MAX_SIDE,
    Math.max(1, options.size === 'source' ? Math.round(side) : Number(options.size)),
  );
  return { sx, sy, side, diameter, ring: diameter * ringShare };
}

/** A fallback size for when there is no picture yet; the shell needs one. */
export function previewSize(source: Size | null, options: Options): Size {
  if (!source) return { width: 1, height: 1 };
  try {
    const { diameter } = planCircle(source, options);
    return { width: diameter, height: diameter };
  } catch {
    return { width: 1, height: 1 };
  }
}
