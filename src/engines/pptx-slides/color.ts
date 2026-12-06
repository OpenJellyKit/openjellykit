/**
 * DrawingML colours: sRGB, scheme (theme) colours through the master's colour
 * map, system and preset colours, and the modifiers PowerPoint writes most
 * (luminance, tint, shade, saturation, alpha).
 */
import type { Paint, Rgb } from './model';
import { attr, child, children, intAttr, type El } from './xml';

export type ColorContext = {
  /** Theme colours by scheme name: dk1, lt1, dk2, lt2, accent1…6, hlink, folHlink. */
  theme: ReadonlyMap<string, Rgb>;
  /** bg1, tx1, bg2, tx2 (and accents) to theme names. */
  map: ReadonlyMap<string, string>;
  /** The colour a style reference supplies for `phClr`. */
  placeholder?: Paint;
};

const COLOR_ELEMENTS = new Set([
  'a:srgbClr',
  'a:schemeClr',
  'a:sysClr',
  'a:prstClr',
  'a:scrgbClr',
  'a:hslClr',
]);

const PRESET: Readonly<Record<string, string>> = {
  black: '000000',
  white: 'FFFFFF',
  red: 'FF0000',
  green: '008000',
  lime: '00FF00',
  blue: '0000FF',
  yellow: 'FFFF00',
  cyan: '00FFFF',
  magenta: 'FF00FF',
  gray: '808080',
  grey: '808080',
  silver: 'C0C0C0',
  maroon: '800000',
  navy: '000080',
  olive: '808000',
  purple: '800080',
  teal: '008080',
  orange: 'FFA500',
  darkGray: 'A9A9A9',
  lightGray: 'D3D3D3',
  darkBlue: '00008B',
  darkRed: '8B0000',
  darkGreen: '006400',
};

export const BLACK: Paint = { rgb: [0, 0, 0], alpha: 1 };
export const WHITE: Paint = { rgb: [1, 1, 1], alpha: 1 };

export function hexToRgb(hex: string | undefined): Rgb | null {
  if (!hex || !/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  const value = parseInt(hex, 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function rgbToHex(rgb: Rgb): string {
  return rgb
    .map((channel) =>
      Math.round(Math.min(1, Math.max(0, channel)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase();
}

type Hsl = [number, number, number];

export function rgbToHsl([r, g, b]: Rgb): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const sat = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [(h * 60 + 360) % 360, sat, l];
}

export function hslToRgb([h, sat, l]: Hsl): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const sector = Math.floor(h / 60) % 6;
  const [r, g, b] =
    sector === 0
      ? [c, x, 0]
      : sector === 1
        ? [x, c, 0]
        : sector === 2
          ? [0, c, x]
          : sector === 3
            ? [0, x, c]
            : sector === 4
              ? [x, 0, c]
              : [c, 0, x];
  return [r + m, g + m, b + m];
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Applies the modifier children of a colour element. Values are in 1/1000 of a percent. */
function applyModifiers(base: Rgb, element: El, alpha: number): Paint {
  let rgb: Rgb = base;
  let opacity = alpha;
  for (const modifier of element.children) {
    const value = intAttr(modifier, 'val');
    if (value === undefined) continue;
    const fraction = value / 100_000;
    switch (modifier.name) {
      case 'a:lumMod': {
        const [h, sat, l] = rgbToHsl(rgb);
        rgb = hslToRgb([h, sat, clamp01(l * fraction)]);
        break;
      }
      case 'a:lumOff': {
        const [h, sat, l] = rgbToHsl(rgb);
        rgb = hslToRgb([h, sat, clamp01(l + fraction)]);
        break;
      }
      case 'a:satMod': {
        const [h, sat, l] = rgbToHsl(rgb);
        rgb = hslToRgb([h, clamp01(sat * fraction), l]);
        break;
      }
      case 'a:tint':
        rgb = rgb.map((channel) => 1 - (1 - channel) * clamp01(fraction)) as unknown as Rgb;
        break;
      case 'a:shade':
        rgb = rgb.map((channel) => channel * clamp01(fraction)) as unknown as Rgb;
        break;
      case 'a:alpha':
        opacity = clamp01(fraction);
        break;
      case 'a:alphaMod':
        opacity = clamp01(opacity * fraction);
        break;
      default:
        break;
    }
  }
  return { rgb: rgb.map(clamp01) as unknown as Rgb, alpha: opacity };
}

/** A scheme colour name resolved through the colour map to a theme colour. */
function schemeColor(name: string, context: ColorContext): Paint | null {
  if (name === 'phClr') return context.placeholder ?? null;
  const mapped = context.map.get(name) ?? name;
  const rgb = context.theme.get(mapped);
  return rgb ? { rgb, alpha: 1 } : null;
}

/** The colour of one colour element (`a:srgbClr` and its kin), modifiers applied. */
export function colorOf(element: El, context: ColorContext): Paint | null {
  let base: Paint | null = null;
  switch (element.name) {
    case 'a:srgbClr': {
      const rgb = hexToRgb(attr(element, 'val'));
      base = rgb ? { rgb, alpha: 1 } : null;
      break;
    }
    case 'a:schemeClr':
      base = schemeColor(attr(element, 'val') ?? '', context);
      break;
    case 'a:sysClr': {
      const rgb =
        hexToRgb(attr(element, 'lastClr')) ??
        (attr(element, 'val') === 'window' ? [1, 1, 1] : [0, 0, 0]);
      base = { rgb, alpha: 1 };
      break;
    }
    case 'a:prstClr': {
      const rgb = hexToRgb(PRESET[attr(element, 'val') ?? '']);
      base = rgb ? { rgb, alpha: 1 } : null;
      break;
    }
    case 'a:scrgbClr': {
      // Linear-light percentages, to sRGB.
      const channel = (name: string) => {
        const linear = clamp01((intAttr(element, name) ?? 0) / 100_000);
        return linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
      };
      base = { rgb: [channel('r'), channel('g'), channel('b')], alpha: 1 };
      break;
    }
    case 'a:hslClr': {
      const hue = (intAttr(element, 'hue') ?? 0) / 60_000;
      const sat = clamp01((intAttr(element, 'sat') ?? 0) / 100_000);
      const lum = clamp01((intAttr(element, 'lum') ?? 0) / 100_000);
      base = { rgb: hslToRgb([((hue % 360) + 360) % 360, sat, lum]), alpha: 1 };
      break;
    }
    default:
      return null;
  }
  return base ? applyModifiers(base.rgb, element, base.alpha) : null;
}

/** The colour held by a container such as `a:solidFill`, `a:buClr` or `a:fontRef`. */
export function colorIn(container: El | undefined, context: ColorContext): Paint | null {
  if (!container) return null;
  for (const item of container.children) {
    if (COLOR_ELEMENTS.has(item.name)) return colorOf(item, context);
  }
  return null;
}

/** Theme colours from a theme part's `a:clrScheme`. */
export function themeColors(theme: El | undefined): Map<string, Rgb> {
  const colors = new Map<string, Rgb>();
  const scheme = child(child(theme, 'a:themeElements'), 'a:clrScheme');
  for (const entry of scheme?.children ?? []) {
    const name = entry.name.replace(/^a:/, '');
    const value = entry.children[0];
    if (!value) continue;
    const rgb =
      value.name === 'a:srgbClr'
        ? hexToRgb(attr(value, 'val'))
        : value.name === 'a:sysClr'
          ? hexToRgb(attr(value, 'lastClr'))
          : null;
    if (rgb) colors.set(name, rgb);
  }
  return colors;
}

const DEFAULT_MAP: readonly [string, string][] = [
  ['bg1', 'lt1'],
  ['tx1', 'dk1'],
  ['bg2', 'lt2'],
  ['tx2', 'dk2'],
];

/** A colour map from `p:clrMap` (or an override's `a:overrideClrMapping`) over a base map. */
export function colorMap(
  element: El | undefined,
  base?: ReadonlyMap<string, string>,
): Map<string, string> {
  const map = new Map<string, string>(base ?? DEFAULT_MAP);
  if (!element) return map;
  for (const [name, value] of Object.entries(element.attrs)) map.set(name, value);
  return map;
}

/** The colour of the first stop of a gradient, the approximation drawn for it. */
export function firstGradientStop(gradient: El, context: ColorContext): Paint | null {
  const stops = children(child(gradient, 'a:gsLst'), 'a:gs');
  let first: El | undefined;
  let lowest = Infinity;
  for (const stop of stops) {
    const position = intAttr(stop, 'pos') ?? 0;
    if (position < lowest) {
      lowest = position;
      first = stop;
    }
  }
  return colorIn(first, context);
}
