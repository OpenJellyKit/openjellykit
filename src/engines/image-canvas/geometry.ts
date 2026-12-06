import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type Size = { width: number; height: number };

/** How the picture fills an output whose proportions differ from its own. */
export type Fit = 'stretch' | 'contain' | 'cover';

/** What to do with the corners a rotation by an angle that is not a quarter turn leaves empty. */
export type RotateCrop = 'expand' | 'inscribed';

export type RenderGeometry = {
  /** Output width in pixels. Leave out to follow the picture (or `height`, keeping proportions). */
  width?: number;
  height?: number;
  /** Used only when both `width` and `height` are given. Default `stretch`. */
  fit?: Fit;
  /** Clockwise, in degrees. Any value; normalised. */
  rotate?: number;
  /** Default `expand`: the whole picture on a larger canvas, corners filled with the background. */
  crop?: RotateCrop;
  /** Mirror left to right, then top to bottom; both before rotating. */
  flipH?: boolean;
  flipV?: boolean;
};

/** The output size and the affine transform (canvas `setTransform` order) from source pixels. */
export type RenderPlan = Size & { matrix: [number, number, number, number, number, number] };

/** The largest side any current browser draws. */
export const MAX_SIDE = 16_384;

type Matrix = [number, number, number, number, number, number];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Degrees folded into (-180, 180]. */
export function normalizeAngle(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  let a = degrees % 360;
  if (a <= -180) a += 360;
  if (a > 180) a -= 360;
  return a === 0 ? 0 : a;
}

/** Cosine and sine that are exact at quarter turns, so 90° does not leave 6e-17 slivers. */
function cosSin(degrees: number): [number, number] {
  if (degrees % 90 === 0) {
    const quarter = (((degrees / 90) % 4) + 4) % 4;
    return (
      [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ] as const
    )[quarter] as [number, number];
  }
  const radians = (degrees * Math.PI) / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

/**
 * The size of the picture once rotated: its bounding box (`expand`), or the largest rectangle
 * with the proportions of the quarter-turned picture that holds no empty corner (`inscribed`).
 */
export function rotatedSize(source: Size, degrees: number, crop: RotateCrop = 'expand'): Size {
  const angle = normalizeAngle(degrees);
  const quarters = Math.round(angle / 90);
  const odd = Math.abs(quarters) % 2 === 1;
  const base = odd ? { width: source.height, height: source.width } : source;
  const residual = angle - quarters * 90;
  const c = Math.abs(cosSin(residual)[0]);
  const sn = Math.abs(cosSin(residual)[1]);
  if (crop === 'inscribed') {
    const k = Math.min(
      base.width / (base.width * c + base.height * sn),
      base.height / (base.width * sn + base.height * c),
    );
    return { width: base.width * k, height: base.height * k };
  }
  return {
    width: base.width * c + base.height * sn,
    height: base.width * sn + base.height * c,
  };
}

/** Refuses an output no browser can draw, or one past `maxPixels`. */
export function checkOutputSize(size: Size, maxPixels: number): void {
  const { width, height } = size;
  if (width > MAX_SIDE || height > MAX_SIDE || width * height > maxPixels) {
    throw new ToolError(s.outputTooLarge(width, height), {
      detail: s.sideLimit(MAX_SIDE.toLocaleString('en-US'), formatNumber(maxPixels / 1e6, 1)),
    });
  }
}

/**
 * The factor, at most 1, that brings `size` within `maxPixels` in area and `maxSide` on each side,
 * so a picture too large for the canvas is drawn smaller rather than refused. The guarantee holds
 * for the size the caller draws, `Math.max(1, Math.round(side * scale))` for each side: within
 * both limits. A size scaled exactly to the budget can round a few pixels past it (where iOS
 * Safari then draws nothing), so the scale is lowered until the rounded size fits.
 *
 * A width or height that is zero, negative or NaN is refused with the same `ToolError` as
 * `planRender`. An infinite side, or a limit that is NaN or under 1, is a programming mistake and
 * throws a `RangeError`. An infinite limit is no limit.
 */
export function fitScale(size: Size, maxPixels: number, maxSide: number = MAX_SIDE): number {
  const { width, height } = size;
  if (!(width > 0 && height > 0)) throw new ToolError(s.noPixels);
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    throw new RangeError('fitScale: the size must be finite');
  }
  if (!(maxPixels >= 1) || !(maxSide >= 1)) {
    throw new RangeError('fitScale: each limit must be at least 1');
  }
  const long = Math.max(width, height);
  const fits = (scale: number) => {
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    return w <= maxSide && h <= maxSide && w * h <= maxPixels;
  };
  const ideal = Math.min(1, Math.sqrt(maxPixels / width / height), maxSide / long);
  if (fits(ideal)) return ideal;
  // The rounded size grows with the long side, so the largest long side in whole pixels that
  // still fits is found by halving. One pixel always fits: every limit is at least 1.
  let low = 1;
  let high = Math.max(1, Math.min(Math.floor(long * ideal), Math.floor(maxSide)));
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle / long)) low = middle;
    else high = middle - 1;
  }
  return low / long;
}

/** Works out the output size and transform for drawing `source` with the given geometry. */
export function planRender(source: Size, options: RenderGeometry = {}): RenderPlan {
  if (!(source.width > 0 && source.height > 0)) throw new ToolError(s.noPixels);
  for (const side of [options.width, options.height]) {
    if (side !== undefined && !(Number.isFinite(side) && side >= 1)) {
      throw new ToolError(s.badSize);
    }
  }
  const angle = normalizeAngle(options.rotate ?? 0);
  const content = rotatedSize(source, angle, options.crop);

  let width: number;
  let height: number;
  if (options.width !== undefined && options.height !== undefined) {
    width = options.width;
    height = options.height;
  } else if (options.width !== undefined) {
    width = options.width;
    height = (options.width * content.height) / content.width;
  } else if (options.height !== undefined) {
    height = options.height;
    width = (options.height * content.width) / content.height;
  } else {
    width = content.width;
    height = content.height;
  }
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));

  let sx = width / content.width;
  let sy = height / content.height;
  const fit = options.width !== undefined && options.height !== undefined ? options.fit : 'stretch';
  if (fit === 'contain' || fit === 'cover') {
    const scale = fit === 'contain' ? Math.min(sx, sy) : Math.max(sx, sy);
    sx = scale;
    sy = scale;
  }

  const [cos, sin] = cosSin(angle);
  let matrix: Matrix = [1, 0, 0, 1, width / 2, height / 2];
  matrix = multiply(matrix, [sx, 0, 0, sy, 0, 0]);
  matrix = multiply(matrix, [cos, sin, -sin, cos, 0, 0]);
  matrix = multiply(matrix, [options.flipH ? -1 : 1, 0, 0, options.flipV ? -1 : 1, 0, 0]);
  matrix = multiply(matrix, [1, 0, 0, 1, -source.width / 2, -source.height / 2]);
  return { width, height, matrix };
}

/** Where a source pixel coordinate lands on the output. */
export function applyMatrix(matrix: RenderPlan['matrix'], x: number, y: number): [number, number] {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}
