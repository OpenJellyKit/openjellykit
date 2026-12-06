import type { Pixels } from '@/engines/pixel-effects';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Rgba = { r: number; g: number; b: number; a: number };
export type Point = { x: number; y: number };

/** Pixels shown across the magnifier: an odd number, so one sits in the middle. */
export const LOUPE_SPAN = 11;

const clampInt = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.floor(Number.isFinite(v) ? v : min)));

/**
 * The colour at (x, y), or the average of the `size` × `size` square around it (clipped to the
 * picture). Colour is averaged weighted by opacity, so invisible pixels do not tint it.
 */
export function sampleColor(pixels: Pixels, x: number, y: number, size = 1): Rgba {
  const half = Math.floor(Math.max(1, size) / 2);
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let n = 0;
  for (let yy = Math.max(0, y - half); yy <= Math.min(pixels.height - 1, y + half); yy++) {
    for (let xx = Math.max(0, x - half); xx <= Math.min(pixels.width - 1, x + half); xx++) {
      const i = (yy * pixels.width + xx) * 4;
      const alpha = pixels.data[i + 3] ?? 0;
      r += (pixels.data[i] ?? 0) * alpha;
      g += (pixels.data[i + 1] ?? 0) * alpha;
      b += (pixels.data[i + 2] ?? 0) * alpha;
      a += alpha;
      n++;
    }
  }
  if (n === 0) return { r: 0, g: 0, b: 0, a: 0 };
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  return { r: Math.round(r / a), g: Math.round(g / a), b: Math.round(b / a), a: Math.round(a / n) };
}

const hex2 = (v: number) => clampInt(Math.round(v), 0, 255).toString(16).padStart(2, '0');

/** "#1a2b3c", or "#1a2b3c80" when the colour is not fully opaque. */
export function toHex({ r, g, b, a }: Rgba): string {
  return code`#${hex2(r)}${hex2(g)}${hex2(b)}${a < 255 ? hex2(a) : ''}`;
}

/** Hue in degrees, saturation and lightness in percent, all rounded to whole numbers. */
export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, Math.round(l * 100)];
  const sat = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  const hue = Math.round(h * 60 + 360) % 360;
  return [hue, Math.round(sat * 100), Math.round(l * 100)];
}

/** HSL (degrees, 0 to 1, 0 to 1) to RGB bytes. */
export function hslToRgb(h: number, sat: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1
      ? [c, x, 0]
      : hp < 2
        ? [x, c, 0]
        : hp < 3
          ? [0, c, x]
          : hp < 4
            ? [0, x, c]
            : hp < 5
              ? [x, 0, c]
              : [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

export type ColorText = { hex: string; rgb: string; hsl: string; alpha: number };

/** The colour written the ways CSS and design tools accept it. */
export function colorText(color: Rgba): ColorText {
  const { r, g, b, a } = color;
  const [h, sat, l] = rgbToHsl(r, g, b);
  const alpha = Math.round((a / 255) * 100) / 100;
  const opaque = a >= 255;
  return {
    hex: toHex(color),
    rgb: opaque ? code`rgb(${r}, ${g}, ${b})` : code`rgba(${r}, ${g}, ${b}, ${alpha})`,
    hsl: opaque ? code`hsl(${h}, ${sat}%, ${l}%)` : code`hsla(${h}, ${sat}%, ${l}%, ${alpha})`,
    alpha: Math.round((a / 255) * 100),
  };
}

/** Where on the picture a point on its on-screen box falls, in whole pixels, inside the picture. */
export function pointToPixel(
  offsetX: number,
  offsetY: number,
  box: { width: number; height: number },
  picture: { width: number; height: number },
): Point {
  const sx = box.width > 0 ? picture.width / box.width : 1;
  const sy = box.height > 0 ? picture.height / box.height : 1;
  return {
    x: clampInt(offsetX * sx, 0, picture.width - 1),
    y: clampInt(offsetY * sy, 0, picture.height - 1),
  };
}

/** A point moved by a key press, kept inside the picture. */
export function moveBy(
  point: Point,
  dx: number,
  dy: number,
  picture: { width: number; height: number },
): Point {
  return {
    x: clampInt(point.x + dx, 0, picture.width - 1),
    y: clampInt(point.y + dy, 0, picture.height - 1),
  };
}

/** The `span` × `span` pixels around a point, row by row; null where the square leaves the picture. */
export function loupeCells(
  pixels: Pixels,
  cx: number,
  cy: number,
  span = LOUPE_SPAN,
): (Rgba | null)[] {
  const half = Math.floor(span / 2);
  const cells: (Rgba | null)[] = [];
  for (let y = cy - half; y <= cy + half; y++) {
    for (let x = cx - half; x <= cx + half; x++) {
      if (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height) {
        cells.push(null);
        continue;
      }
      const i = (y * pixels.width + x) * 4;
      cells.push({
        r: pixels.data[i] ?? 0,
        g: pixels.data[i + 1] ?? 0,
        b: pixels.data[i + 2] ?? 0,
        a: pixels.data[i + 3] ?? 0,
      });
    }
  }
  return cells;
}

/** A picture to try the tool on: every hue from left to right, light at the top to dark below. */
export function makeSample(width = 480, height = 300): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const l = 0.92 - (y / Math.max(1, height - 1)) * 0.84;
    for (let x = 0; x < width; x++) {
      const [r, g, b] = hslToRgb((x / width) * 360, 0.85, l);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** What the result pane shows for a pick. */
export function pickReadout(color: Rgba, point: Point): Readout {
  const text = colorText(color);
  return {
    summary: { tone: 'neutral', text: s.picked(text.hex, point.x, point.y) },
    sections: [
      {
        kind: 'rows',
        rows: [
          { label: s.hex, value: text.hex, mono: true, copy: true },
          { label: s.rgb, value: text.rgb, mono: true, copy: true },
          { label: s.hsl, value: text.hsl, mono: true, copy: true },
          { label: s.alpha, value: s.percent(text.alpha), mono: true },
          { label: s.position, value: s.positionValue(point.x, point.y), mono: true },
        ],
      },
    ],
  };
}
