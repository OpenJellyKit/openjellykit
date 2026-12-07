import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** An sRGB color with channels and alpha from 0 to 1. */
export type Srgba = { r: number; g: number; b: number; alpha: number };
export type Srgb = { r: number; g: number; b: number };

const clamp01 = (value: number) => (value > 0 ? (value < 1 ? value : 1) : 0);

/** Longer than any real CSS color, short enough that parsing it is instant. */
const MAX_LENGTH = 200;

function parseHexDigits(hex: string): Srgba | null {
  if (!/^[0-9a-f]+$/i.test(hex)) return null;
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0]!, 16) / 15;
    const g = Number.parseInt(hex[1]!, 16) / 15;
    const b = Number.parseInt(hex[2]!, 16) / 15;
    const alpha = hex.length === 4 ? Number.parseInt(hex[3]!, 16) / 15 : 1;
    return { r, g, b, alpha };
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16) / 255;
    const g = Number.parseInt(hex.slice(2, 4), 16) / 255;
    const b = Number.parseInt(hex.slice(4, 6), 16) / 255;
    const alpha = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, alpha };
  }
  return null;
}

/**
 * Parses a hex color (`#rgb`, `#rgba`, `#rrggbb`, or `#rrggbbaa`, with or without `#`) into sRGB.
 * Throws a ToolError for empty, over-long, or non-hex input without pulling in the full CSS parser.
 */
export function parseHexColor(input: string): Srgba {
  const text = input.trim();
  if (!text) throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);
  const hex = text.startsWith('#') ? text.slice(1) : text;
  const parsed = parseHexDigits(hex);
  if (!parsed) throw new ToolError(s.notAColor(text), { detail: s.examples });
  return parsed;
}

const NUM_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const PCT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)%$/i;
const ANGLE_RE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/i;

const BASIC_KEYWORDS = new Map<string, Srgba>([
  ['transparent', { r: 0, g: 0, b: 0, alpha: 0 }],
  ['black', { r: 0, g: 0, b: 0, alpha: 1 }],
  ['white', { r: 1, g: 1, b: 1, alpha: 1 }],
  ['red', { r: 1, g: 0, b: 0, alpha: 1 }],
  ['green', { r: 0, g: 128 / 255, b: 0, alpha: 1 }],
  ['blue', { r: 0, g: 0, b: 1, alpha: 1 }],
  ['yellow', { r: 1, g: 1, b: 0, alpha: 1 }],
  ['cyan', { r: 0, g: 1, b: 1, alpha: 1 }],
  ['aqua', { r: 0, g: 1, b: 1, alpha: 1 }],
  ['magenta', { r: 1, g: 0, b: 1, alpha: 1 }],
  ['fuchsia', { r: 1, g: 0, b: 1, alpha: 1 }],
  ['gray', { r: 128 / 255, g: 128 / 255, b: 128 / 255, alpha: 1 }],
  ['grey', { r: 128 / 255, g: 128 / 255, b: 128 / 255, alpha: 1 }],
  ['silver', { r: 192 / 255, g: 192 / 255, b: 192 / 255, alpha: 1 }],
  ['maroon', { r: 128 / 255, g: 0, b: 0, alpha: 1 }],
  ['olive', { r: 128 / 255, g: 128 / 255, b: 0, alpha: 1 }],
  ['lime', { r: 0, g: 1, b: 0, alpha: 1 }],
  ['teal', { r: 0, g: 128 / 255, b: 128 / 255, alpha: 1 }],
  ['navy', { r: 0, g: 0, b: 128 / 255, alpha: 1 }],
  ['purple', { r: 128 / 255, g: 0, b: 128 / 255, alpha: 1 }],
  ['orange', { r: 1, g: 165 / 255, b: 0, alpha: 1 }],
]);

function parseAlphaToken(token: string, allowNone: boolean): number | null {
  if (allowNone && token.toLowerCase() === 'none') return 0;
  const pct = PCT_RE.exec(token);
  if (pct) {
    const value = Number(pct[1]);
    return Number.isFinite(value) ? clamp01(value / 100) : null;
  }
  if (NUM_RE.test(token)) {
    const value = Number(token);
    return Number.isFinite(value) ? clamp01(value) : null;
  }
  return null;
}

function splitFuncArgs(
  body: string,
): { channels: [string, string, string]; alpha: string | null; modern: boolean } | null {
  const trimmed = body.trim();
  if (!trimmed) return null;
  if (trimmed.includes(',')) {
    if (trimmed.includes('/')) return null;
    const parts = trimmed.split(',').map((part) => part.trim());
    if ((parts.length !== 3 && parts.length !== 4) || parts.some((p) => !p)) return null;
    return {
      channels: [parts[0]!, parts[1]!, parts[2]!],
      alpha: parts[3] ?? null,
      modern: false,
    };
  }
  const slashParts = trimmed.split('/');
  if (slashParts.length > 2) return null;
  const left = slashParts[0]!.trim().split(/\s+/);
  if (left.length !== 3) return null;
  let alpha: string | null = null;
  if (slashParts.length === 2) {
    const right = slashParts[1]!.trim();
    if (!right || /\s/.test(right)) return null;
    alpha = right;
  }
  return { channels: [left[0]!, left[1]!, left[2]!], alpha, modern: true };
}

function parseRgbFunc(body: string): Srgba | null {
  const args = splitFuncArgs(body);
  if (!args) return null;
  let sawPct = false;
  let sawNum = false;
  const values: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    const token = args.channels[i]!;
    if (args.modern && token.toLowerCase() === 'none') {
      values[i] = 0;
      continue;
    }
    const pct = PCT_RE.exec(token);
    if (pct) {
      sawPct = true;
      const value = Number(pct[1]);
      if (!Number.isFinite(value)) return null;
      values[i] = clamp01(value / 100);
      continue;
    }
    if (NUM_RE.test(token)) {
      sawNum = true;
      const value = Number(token);
      if (!Number.isFinite(value)) return null;
      values[i] = clamp01(value / 255);
      continue;
    }
    return null;
  }
  if (!args.modern && sawPct && sawNum) return null;
  const alpha = args.alpha === null ? 1 : parseAlphaToken(args.alpha, args.modern);
  if (alpha === null) return null;
  return { r: values[0], g: values[1], b: values[2], alpha };
}

function parseHue(token: string, allowNone: boolean): number | null {
  if (allowNone && token.toLowerCase() === 'none') return 0;
  const match = ANGLE_RE.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = match[2]?.toLowerCase();
  let deg = value;
  if (unit === 'rad') deg = (value * 180) / Math.PI;
  else if (unit === 'grad') deg = value * 0.9;
  else if (unit === 'turn') deg = value * 360;
  return ((deg % 360) + 360) % 360;
}

function parseHslPercent(token: string, allowUnitless: boolean): number | null {
  if (allowUnitless && token.toLowerCase() === 'none') return 0;
  const pct = PCT_RE.exec(token);
  if (pct) {
    const value = Number(pct[1]);
    return Number.isFinite(value) ? clamp01(value / 100) : null;
  }
  if (allowUnitless && NUM_RE.test(token)) {
    const value = Number(token);
    return Number.isFinite(value) ? clamp01(value / 100) : null;
  }
  return null;
}

function hslToSrgb(h: number, sat: number, light: number): Srgb {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const a = sat * Math.min(light, 1 - light);
    return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return { r: clamp01(channel(0)), g: clamp01(channel(8)), b: clamp01(channel(4)) };
}

function parseHslFunc(body: string): Srgba | null {
  const args = splitFuncArgs(body);
  if (!args) return null;
  const h = parseHue(args.channels[0], args.modern);
  const sat = parseHslPercent(args.channels[1], args.modern);
  const light = parseHslPercent(args.channels[2], args.modern);
  if (h === null || sat === null || light === null) return null;
  const alpha = args.alpha === null ? 1 : parseAlphaToken(args.alpha, args.modern);
  if (alpha === null) return null;
  const rgb = hslToSrgb(h, sat, light);
  return { r: rgb.r, g: rgb.g, b: rgb.b, alpha };
}

/**
 * Zero-dependency parser for common CSS sRGB colors: hex (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`,
 * with or without `#`), `rgb()`/`rgba()`, `hsl()`/`hsla()` (legacy comma and modern space/slash),
 * `transparent`, and the basic CSS 2.1 named colors.
 *
 * Throws `ToolError` on empty or over-long input (or malformed `#...` hex). Returns `null` for
 * extended named colors (e.g. `rebeccapurple`) or CSS Color 4 syntax (e.g. `oklch()`, `lab()`,
 * `color()`) so callers can lazily load the full parser only when needed.
 */
export function parseBasicCssColor(input: string): Srgba | null {
  const text = input.trim();
  if (!text) throw new ToolError(s.empty);
  if (text.length > MAX_LENGTH) throw new ToolError(s.tooLong);

  if (text.startsWith('#')) {
    const parsed = parseHexDigits(text.slice(1));
    if (!parsed) throw new ToolError(s.notAColor(text), { detail: s.examples });
    return parsed;
  }

  const lower = text.toLowerCase();
  const keyword = BASIC_KEYWORDS.get(lower);
  if (keyword) return { ...keyword };

  const bareHex = parseHexDigits(text);
  if (bareHex) return bareHex;

  if (lower.endsWith(')')) {
    const open = lower.indexOf('(');
    if (open > 0) {
      const fn = lower.slice(0, open);
      const body = text.slice(open + 1, -1);
      if (fn === 'rgb' || fn === 'rgba') return parseRgbFunc(body);
      if (fn === 'hsl' || fn === 'hsla') return parseHslFunc(body);
    }
  }

  return null;
}

/**
 * True when `input` looks like an extended CSS named color (`rebeccapurple`) or CSS Color 4
 * function (`oklch(...)`, `lab(...)`, `color(...)`) that warrants loading the full CSS color parser.
 */
export function couldBeExtendedCssColor(input: string): boolean {
  const text = input.trim();
  if (!text || text.length > MAX_LENGTH) return false;
  return /^[a-z]+$/i.test(text) || /^[a-z][a-z0-9-]*\([^()]*\)$/i.test(text);
}

/** Lower-case `#rrggbb`, alpha dropped. */
export function toHex(color: Srgb): string {
  const r = Math.round(clamp01(Number.isFinite(color.r) ? color.r : 0) * 255);
  const g = Math.round(clamp01(Number.isFinite(color.g) ? color.g : 0) * 255);
  const b = Math.round(clamp01(Number.isFinite(color.b) ? color.b : 0) * 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** Lays a translucent color over an opaque backdrop, as a browser paints it in sRGB. */
export function composite(top: Srgba, backdrop: Srgb): Srgb {
  const a = top.alpha;
  return {
    r: top.r * a + backdrop.r * (1 - a),
    g: top.g * a + backdrop.g * (1 - a),
    b: top.b * a + backdrop.b * (1 - a),
  };
}

const linear = (channel: number) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

/** WCAG 2 relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(color: Srgb): number {
  return 0.2126 * linear(color.r) + 0.7152 * linear(color.g) + 0.0722 * linear(color.b);
}

/** WCAG 2 contrast ratio, 1 to 21, in either order. */
export function contrastRatio(a: Srgb, b: Srgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white, whichever reads better on `background`. */
export function readableOn(background: Srgb): '#000000' | '#ffffff' {
  const black = contrastRatio(background, { r: 0, g: 0, b: 0 });
  const white = contrastRatio(background, { r: 1, g: 1, b: 1 });
  return black >= white ? '#000000' : '#ffffff';
}
