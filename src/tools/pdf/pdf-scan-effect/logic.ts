import { applyEffect, type Effect, type Pixels } from '@/engines/image-filters';
import { pdfFileName } from '@/engines/pdf-pages';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** iOS Safari draws nothing on a canvas over about 16.7 million pixels or 4,096 a side. */
export const MAX_SIDE = 4096;
export const MAX_PIXELS = 4096 * 4096;
/** Pages scanned in one run: every page becomes a JPEG held until the PDF is written. */
export const MAX_PAGES = 500;
/** JPEG quality of each page picture: a scanner's typical compression. */
export const JPEG_QUALITY = 0.8;

const TILT_DEGREES = { none: 0, slight: 0.6, strong: 1.6 } as const;

export type ScanSettings = {
  dpi: number;
  gray: boolean;
  /** Largest tilt either way, in degrees. */
  tilt: number;
  /** 0 to 100, for the grain effect. */
  grain: number;
  /** Blur radius in pixels at the chosen resolution. */
  blur: number;
};

/** The blur engine leaves a page untouched below this radius, so no softness goes below it. */
const MIN_BLUR = 0.6;

/**
 * Blur radius for a softness from 1 to 100: from just visible up to the blur
 * of a cheap sheet-fed scanner, 1.2 px at 150 dpi, scaled with the resolution.
 */
function softness(percent: number, dpi: number): number {
  if (percent === 0) return 0;
  return Math.max(MIN_BLUR, (MIN_BLUR + (0.6 * percent) / 100) * (dpi / 150));
}

export function scanSettings(options: Options): ScanSettings {
  const dpi = Number(options.dpi);
  const percent = (value: number) =>
    Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  return {
    dpi,
    gray: options.color === 'gray',
    tilt: TILT_DEGREES[options.tilt],
    // Full grain on the slider is a strong but still legible scan, not the effect's own maximum.
    grain: percent(options.noise) * 0.4,
    blur: softness(percent(options.blur), dpi),
  };
}

/** A small, fast, seeded generator (mulberry32), so a file scans the same way every time. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed from the file's name and size (FNV-1a), so the same file always gets the same scan. */
export function seedFor(name: string, size: number): number {
  let hash = 0x811c9dc5;
  for (const char of `${name}\u0000${size}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export type PagePlacement = {
  /** Clockwise, in degrees. */
  angle: number;
  /** Shift of the page on the scanner glass, in pixels. */
  dx: number;
  dy: number;
  /** Direction of the uneven lighting, in radians, and how much darker the far edge is (0 to 1). */
  shadeAngle: number;
  shade: number;
};

/** How one page lies on the glass: a little crooked, a little off-centre, lit a little unevenly. */
export function placePage(
  seed: number,
  page: number,
  settings: ScanSettings,
  width: number,
): PagePlacement {
  const random = seededRandom(seed ^ Math.imul(page + 1, 0x9e3779b1));
  const sign = random() < 0.5 ? -1 : 1;
  // Never perfectly straight unless asked: between 35% and 100% of the largest tilt.
  const angle = sign * settings.tilt * (0.35 + 0.65 * random());
  const nudge = settings.tilt === 0 ? 0 : width * 0.004;
  // `|| 0` turns a negative zero into zero.
  return {
    angle: angle || 0,
    dx: (random() * 2 - 1) * nudge || 0,
    dy: (random() * 2 - 1) * nudge || 0,
    shadeAngle: random() * Math.PI * 2,
    shade: 0.03 + 0.04 * random(),
  };
}

/**
 * The pixel size to draw a page at, and the scale from points: the chosen
 * resolution, reduced in proportion when a large page would pass what an
 * iPhone can draw.
 */
export function renderSize(
  widthPt: number,
  heightPt: number,
  dpi: number,
): { width: number; height: number; scale: number } {
  let scale = dpi / 72;
  const fit = Math.min(
    MAX_SIDE / (widthPt * scale),
    MAX_SIDE / (heightPt * scale),
    Math.sqrt(MAX_PIXELS / (widthPt * scale * heightPt * scale)),
  );
  if (fit < 1) scale *= fit;
  return {
    width: Math.max(1, Math.floor(widthPt * scale)),
    height: Math.max(1, Math.floor(heightPt * scale)),
    scale,
  };
}

/** Paper on a scanner is never pure white, and toner never pure black. */
export const PAPER = 238;
export const INK = 22;
/** The scanner lid, seen where a tilted page leaves the glass uncovered. */
export const LID = '#d8d8d4';

/**
 * Compresses the tones between ink and paper and darkens the page towards one
 * edge, as the lamp of a flatbed scanner does. Works in place.
 */
export function scannerTone(
  pixels: Pixels,
  placement: Pick<PagePlacement, 'shadeAngle' | 'shade'>,
): Pixels {
  const { data, width, height } = pixels;
  const table = new Uint8ClampedArray(256);
  for (let value = 0; value < 256; value += 1) table[value] = INK + (value * (PAPER - INK)) / 255;
  const cos = Math.cos(placement.shadeAngle);
  const sin = Math.sin(placement.shadeAngle);
  // Projections of the corners give the range the gradient runs over.
  const corners = [
    0,
    (width - 1) * cos,
    (height - 1) * sin,
    (width - 1) * cos + (height - 1) * sin,
  ];
  const low = Math.min(...corners);
  const span = Math.max(...corners) - low || 1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const t = (x * cos + y * sin - low) / span;
      const light = 1 - placement.shade * t;
      const i = (y * width + x) * 4;
      data[i] = (table[data[i] ?? 0] ?? 0) * light;
      data[i + 1] = (table[data[i + 1] ?? 0] ?? 0) * light;
      data[i + 2] = (table[data[i + 2] ?? 0] ?? 0) * light;
    }
  }
  return pixels;
}

/** The pixel effects of a scan, in order, from the settings. */
export function scanEffects(settings: ScanSettings, seed: number): Effect[] {
  const effects: Effect[] = [];
  if (settings.gray) effects.push({ kind: 'grayscale', mix: 'rec709' });
  if (settings.blur > 0) effects.push({ kind: 'blur', radius: settings.blur });
  if (settings.grain > 0) {
    effects.push({ kind: 'grain', amount: settings.grain, size: 1, color: !settings.gray, seed });
  }
  return effects;
}

/** Everything done to a page's pixels after it is placed on the glass. Works in place. */
export function roughen(
  pixels: Pixels,
  settings: ScanSettings,
  placement: PagePlacement,
  seed: number,
): Pixels {
  let out = pixels;
  for (const effect of scanEffects(settings, seed)) out = applyEffect(out, effect);
  return scannerTone(out, placement);
}

export function checkPageCount(pages: number): void {
  if (pages > MAX_PAGES) {
    throw new ToolError(s.tooManyPages(pages, MAX_PAGES), { detail: s.tooManyPagesDetail });
  }
}

export function outputName(name: string): string {
  return pdfFileName(name, s.suffix);
}

/** Collects page pictures into a new PDF, each at the size of the page it came from. */
export async function startScanPdf() {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  return {
    async addPage(jpeg: Uint8Array, widthPt: number, heightPt: number): Promise<void> {
      const image = await pdf.embedJpg(jpeg);
      pdf.addPage([widthPt, heightPt]).drawImage(image, {
        x: 0,
        y: 0,
        width: widthPt,
        height: heightPt,
      });
    },
    save: () => pdf.save(),
  };
}
