import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { clampNumber, LUMA, rowTicker, type Pixels, type Progress } from './pixels';
import { s } from './strings';

export type HalftoneOptions = {
  /** Distance between dot centres in px, 2 to 200. */
  cell: number;
  /** Screen angle in degrees, clockwise. */
  angle: number;
};

/** Dots in image pixels: `dots` holds x, y, radius for each of `count` dots. */
export type Halftone = {
  width: number;
  height: number;
  cell: number;
  count: number;
  dots: Float32Array;
};

/** Most dots a halftone may have: a screen past this is too fine to be worth drawing. */
export const MAX_DOTS = 4_000_000;
/** Most dots an SVG may hold: each costs about 40 bytes of markup and the file must still open. */
export const MAX_SVG_DOTS = 400_000;

/** Samples per cell side: 4 × 4 points average the ink coverage under each dot. */
const SAMPLES = 4;
const SAMPLE_COUNT = SAMPLES * SAMPLES;
const DOT_LUT_STEPS = 4096;
const INV_255_SQ = 1 / (255 * 255);
const INV_FULL_CELL_DARK = 1 / (SAMPLE_COUNT * 255 * 255);

let dotRadiusTable: Float32Array | null = null;

function getDotRadiusTable(): Float32Array {
  if (dotRadiusTable) return dotRadiusTable;
  const table = new Float32Array(DOT_LUT_STEPS + 1);
  for (let i = 0; i <= DOT_LUT_STEPS; i++) {
    table[i] = dotRadius(i / DOT_LUT_STEPS);
  }
  dotRadiusTable = table;
  return table;
}

/** Fast O(1) dot radius lookup using a 4096-step Float32Array LUT with linear interpolation. */
function dotRadiusFast(darkness: number, table: Float32Array): number {
  if (!(darkness > 0)) return 0;
  if (darkness >= 1) return Math.SQRT1_2;
  const pos = darkness * DOT_LUT_STEPS;
  const idx = pos | 0;
  const frac = pos - idx;
  const lo = table[idx] ?? 0;
  const hi = table[idx + 1] ?? Math.SQRT1_2;
  return lo + (hi - lo) * frac;
}

/** Ink a grid of dots of radius `r` (in cell widths) leaves on each cell, while 0.5 ≤ r ≤ √½. */
function overlappingCoverage(r: number): number {
  // Each dot overlaps its four neighbours in a lens; each lens is shared by two cells.
  const lens = 2 * r * r * Math.acos(1 / (2 * r)) - 0.5 * Math.sqrt(4 * r * r - 1);
  return Math.PI * r * r - 2 * lens;
}

/**
 * Dot radius, in cell widths, that inks `darkness` (0 to 1) of every cell. Up to π/4 the dots do
 * not touch and the area is πr²; past it they overlap, so the radius is found by bisection on the
 * real coverage, reaching √½ (the cell corners) at full darkness, where the ink is solid.
 */
export function dotRadius(darkness: number): number {
  if (darkness <= Math.PI / 4) return Math.sqrt(Math.max(0, darkness) / Math.PI);
  if (darkness >= 1) return Math.SQRT1_2;
  let low = 0.5;
  let high = Math.SQRT1_2;
  for (let step = 0; step < 30; step++) {
    const mid = (low + high) / 2;
    if (overlappingCoverage(mid) < darkness) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/**
 * Lays a rotated grid over the image and gives each grid point a dot that inks the share of its
 * cell that is dark (see `dotRadius`), so a fully dark area is solid ink. Transparent pixels count
 * as paper.
 */
export function halftone(pixels: Pixels, options: HalftoneOptions, progress?: Progress): Halftone {
  const { width: w, height: h, data } = pixels;
  const cell = clampNumber(options.cell, 2, 200, 8);
  const theta = (clampNumber(options.angle, -360, 360, 45) * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const cx = w / 2;
  const cy = h / 2;
  const reach = Math.ceil(Math.hypot(w, h) / 2 / cell) + 1;
  const maxR = cell * Math.SQRT1_2;
  const estimate = Math.ceil(((w + 2 * maxR) * (h + 2 * maxR)) / (cell * cell));
  if (estimate > MAX_DOTS) throw new ToolError(s.tooManyDots(estimate, MAX_DOTS));

  // Precompute invariant rotated 4×4 sample offsets and interior bounds.
  const sampleDx = new Float64Array(SAMPLE_COUNT);
  const sampleDy = new Float64Array(SAMPLE_COUNT);
  let maxSampleDx = 0;
  let maxSampleDy = 0;
  let sAt = 0;
  for (let sy = 0; sy < SAMPLES; sy++) {
    const dv = ((sy + 0.5) / SAMPLES - 0.5) * cell;
    for (let sx = 0; sx < SAMPLES; sx++) {
      const du = ((sx + 0.5) / SAMPLES - 0.5) * cell;
      const dx = du * cos - dv * sin;
      const dy = du * sin + dv * cos;
      sampleDx[sAt] = dx;
      sampleDy[sAt] = dy;
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);
      if (adx > maxSampleDx) maxSampleDx = adx;
      if (ady > maxSampleDy) maxSampleDy = ady;
      sAt++;
    }
  }
  const innerMinX = maxSampleDx + 1e-6;
  const innerMaxX = w - maxSampleDx - 1e-6;
  const innerMinY = maxSampleDy + 1e-6;
  const innerMaxY = h - maxSampleDy - 1e-6;

  const lumaR = LUMA[0];
  const lumaG = LUMA[1];
  const lumaB = LUMA[2];
  const cellCos = cell * cos;
  const cellSin = cell * sin;
  const radiusLut = getDotRadiusTable();
  const minX = -maxR;
  const minY = -maxR;
  const maxX = w + maxR;
  const maxY = h + maxR;

  let dots = new Float32Array(Math.max(16, estimate + 4 * reach) * 3);
  let count = 0;
  const tick = rowTicker(2 * reach + 1, progress);
  for (let j = -reach; j <= reach; j++) {
    tick(j + reach);
    const rowX = cx - j * cellSin;
    const rowY = cy + j * cellCos;
    for (let i = -reach; i <= reach; i++) {
      const x = rowX + i * cellCos;
      const y = rowY + i * cellSin;
      if (x < minX || y < minY || x > maxX || y > maxY) continue;
      let darkness: number;
      if (x >= innerMinX && x < innerMaxX && y >= innerMinY && y < innerMaxY) {
        let dark = 0;
        for (let sIdx = 0; sIdx < SAMPLE_COUNT; sIdx++) {
          const px = (x + (sampleDx[sIdx] ?? 0)) | 0;
          const py = (y + (sampleDy[sIdx] ?? 0)) | 0;
          const k = (py * w + px) << 2;
          const a = data[k + 3] ?? 0;
          if (a !== 0) {
            dark +=
              (255 -
                (lumaR * (data[k] ?? 0) +
                  lumaG * (data[k + 1] ?? 0) +
                  lumaB * (data[k + 2] ?? 0))) *
              a;
          }
        }
        darkness = dark * INV_FULL_CELL_DARK;
      } else {
        let dark = 0;
        let inside = 0;
        for (let sIdx = 0; sIdx < SAMPLE_COUNT; sIdx++) {
          const px = Math.floor(x + (sampleDx[sIdx] ?? 0));
          const py = Math.floor(y + (sampleDy[sIdx] ?? 0));
          if (px < 0 || py < 0 || px >= w || py >= h) continue;
          const k = (py * w + px) << 2;
          const a = data[k + 3] ?? 0;
          if (a !== 0) {
            dark +=
              (255 -
                (lumaR * (data[k] ?? 0) +
                  lumaG * (data[k + 1] ?? 0) +
                  lumaB * (data[k + 2] ?? 0))) *
              a;
          }
          inside++;
        }
        if (inside === 0) continue;
        darkness = (dark * INV_255_SQ) / inside;
      }
      const r = cell * dotRadiusFast(darkness, radiusLut);
      if (r < 0.05) continue;
      const outAt = count * 3;
      if (outAt + 3 > dots.length) {
        const grown = new Float32Array(dots.length * 2);
        grown.set(dots);
        dots = grown;
      }
      dots[outAt] = x;
      dots[outAt + 1] = y;
      dots[outAt + 2] = r;
      count++;
    }
  }
  return { width: w, height: h, cell, count, dots: dots.slice(0, count * 3) };
}

const HEX = /^#[0-9a-f]{6}$/i;

/** A colour from a colour field, refused unless it is plain `#rrggbb` (it goes into markup). */
export function checkColor(color: string): string {
  if (!HEX.test(color)) throw new ToolError(s.badColor(color));
  return color.toLowerCase();
}

const fixed = (n: number) => String(Math.round(n * 100) / 100);

/** The halftone as an SVG document. `paper` null leaves the background transparent. */
export function halftoneSvg(
  result: Halftone,
  colors: { ink: string; paper: string | null },
): string {
  if (result.count > MAX_SVG_DOTS)
    throw new ToolError(s.tooManySvgDots(result.count, MAX_SVG_DOTS));
  const ink = checkColor(colors.ink);
  const paper = colors.paper === null ? null : checkColor(colors.paper);
  const { width: w, height: h, dots } = result;
  const parts: string[] = [
    code`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`,
  ];
  if (paper) parts.push(code`<rect width="${w}" height="${h}" fill="${paper}"/>`);
  parts.push(code`<g fill="${ink}">`);
  for (let k = 0; k < result.count; k++) {
    parts.push(
      code`<circle cx="${fixed(dots[k * 3] ?? 0)}" cy="${fixed(dots[k * 3 + 1] ?? 0)}" r="${fixed(dots[k * 3 + 2] ?? 0)}"/>`,
    );
  }
  parts.push(code`</g></svg>`);
  return parts.join('');
}
