import { contrastRatio, parseHex, px, rule, shadowList, toHex } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

type Light = Options['light'];

/** Which way the dark shadow falls for each light position: away from the light. */
const AWAY: Record<Light, readonly [number, number]> = {
  'top-left': [1, 1],
  'top-right': [-1, 1],
  'bottom-right': [-1, -1],
  'bottom-left': [1, -1],
};

/** A gradient angle running from the lit corner to the opposite one. */
const GRADIENT_ANGLE: Record<Light, number> = {
  'top-left': 145,
  'top-right': 215,
  'bottom-right': 325,
  'bottom-left': 35,
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Moves every channel by the same share of the full range (positive is
 * lighter). A fixed step, rather than a mix towards white, keeps the highlight
 * visible on the pale grey surfaces soft UI is usually built on.
 */
function shift(hex: string, amount: number): string {
  const { r, g, b } = parseHex(hex);
  const step = amount * 255;
  return toHex({ r: r + step, g: g + step, b: b + step });
}

export function tones(options: Options): { base: string; dark: string; light: string } {
  const base = toHex(parseHex(options.color));
  const amount = clamp(options.intensity, 5, 50) / 100;
  return { base, dark: shift(base, -amount), light: shift(base, amount) };
}

export function background(options: Options): string {
  const { base } = tones(options);
  if (options.shape !== 'concave' && options.shape !== 'convex') return base;
  const half = clamp(options.intensity, 5, 50) / 200;
  const lighter = shift(base, half);
  const darker = shift(base, -half);
  const [from, to] = options.shape === 'convex' ? [lighter, darker] : [darker, lighter];
  return code`linear-gradient(${GRADIENT_ANGLE[options.light]}deg, ${from}, ${to})`;
}

export function shadowValue(options: Options): string {
  const { dark, light } = tones(options);
  const [sx, sy] = AWAY[options.light];
  const d = clamp(Math.round(options.distance), 1, 50);
  const blur = clamp(Math.round(options.blur), 0, 100);
  const inset = options.shape === 'pressed';
  return shadowList([
    { x: sx * d, y: sy * d, blur, color: dark, inset },
    { x: -sx * d, y: -sy * d, blur, color: light, inset },
  ]);
}

export function properties(options: Options): Record<string, string> {
  return {
    'border-radius': px(clamp(Math.round(options.radius), 0, 160)),
    background: background(options),
    'box-shadow': shadowValue(options),
  };
}

export function buildCss(options: Options): string {
  return rule('.neumorphic', properties(options));
}

/** Near white or black, one of the two shadows has nowhere to go and disappears. */
export function lostShadow(options: Options): 'light' | 'dark' | null {
  const { base, dark, light } = tones(options);
  if (contrastRatio(base, light) < 1.05) return 'light';
  if (contrastRatio(base, dark) < 1.05) return 'dark';
  return null;
}
