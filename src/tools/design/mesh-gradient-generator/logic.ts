import { parseCssColor } from '@/engines/css-color';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export const SIZES = {
  hd: { width: 1920, height: 1080 },
  qhd: { width: 2560, height: 1440 },
  uhd: { width: 3840, height: 2160 },
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1920 },
  social: { width: 1200, height: 630 },
} as const;

export type Point = { color: string; x: number; y: number };
/** An 8-bit color and the opacity at a position from the center (0) to the edge (1). */
export type Stop = { at: number; alpha: number };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export function sizeOf(options: Options): { width: number; height: number } {
  return SIZES[options.size] ?? SIZES.hd;
}

/** The active color points, bottom layer first. */
export function points(options: Options): Point[] {
  const count = clamp(Math.round(Number(options.count)), 2, 5);
  const all: Point[] = [
    { color: options.color1, x: options.x1, y: options.y1 },
    { color: options.color2, x: options.x2, y: options.y2 },
    { color: options.color3, x: options.x3, y: options.y3 },
    { color: options.color4, x: options.x4, y: options.y4 },
    { color: options.color5, x: options.x5, y: options.y5 },
  ];
  return all
    .slice(0, count)
    .map((point) => ({ color: point.color, x: clamp(point.x, 0, 100), y: clamp(point.y, 0, 100) }));
}

/**
 * Opacity falls off along a smoothstep curve rather than a straight line, which
 * hides the edge of each color and is what makes the blend look soft.
 */
export const STOPS: readonly Stop[] = [0, 0.25, 0.5, 0.75, 1].map((at) => ({
  at,
  alpha: Math.round((1 - at * at * (3 - 2 * at)) * 1000) / 1000,
}));

/** 8-bit channels of a CSS color; translucency is ignored, the stops supply it. */
export function channels(color: string): [number, number, number] {
  const parsed = parseCssColor(color);
  return [Math.round(parsed.r * 255), Math.round(parsed.g * 255), Math.round(parsed.b * 255)];
}

export function rgba(color: string, alpha: number): string {
  const [r, g, b] = channels(color);
  return code`rgb(${r} ${g} ${b} / ${alpha})`;
}

function layer(point: Point, spread: number): string {
  const stops = STOPS.map((stop) => code`${rgba(point.color, stop.alpha)} ${stop.at * 100}%`);
  return code`radial-gradient(ellipse ${spread}% ${spread}% at ${point.x}% ${point.y}%, ${stops.join(', ')})`;
}

/** The background-image value. CSS paints its first layer on top, so the order is reversed. */
export function gradientValue(options: Options): string {
  const spread = clamp(options.spread, 1, 400);
  return points(options)
    .reverse()
    .map((point) => layer(point, spread))
    .join(',\n    ');
}

export function buildCss(options: Options): string {
  const [r, g, b] = channels(options.background);
  return code`.mesh-gradient {\n  background-color: rgb(${r} ${g} ${b});\n  background-image:\n    ${gradientValue(options)};\n}\n`;
}

export function describeMesh(options: Options): string {
  const active = points(options);
  return s.alt(
    active.length,
    options.background,
    active.map((point) => s.at(point.color, point.x, point.y)).join('; '),
  );
}
