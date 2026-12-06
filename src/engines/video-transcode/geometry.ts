/**
 * Pictures and their orientation: rotation matrices as MP4 stores them, the canvas transform that
 * bakes a rotation, flip and crop into pixels, and output sizes encoders accept. Pure.
 */
import type { Flip, FrameTransform, Rect, Rotation } from './types';

const COS: Record<Rotation, number> = { 0: 1, 90: 0, 180: -1, 270: 0 };
const SIN: Record<Rotation, number> = { 0: 0, 90: 1, 180: 0, 270: -1 };

export function normalizeRotation(degrees: number): Rotation {
  const turned = (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
  return turned as Rotation;
}

export function addRotation(a: Rotation, b: Rotation): Rotation {
  return normalizeRotation(a + b);
}

/** Whether a rotation swaps width and height. */
export function isQuarterTurn(rotation: Rotation): boolean {
  return rotation === 90 || rotation === 270;
}

/** The MP4 matrix (a b u c d v x y w) for a clockwise rotation, as mp4-muxer writes it. */
export function rotationMatrix(rotation: Rotation): number[] {
  const cos = COS[rotation];
  const sin = SIN[rotation];
  return [cos, sin, 0, -sin, cos, 0, 0, 0, 1];
}

/** Converts the nine stored fixed-point numbers (16.16, and 2.30 for u, v, w) to plain numbers. */
export function matrixFromFixed(raw: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let i = 0; i < 9; i += 1) {
    const value = raw[i] ?? 0;
    out.push(i === 2 || i === 5 || i === 8 ? value / 2 ** 30 : value / 65536);
  }
  return out;
}

/** The clockwise rotation and mirroring a matrix shows the picture with. */
export function describeMatrix(matrix: readonly number[]): {
  rotation: Rotation;
  mirrored: boolean;
} {
  const a = matrix[0] ?? 1;
  const b = matrix[1] ?? 0;
  const c = matrix[3] ?? 0;
  const d = matrix[4] ?? 1;
  const mirrored = a * d - b * c < 0;
  const degrees = (Math.atan2(b, a) * 180) / Math.PI;
  return { rotation: normalizeRotation(degrees), mirrored };
}

/**
 * The matrix for showing a picture as `matrix` does and then turned clockwise by `rotation`. A
 * mirrored picture stays mirrored. Translation is cleared, as mp4-muxer writes it: players place
 * the turned picture themselves.
 */
export function rotateMatrix(matrix: readonly number[] | null, rotation: Rotation): number[] {
  const m = matrix && matrix.length === 9 ? matrix : rotationMatrix(0);
  const r = rotationMatrix(rotation);
  const a = m[0] ?? 1;
  const b = m[1] ?? 0;
  const c = m[3] ?? 0;
  const d = m[4] ?? 1;
  const ra = r[0] ?? 1;
  const rb = r[1] ?? 0;
  const rc = r[3] ?? 0;
  const rd = r[4] ?? 1;
  // Row vectors: a point p is shown at p·M, then turned: p·M·R.
  const clean = (value: number) => (Math.abs(value) < 1e-9 ? 0 : value);
  return [
    clean(a * ra + b * rc),
    clean(a * rb + b * rd),
    0,
    clean(c * ra + d * rc),
    clean(c * rb + d * rd),
    0,
    0,
    0,
    1,
  ];
}

/** Rounds a dimension down to an even number of at least 2: what video encoders require. */
export function evenSize(value: number): number {
  return Math.max(2, Math.floor(value / 2) * 2);
}

/** The picture's size as shown, after a rotation. */
export function shownSize(
  width: number,
  height: number,
  rotation: Rotation,
): { width: number; height: number } {
  return isQuarterTurn(rotation) ? { width: height, height: width } : { width, height };
}

/** Clips a rectangle to a picture, in whole pixels, at least 2 × 2. */
export function clipRect(rect: Rect, width: number, height: number): Rect {
  const x = Math.min(Math.max(0, Math.round(rect.x)), Math.max(0, width - 2));
  const y = Math.min(Math.max(0, Math.round(rect.y)), Math.max(0, height - 2));
  const w = Math.max(2, Math.min(Math.round(rect.width), width - x));
  const h = Math.max(2, Math.min(Math.round(rect.height), height - y));
  return { x, y, width: w, height: h };
}

/**
 * Maps a rectangle on the picture as shown (after the file's own rotation) back to the stored,
 * coded picture of `width` × `height`.
 */
export function rectToCoded(rect: Rect, width: number, height: number, rotation: Rotation): Rect {
  const x0 = rect.x;
  const y0 = rect.y;
  const x1 = rect.x + rect.width;
  const y1 = rect.y + rect.height;
  switch (rotation) {
    case 90:
      return { x: y0, y: height - x1, width: rect.height, height: rect.width };
    case 180:
      return { x: width - x1, y: height - y1, width: rect.width, height: rect.height };
    case 270:
      return { x: width - y1, y: x0, width: rect.height, height: rect.width };
    default:
      return { x: x0, y: y0, width: rect.width, height: rect.height };
  }
}

/**
 * The canvas drawing that turns a coded frame into an output frame: crop (given on the picture as
 * the file shows it), turn by the file's rotation plus `rotate`, mirror, and scale to `size` (the
 * final size, after turning) or keep the size. Output sides are even.
 */
export function frameTransform(input: {
  width: number;
  height: number;
  sourceRotation: Rotation;
  rotate: Rotation;
  flip: Flip;
  crop: Rect | null;
  size: { width: number; height: number } | null;
}): FrameTransform {
  const shown = shownSize(input.width, input.height, input.sourceRotation);
  const crop = input.crop
    ? rectToCoded(
        clipRect(input.crop, shown.width, shown.height),
        input.width,
        input.height,
        input.sourceRotation,
      )
    : { x: 0, y: 0, width: input.width, height: input.height };
  const turn = addRotation(input.sourceRotation, input.rotate);
  const turned = shownSize(crop.width, crop.height, turn);
  const width = evenSize(input.size ? input.size.width : turned.width);
  const height = evenSize(input.size ? input.size.height : turned.height);
  const drawn = isQuarterTurn(turn) ? { w: height, h: width } : { w: width, h: height };
  const base: Record<Rotation, [number, number, number, number, number, number]> = {
    0: [1, 0, 0, 1, 0, 0],
    90: [0, 1, -1, 0, width, 0],
    180: [-1, 0, 0, -1, width, height],
    270: [0, -1, 1, 0, 0, height],
  };
  let [a, b, c, d, e, f] = base[turn];
  if (input.flip === 'horizontal') [a, c, e] = [-a, -c, width - e];
  if (input.flip === 'vertical') [b, d, f] = [-b, -d, height - f];
  const clean = (value: number) => (Object.is(value, -0) ? 0 : value);
  return {
    sx: crop.x,
    sy: crop.y,
    sw: crop.width,
    sh: crop.height,
    dw: drawn.w,
    dh: drawn.h,
    matrix: [clean(a), clean(b), clean(c), clean(d), clean(e), clean(f)],
    width,
    height,
  };
}

/** Where a point drawn at (x, y) lands under a canvas transform. */
export function applyTransform(
  matrix: readonly [number, number, number, number, number, number],
  x: number,
  y: number,
): [number, number] {
  const [a, b, c, d, e, f] = matrix;
  return [a * x + c * y + e, b * x + d * y + f];
}

/** The nearest even number of pixels, at least 2: encoders need even sides. */
export function evenRound(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

/**
 * A new picture size for scaling. With `keepAspect` (the default) the picture keeps its shape and
 * fits inside the width and height given (either may be null: then the other decides); without
 * it, the sides given are used as they are and a missing one is kept. A size larger than the
 * source is reduced to the source's (`limited`) unless `upscale` is set. Sides are even.
 */
export function fitSize(
  source: { width: number; height: number },
  target: { width: number | null; height: number | null },
  options: { keepAspect?: boolean; upscale?: boolean } = {},
): { width: number; height: number; limited: boolean } {
  const keepAspect = options.keepAspect ?? true;
  const sw = Math.max(1, source.width);
  const sh = Math.max(1, source.height);
  const given = (value: number | null) =>
    value !== null && Number.isFinite(value) && value > 0 ? value : null;
  const tw = given(target.width);
  const th = given(target.height);
  if (keepAspect) {
    let scale = Math.min(tw === null ? Infinity : tw / sw, th === null ? Infinity : th / sh);
    if (!Number.isFinite(scale)) scale = 1;
    let limited = false;
    if (!options.upscale && scale > 1 + 1e-9) {
      scale = 1;
      limited = true;
    }
    // The side that decides is exact; the other is rounded to keep the shape.
    const cap = (side: number | null) => (side !== null && !limited ? evenSize(side) : Infinity);
    return {
      width: Math.min(evenRound(sw * scale), cap(tw)),
      height: Math.min(evenRound(sh * scale), cap(th)),
      limited,
    };
  }
  let width = tw ?? sw;
  let height = th ?? sh;
  let limited = false;
  if (!options.upscale && (width > sw || height > sh)) {
    limited = true;
    width = Math.min(width, sw);
    height = Math.min(height, sh);
  }
  return { width: evenSize(width), height: evenSize(height), limited };
}

/**
 * A crop rectangle made safe for a picture of `width × height`: whole pixels, inside the
 * picture, even sides of at least 2 pixels. Values that are not numbers count as 0.
 */
export function fitCrop(rect: Rect, width: number, height: number): Rect {
  const whole = (value: number) => (Number.isFinite(value) ? Math.round(value) : 0);
  const w = Math.min(evenSize(width), evenSize(Math.max(2, whole(rect.width))));
  const h = Math.min(evenSize(height), evenSize(Math.max(2, whole(rect.height))));
  const x = Math.min(Math.max(0, whole(rect.x)), Math.max(0, width - w));
  const y = Math.min(Math.max(0, whole(rect.y)), Math.max(0, height - h));
  return { x, y, width: w, height: h };
}

/**
 * The largest rectangle of the shape `ratioWidth : ratioHeight` that fits in a picture, centred,
 * with even sides. A ratio that is not a positive number gives the whole picture.
 */
export function centredCrop(
  width: number,
  height: number,
  ratioWidth: number,
  ratioHeight: number,
): Rect {
  const ratio = ratioWidth / ratioHeight;
  if (!(ratio > 0) || !Number.isFinite(ratio)) {
    return fitCrop({ x: 0, y: 0, width, height }, width, height);
  }
  let w = width;
  let h = w / ratio;
  if (h > height) {
    h = height;
    w = h * ratio;
  }
  const cw = Math.min(evenSize(w), evenSize(width));
  const ch = Math.min(evenSize(h), evenSize(height));
  return {
    x: Math.floor((width - cw) / 2),
    y: Math.floor((height - ch) / 2),
    width: cw,
    height: ch,
  };
}
