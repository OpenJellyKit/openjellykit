import { code } from '@/lib/strings';
import type { Options } from './options';

export type Size = { width: number; height: number };

/** A square on the canvas, with the radius of its corners (half its side for a circle). */
export type Box = { x: number; y: number; side: number; radius: number };

export type DrawRect = { x: number; y: number; width: number; height: number };

export type Shape = Options['shape'];

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;

/** Corner radius of the rounded shape, as a share of the side. */
export const ROUNDED_CORNER = 0.2;
export const MIN_SIDE = 16;
export const MAX_SIDE = 2048;

export function sideFor(size: string): number {
  const pixels = Math.round(Number(size));
  return Number.isFinite(pixels) ? clamp(pixels, MIN_SIDE, MAX_SIDE) : 800;
}

function cornerRadius(shape: Shape, side: number, outerSide: number, inset: number): number {
  if (shape === 'circle') return side / 2;
  if (shape === 'square') return 0;
  // Concentric with the outer corner, so the ring keeps an even width round the bend.
  return Math.max(0, outerSide * ROUNDED_CORNER - inset);
}

/**
 * The outer shape (the ring's outside edge) and the inner one the photo
 * fills. The ring is the difference between them.
 */
export function avatarGeometry(
  side: number,
  ringPercent: number,
  shape: Shape,
): { outer: Box; inner: Box; ring: number } {
  // Never let the ring eat more than a third of the picture.
  const ring = Math.min(side / 3, (side * clamp(ringPercent, 0, 15)) / 100);
  const innerSide = side - 2 * ring;
  return {
    outer: { x: 0, y: 0, side, radius: cornerRadius(shape, side, side, 0) },
    inner: {
      x: ring,
      y: ring,
      side: innerSide,
      radius: cornerRadius(shape, innerSide, side, ring),
    },
    ring,
  };
}

/**
 * Where to draw the photo so it covers `box` at 100% zoom. Zoom scales from
 * there; the focus values choose which part stays in view when the photo
 * overflows, or where it sits when it is smaller than the box.
 */
export function placePhoto(
  source: Size,
  box: Box,
  placement: Pick<Options, 'zoom' | 'focusX' | 'focusY'>,
): DrawRect {
  const cover = Math.max(box.side / source.width, box.side / source.height);
  const scale = cover * (clamp(placement.zoom, 10, 1000) / 100);
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    x: box.x + (box.side - width) * (clamp(placement.focusX, 0, 100) / 100) + 0,
    y: box.y + (box.side - height) * (clamp(placement.focusY, 0, 100) / 100) + 0,
    width,
    height,
  };
}

export function fileName(shape: Shape, side: number): string {
  return code`profile-picture-${shape}-${side}`;
}
