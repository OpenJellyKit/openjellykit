import { simulatePixels, simulateRgb } from '@/engines/color-vision';
import { parseHexColor, toHex, toOklchParts, type Srgb } from '@/engines/css-color';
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

export type ColorParser = (token: string) => Srgb;

/**
 * Parses a palette using the supplied color parser. Throws a localized ToolError
 * for empty input, too many entries, or an unrecognised token.
 */
export function parsePaletteWith(text: string, parseColor: ColorParser): Srgb[] {
  const tokens = text.match(TOKEN) ?? [];
  if (!tokens.length) throw new ToolError(s.emptyPalette);
  if (tokens.length > MAX_COLORS) throw new ToolError(s.tooMany(tokens.length));
  return tokens.map((token, index) => {
    try {
      const color = parseColor(token);
      return { r: color.r, g: color.g, b: color.b };
    } catch {
      throw new ToolError(s.notAColor(index + 1, token));
    }
  });
}

/**
 * Fast zero-dependency hex parser for the common case where every token is hex.
 * Returns `null` when any token needs the full CSS Color 4 parser (e.g. `rgb()`, `oklch()`, names).
 */
export function tryParseHexPalette(text: string): Srgb[] | null {
  const tokens = text.match(TOKEN) ?? [];
  if (!tokens.length) throw new ToolError(s.emptyPalette);
  if (tokens.length > MAX_COLORS) throw new ToolError(s.tooMany(tokens.length));
  const colors: Srgb[] = [];
  for (const token of tokens) {
    try {
      const color = parseHexColor(token);
      colors.push({ r: color.r, g: color.g, b: color.b });
    } catch {
      return null;
    }
  }
  return colors;
}

export type Simulated = { original: string; simulated: string };

export function simulatePalette(colors: Srgb[], kind: Kind, severity: number): Simulated[] {
  return colors.map((color) => ({
    original: toHex(color),
    simulated: toHex(simulateRgb(color, kind, severity / 100)),
  }));
}

/** Converts a hex color string to OKLab `(L, a, b)` once for fast pairwise distance checks. */
function toOklab(color: string): [number, number, number] {
  const srgb = parseHexColor(color);
  const { l, c, h } = toOklchParts(srgb);
  const rad = (h * Math.PI) / 180;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
}

/** Below this OKLab distance two simulated colors are called hard to tell apart. */
export const CONFUSABLE = 0.06;

/**
 * Pairs of palette colors that are clearly different to typical vision but
 * close together once simulated.
 */
export function confusablePairs(palette: Simulated[]): [string, string][] {
  const n = palette.length;
  if (n < 2) return [];
  const origLabs = palette.map((entry) => toOklab(entry.original));
  const simLabs = palette.map((entry) => toOklab(entry.simulated));
  const origMinSq = (CONFUSABLE * 1.5) ** 2;
  const simMaxSq = CONFUSABLE ** 2;
  const pairs: [string, string][] = [];
  for (let i = 0; i < n; i += 1) {
    const [ol1, oa1, ob1] = origLabs[i]!;
    const [sl1, sa1, sb1] = simLabs[i]!;
    for (let j = i + 1; j < n; j += 1) {
      const [ol2, oa2, ob2] = origLabs[j]!;
      const odL = ol1 - ol2;
      const odA = oa1 - oa2;
      const odB = ob1 - ob2;
      if (odL * odL + odA * odA + odB * odB < origMinSq) continue;
      const [sl2, sa2, sb2] = simLabs[j]!;
      const sdL = sl1 - sl2;
      const sdA = sa1 - sa2;
      const sdB = sb1 - sb2;
      if (sdL * sdL + sdA * sdA + sdB * sdB < simMaxSq) {
        pairs.push([palette[i]!.original, palette[j]!.original]);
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

export function canvasSizeForCount(options: Options, source: Size | null, count: number): Size {
  const side = options.layout === 'side';
  if (source) {
    const pane = paneSize(source);
    return { width: side ? pane.width * 2 + GAP : pane.width, height: pane.height };
  }
  return {
    width: side ? SWATCH.width * 2 + GAP : SWATCH.width,
    height: SWATCH.height * Math.max(1, count),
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
