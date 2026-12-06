import { parseCssColor, toHex, toOklchParts, type Srgb } from '@/engines/css-color';
import { simulatePixels, simulateRgb } from '@/engines/color-vision';
import { ToolError } from '@/lib/errors';
import type { Kind, Options } from './options';
import { s } from './strings';

export const MAX_COLORS = 48;
/** Longest side of each image pane. Two panes side by side stay well under iOS's canvas cap. */
export const MAX_SIDE = 2048;
/** Space between the original and the simulated pane. */
export const GAP = 16;
export const SWATCH = { width: 240, height: 64 } as const;

/** Function notations keep their spaces; everything else splits on space, comma or semicolon. */
const TOKEN = /[a-z-]+\([^)]*\)|[^\s,;()]+/gi;

export function parsePalette(text: string): Srgb[] {
  const tokens = text.match(TOKEN) ?? [];
  if (!tokens.length) throw new ToolError(s.emptyPalette);
  if (tokens.length > MAX_COLORS) throw new ToolError(s.tooMany(tokens.length));
  return tokens.map((token, index) => {
    try {
      const color = parseCssColor(token);
      return { r: color.r, g: color.g, b: color.b };
    } catch {
      throw new ToolError(s.notAColor(index + 1, token));
    }
  });
}

export type Simulated = { original: string; simulated: string };

export function simulatePalette(colors: Srgb[], kind: Kind, severity: number): Simulated[] {
  return colors.map((color) => ({
    original: toHex(color),
    simulated: toHex(simulateRgb(color, kind, severity / 100)),
  }));
}

/** OKLab distance, where about 0.02 is the smallest difference most people notice. */
function distance(a: string, b: string): number {
  const p = toOklchParts(parseCssColor(a));
  const q = toOklchParts(parseCssColor(b));
  const toLab = (x: { l: number; c: number; h: number }) => [
    x.l,
    x.c * Math.cos((x.h * Math.PI) / 180),
    x.c * Math.sin((x.h * Math.PI) / 180),
  ];
  const [l1, a1, b1] = toLab(p) as [number, number, number];
  const [l2, a2, b2] = toLab(q) as [number, number, number];
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** Below this OKLab distance two simulated colors are called hard to tell apart. */
export const CONFUSABLE = 0.06;

/**
 * Pairs of palette colors that are clearly different to typical vision but
 * close together once simulated.
 */
export function confusablePairs(palette: Simulated[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < palette.length; i += 1) {
    for (let j = i + 1; j < palette.length; j += 1) {
      const a = palette[i]!;
      const b = palette[j]!;
      if (
        distance(a.original, b.original) >= CONFUSABLE * 1.5 &&
        distance(a.simulated, b.simulated) < CONFUSABLE
      ) {
        pairs.push([a.original, b.original]);
      }
    }
  }
  return pairs;
}

export type Size = { width: number; height: number };

/** The scaled size of one image pane. */
export function paneSize(source: Size): Size {
  const longest = Math.max(source.width, source.height, 1);
  const scale = Math.min(1, MAX_SIDE / longest);
  return {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
  };
}

export function canvasSize(options: Options, source: Size | null): Size {
  const side = options.layout === 'side';
  if (source) {
    const pane = paneSize(source);
    return { width: side ? pane.width * 2 + GAP : pane.width, height: pane.height };
  }
  let count = 1;
  try {
    count = parsePalette(options.palette).length;
  } catch {
    // The drawing step reports the problem; the size only needs to be sane.
  }
  return {
    width: side ? SWATCH.width * 2 + GAP : SWATCH.width,
    height: SWATCH.height * count,
  };
}

/** Simulates RGBA pixels in place. */
export function simulateImage(data: Uint8ClampedArray, options: Options): void {
  simulatePixels(data, options.kind, options.severity / 100);
}

export function kindName(kind: Kind, severity: number): string {
  if (severity >= 100) {
    return {
      protan: s.protanName,
      deutan: s.deutanName,
      tritan: s.tritanName,
      achroma: s.achromaName,
    }[kind];
  }
  const named = {
    protan: s.protanomalyName,
    deutan: s.deutanomalyName,
    tritan: s.tritanomalyName,
    achroma: s.partialAchromaName,
  }[kind];
  return named(Math.round(severity));
}

export function mappingText(palette: Simulated[]): string {
  return palette.map((entry) => `${entry.original} → ${entry.simulated}`).join('\n');
}

export function describe(options: Options): string {
  const kind = kindName(options.kind, options.severity);
  return options.layout === 'side' ? s.altSide(kind) : s.altOnly(kind);
}
