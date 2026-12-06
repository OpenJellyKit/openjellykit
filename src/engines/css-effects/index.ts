import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Rgb = { r: number; g: number; b: number };

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** "#0b7c78" or "#abc" to channels 0–255. Throws a ToolError for anything else. */
export function parseHex(hex: string): Rgb {
  const match = HEX.exec(hex.trim());
  if (!match?.[1]) throw new ToolError(s.notAColor(hex));
  let digits = match[1];
  if (digits.length === 3)
    digits = digits
      .split('')
      .map((digit) => digit + digit)
      .join('');
  const value = Number.parseInt(digits, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

const clampByte = (value: number) => Math.min(255, Math.max(0, Math.round(value)));

export function toHex({ r, g, b }: Rgb): string {
  return `#${[r, g, b].map((channel) => clampByte(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** A number for CSS: at most `digits` decimals, no trailing zeros, never "-0". */
export function num(value: number, digits = 2): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/** A length: "0" for zero, otherwise the number with its unit. */
export function px(value: number, unit = 'px'): string {
  const text = num(value);
  return text === '0' ? '0' : `${text}${unit}`;
}

/**
 * A color with opacity (0–1). Fully opaque colors stay as hex; others use the
 * comma form of rgba(), which every browser still in use understands.
 */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.min(1, Math.max(0, alpha));
  if (a >= 1) return toHex(parseHex(hex));
  const { r, g, b } = parseHex(hex);
  return code`rgba(${r}, ${g}, ${b}, ${num(a, 3)})`;
}

/** Straight sRGB mix: t = 0 gives `from`, t = 1 gives `to`. */
export function mix(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  const k = Math.min(1, Math.max(0, t));
  return toHex({ r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k });
}

/** Positive amounts (0–1) move towards white, negative towards black. */
export function shade(hex: string, amount: number): string {
  return amount >= 0 ? mix(hex, '#ffffff', amount) : mix(hex, '#000000', -amount);
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2 relative luminance. */
export function luminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2 contrast ratio between two opaque colors, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Whichever of the two candidates reads better on `background`. */
export function readableOn(background: string, dark = '#111111', light = '#ffffff'): string {
  return contrastRatio(background, dark) >= contrastRatio(background, light) ? dark : light;
}

export type ShadowLayer = {
  x: number;
  y: number;
  blur: number;
  /** Ignored for text-shadow, which has no spread. */
  spread?: number;
  color: string;
  inset?: boolean;
};

/** One layer of a box-shadow or text-shadow value. */
export function shadowLayer(layer: ShadowLayer, kind: 'box' | 'text' = 'box'): string {
  const parts = [px(layer.x), px(layer.y), px(Math.max(0, layer.blur))];
  if (kind === 'box' && layer.spread !== undefined && layer.spread !== 0) {
    parts.push(px(layer.spread));
  }
  parts.push(layer.color);
  if (kind === 'box' && layer.inset) parts.unshift('inset');
  return parts.join(' ');
}

/** A full shadow value; "none" when there are no layers. */
export function shadowList(layers: readonly ShadowLayer[], kind: 'box' | 'text' = 'box'): string {
  return layers.length === 0 ? 'none' : layers.map((layer) => shadowLayer(layer, kind)).join(', ');
}

/**
 * A small, fast, repeatable pseudo-random source (mulberry32). For shapes and
 * textures that must look the same every time a seed is chosen, never for secrets.
 */
export function seededRandom(seed: number): () => number {
  let state = Math.trunc(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** CSS declarations from a property map, one per line, in insertion order. */
export function declarations(properties: Readonly<Record<string, string>>, indent = ''): string {
  return Object.entries(properties)
    .map(([property, value]) => code`${indent}${property}: ${value};`)
    .join('\n');
}

/** A CSS rule: `selector { … }`. */
export function rule(selector: string, properties: Readonly<Record<string, string>>): string {
  return code`${selector} {\n${declarations(properties, '  ')}\n}`;
}

/** "box-shadow" -> "boxShadow"; "-webkit-backdrop-filter" -> "WebkitBackdropFilter". */
export function toStyleObject(
  properties: Readonly<Record<string, string>>,
): Record<string, string> {
  const style: Record<string, string> = {};
  for (const [property, value] of Object.entries(properties)) {
    const camel = property
      .replace(
        /^-(webkit|moz|ms)-/,
        (_, vendor: string) => `${vendor[0]?.toUpperCase()}${vendor.slice(1)}-`,
      )
      .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
    style[camel] = value;
  }
  return style;
}
