import { fitScale } from '@/engines/image-canvas';
import { anchorOf, rotatedBounds, type Position } from '@/engines/image-text-layer';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Size = { width: number; height: number };
export type Blend = Options['blend'];

export const FILE_NAME = code`overlay`;

/** The canvas operation for each blend mode: the canvas's own names, with Normal as source-over. */
export function compositeOperation(blend: Blend): GlobalCompositeOperation {
  return blend === 'normal' ? 'source-over' : blend;
}

const clamp = (value: number, min: number, max: number, fallback: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export type OverlayPlan = Size & {
  /** 1 when the base picture is drawn at its own size. */
  scale: number;
  /** The top picture in output pixels: its centre, its unturned size and its clockwise turn. */
  top: { centerX: number; centerY: number; width: number; height: number; rotation: number } | null;
};

/**
 * Where the top picture goes on the base. Its width is a share of the base's width; the box that
 * holds it once turned is anchored at one of nine positions, then moved by the offsets (shares
 * of the base's width and height). The output keeps the base's size unless the canvas cannot.
 */
export function planOverlay(
  base: Size,
  top: Size | null,
  options: Pick<Options, 'position' | 'offsetX' | 'offsetY' | 'scale' | 'rotation'>,
  maxPixels: number,
): OverlayPlan {
  const scale = fitScale(base, maxPixels);
  const width = Math.max(1, Math.round(base.width * scale));
  const height = Math.max(1, Math.round(base.height * scale));
  if (!top || top.width <= 0 || top.height <= 0) return { width, height, scale, top: null };

  const kx = width / Math.max(1, base.width);
  const ky = height / Math.max(1, base.height);
  const topWidth = (base.width * clamp(options.scale, 1, 300, 50)) / 100;
  const topHeight = (topWidth * top.height) / top.width;
  const rotation = clamp(options.rotation, -180, 180, 0);
  const bounds = rotatedBounds({ width: topWidth, height: topHeight }, rotation);
  const anchor = anchorOf(options.position as Position);
  const left = anchor.x * (base.width - bounds.width);
  const upper = anchor.y * (base.height - bounds.height);
  const centerX =
    left + bounds.width / 2 + (base.width * clamp(options.offsetX, -100, 100, 0)) / 100;
  const centerY =
    upper + bounds.height / 2 + (base.height * clamp(options.offsetY, -100, 100, 0)) / 100;
  return {
    width,
    height,
    scale,
    top: {
      centerX: centerX * kx,
      centerY: centerY * ky,
      width: topWidth * kx,
      height: topHeight * ky,
      rotation,
    },
  };
}

/* The arithmetic below is the W3C Compositing and Blending Level 1 model the canvas implements.
   The tool draws with the canvas; these functions state what it computes, and the tests (unit
   and in each browser) hold the canvas to them. Channels are 0 to 1. */

type Rgb = [number, number, number];

const SEPARABLE: Partial<Record<Blend, (cb: number, cs: number) => number>> = {
  normal: (_cb, cs) => cs,
  multiply: (cb, cs) => cb * cs,
  screen: (cb, cs) => cb + cs - cb * cs,
  overlay: (cb, cs) => hardLight(cs, cb),
  darken: (cb, cs) => Math.min(cb, cs),
  lighten: (cb, cs) => Math.max(cb, cs),
  'color-dodge': (cb, cs) => (cb === 0 ? 0 : cs >= 1 ? 1 : Math.min(1, cb / (1 - cs))),
  'color-burn': (cb, cs) => (cb >= 1 ? 1 : cs <= 0 ? 0 : 1 - Math.min(1, (1 - cb) / cs)),
  'hard-light': (cb, cs) => hardLight(cb, cs),
  'soft-light': (cb, cs) => {
    if (cs <= 0.5) return cb - (1 - 2 * cs) * cb * (1 - cb);
    const d = cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb);
    return cb + (2 * cs - 1) * (d - cb);
  },
  difference: (cb, cs) => Math.abs(cb - cs),
  exclusion: (cb, cs) => cb + cs - 2 * cb * cs,
};

function hardLight(cb: number, cs: number): number {
  return cs <= 0.5 ? cb * 2 * cs : cb + (2 * cs - 1) - cb * (2 * cs - 1);
}

const lum = ([r, g, b]: Rgb) => 0.3 * r + 0.59 * g + 0.11 * b;

function clipColor(color: Rgb): Rgb {
  const l = lum(color);
  const n = Math.min(...color);
  const x = Math.max(...color);
  let out = color;
  if (n < 0) out = out.map((c) => l + ((c - l) * l) / (l - n)) as Rgb;
  if (x > 1) out = out.map((c) => l + ((c - l) * (1 - l)) / (x - l)) as Rgb;
  return out;
}

function setLum(color: Rgb, l: number): Rgb {
  const d = l - lum(color);
  return clipColor(color.map((c) => c + d) as Rgb);
}

const sat = (color: Rgb) => Math.max(...color) - Math.min(...color);

function setSat(color: Rgb, s: number): Rgb {
  const max = Math.max(...color);
  const min = Math.min(...color);
  if (max === min) return [0, 0, 0];
  return color.map((c) => ((c - min) * s) / (max - min)) as Rgb;
}

/** The blend function B(Cb, Cs) of a mode, for one pixel's colour. */
export function blendColor(blend: Blend, backdrop: Rgb, source: Rgb): Rgb {
  const separable = SEPARABLE[blend];
  if (separable) return backdrop.map((cb, i) => separable(cb, source[i] ?? 0)) as Rgb;
  switch (blend) {
    case 'hue':
      return setLum(setSat(source, sat(backdrop)), lum(backdrop));
    case 'saturation':
      return setLum(setSat(backdrop, sat(source)), lum(backdrop));
    case 'color':
      return setLum(source, lum(backdrop));
    default:
      return setLum(backdrop, lum(source));
  }
}

export type Rgba8 = [number, number, number, number];

/**
 * One pixel of the result: `source` (straight RGBA, 0 to 255) blended onto `backdrop` with the
 * mode, at `opacity` (0 to 1), then composited source-over.
 */
export function blendPixel(backdrop: Rgba8, source: Rgba8, blend: Blend, opacity = 1): Rgba8 {
  const ab = backdrop[3] / 255;
  const as = (source[3] / 255) * clamp(opacity, 0, 1, 1);
  const cb: Rgb = [backdrop[0] / 255, backdrop[1] / 255, backdrop[2] / 255];
  const cs: Rgb = [source[0] / 255, source[1] / 255, source[2] / 255];
  const mixed = blendColor(blend, cb, cs);
  const ao = as + ab * (1 - as);
  if (ao === 0) return [0, 0, 0, 0];
  const channel = (i: 0 | 1 | 2) => {
    const blended = (1 - ab) * cs[i] + ab * mixed[i];
    const premultiplied = as * blended + (1 - as) * ab * cb[i];
    return Math.round(Math.min(1, Math.max(0, premultiplied / ao)) * 255);
  };
  return [channel(0), channel(1), channel(2), Math.round(ao * 255)];
}
