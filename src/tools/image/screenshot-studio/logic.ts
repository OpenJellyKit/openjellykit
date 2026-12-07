/*
 * The arithmetic of the studio: where the screenshot sits on its backdrop, how large the saved
 * picture is, and the geometry of everything marked on it. No canvas and no DOM: the drawing in
 * draw.ts and the stage in Stage.tsx both work from the numbers made here, which is what keeps
 * the preview and the saved file the same picture.
 *
 * One layout unit is one pixel of the screenshot. Marks are kept in the screenshot's own pixels,
 * measured from its top left corner, so they mean the same at any preview size and any scale.
 */

import { MAX_SIDE, type EncodeType } from '@/engines/image-canvas';
import { outputName } from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import { clamp } from '@/lib/format';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

/* ------------------------------------------------------------------------ */
/* The screenshot                                                             */
/* ------------------------------------------------------------------------ */

/** Refuses a picture with nothing in it, in words. */
export function checkSource(source: Size): void {
  const whole = (value: number) => Number.isInteger(value) && value >= 1;
  if (!whole(source.width) || !whole(source.height)) throw new ToolError(s.noPixels);
}

/**
 * The size everything drawn around and on the screenshot is measured in, so a large capture
 * gets a proportionally larger title bar, arrow and badge: 1 for a picture of a million pixels.
 */
export function unitOf(source: Size): number {
  return clamp(Math.sqrt(source.width * source.height) / 1000, 0.4, 4);
}

/* ------------------------------------------------------------------------ */
/* Colors                                                                     */
/* ------------------------------------------------------------------------ */

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

/** `#rrggbb` as three channels, 0 to 255. Anything else reads as black. */
export function hexToRgb(hex: string): [number, number, number] {
  if (!isHexColor(hex)) return [0, 0, 0];
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** A color with transparency, as canvas and CSS both read it. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return code`rgba(${r}, ${g}, ${b}, ${Math.round(clamp(alpha, 0, 1) * 1000) / 1000})`;
}

/** Relative luminance as WCAG defines it: 0 for black, 1 for white. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const INK_DARK = '#16181d';
export const INK_LIGHT = '#ffffff';

/** The color a badge's number is written in: white, or near black on a pale badge. */
export function inkOn(hex: string): string {
  return luminance(hex) > 0.36 ? INK_DARK : INK_LIGHT;
}

/* ------------------------------------------------------------------------ */
/* Backdrops                                                                  */
/* ------------------------------------------------------------------------ */

/** A soft spot of color laid over a gradient, placed in fractions of the canvas. */
export type Glow = { x: number; y: number; radius: number; color: string; alpha: number };

export type Backdrop =
  | { kind: 'none' }
  | { kind: 'solid'; color: string }
  | {
      kind: 'gradient';
      /** As in CSS: 0° runs upward, 90° to the right. */
      angle: number;
      colors: readonly string[];
      glows: readonly Glow[];
    };

const gradient = (angle: number, colors: readonly string[], glows: readonly Glow[] = []) =>
  ({ kind: 'gradient', angle, colors, glows }) satisfies Backdrop;
const glow = (x: number, y: number, radius: number, color: string, alpha = 0.7): Glow => ({
  x,
  y,
  radius,
  color,
  alpha,
});

/** The curated backdrops, in the order they are shown. Keys match the `preset` field. */
export const PRESETS = {
  lagoon: gradient(
    135,
    ['#0fb5ba', '#3a7bd5', '#5b4fcf'],
    [glow(0.12, 0.1, 0.6, '#7ff0d8'), glow(0.9, 0.95, 0.55, '#8a5cf6', 0.6)],
  ),
  dawn: gradient(
    140,
    ['#ffb88c', '#f67280', '#8f6ed5'],
    [glow(0.1, 0.05, 0.6, '#ffe3a3'), glow(0.95, 0.9, 0.5, '#5f6fe0', 0.55)],
  ),
  orchid: gradient(
    130,
    ['#f6a4ec', '#b784f4', '#6c8cf5'],
    [glow(0.85, 0.1, 0.55, '#ffd1f1'), glow(0.1, 0.95, 0.5, '#5aa9f8', 0.6)],
  ),
  ember: gradient(
    145,
    ['#ffcf71', '#fb8b3c', '#e5484d'],
    [glow(0.1, 0.1, 0.55, '#fff0b8'), glow(0.9, 0.9, 0.5, '#c2337a', 0.55)],
  ),
  meadow: gradient(
    135,
    ['#c6f08a', '#4fc98a', '#1f9a8e'],
    [glow(0.1, 0.1, 0.55, '#f2ffb8'), glow(0.92, 0.9, 0.5, '#187a9a', 0.5)],
  ),
  glacier: gradient(
    160,
    ['#e6f3ff', '#b9d7fb', '#8fb2f0'],
    [glow(0.15, 0.1, 0.6, '#ffffff', 0.8), glow(0.9, 0.95, 0.5, '#a99cf5', 0.45)],
  ),
  sorbet: gradient(
    125,
    ['#ffe1c4', '#ffc2d1', '#d7c4fb'],
    [glow(0.1, 0.9, 0.5, '#fff3d6'), glow(0.9, 0.1, 0.5, '#c9d8ff', 0.6)],
  ),
  dusk: gradient(
    150,
    ['#3b2f73', '#23346e', '#0f2a4a'],
    [glow(0.1, 0.05, 0.6, '#8a5cf6', 0.5), glow(0.95, 0.95, 0.55, '#12a3a8', 0.4)],
  ),
  paper: gradient(180, ['#fbfaf7', '#efede8']),
  fog: gradient(180, ['#f1f3f6', '#dde1e8']),
  slate: gradient(180, ['#3b414d', '#262a33']),
  night: gradient(180, ['#1b1e25', '#0c0e12']),
} as const satisfies Record<string, Backdrop>;

export type PresetId = keyof typeof PRESETS;

export type BackdropChoice = {
  background: 'preset' | 'solid' | 'custom' | 'none';
  preset: string;
  solid: string;
  from: string;
  to: string;
  angle: number;
};

/** The backdrop the options describe. A value that is not a color falls back to white. */
export function backdropOf(choice: BackdropChoice): Backdrop {
  const color = (value: string) => (isHexColor(value) ? value.toLowerCase() : INK_LIGHT);
  switch (choice.background) {
    case 'none':
      return { kind: 'none' };
    case 'solid':
      return { kind: 'solid', color: color(choice.solid) };
    case 'custom':
      return gradient(
        Number.isFinite(choice.angle) ? choice.angle : 135,
        [color(choice.from), color(choice.to)],
        [],
      );
    default:
      return Object.hasOwn(PRESETS, choice.preset)
        ? PRESETS[choice.preset as PresetId]
        : PRESETS.lagoon;
  }
}

/**
 * The line a CSS `linear-gradient` of this angle runs along in a box: through its centre, long
 * enough that the first and last colors reach the corners exactly.
 */
export function gradientLine(angle: number, box: Size): { from: Point; to: Point } {
  const radians = ((Number.isFinite(angle) ? angle : 0) * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(box.width * dx) + Math.abs(box.height * dy)) / 2;
  const centre = { x: box.width / 2, y: box.height / 2 };
  return {
    from: { x: centre.x - dx * half, y: centre.y - dy * half },
    to: { x: centre.x + dx * half, y: centre.y + dy * half },
  };
}

/** The backdrop as a CSS background, for a swatch. Not for the saved picture: that is drawn. */
export function backdropCss(backdrop: Backdrop): string {
  if (backdrop.kind === 'none') return code`transparent`;
  if (backdrop.kind === 'solid') return backdrop.color;
  const glows = backdrop.glows.map(
    (spot) =>
      code`radial-gradient(circle at ${Math.round(spot.x * 100)}% ${Math.round(spot.y * 100)}%, ${withAlpha(spot.color, spot.alpha)}, ${withAlpha(spot.color, 0)} ${Math.round(spot.radius * 100)}%)`,
  );
  const line = code`linear-gradient(${backdrop.angle}deg, ${backdrop.colors.join(', ')})`;
  return [...glows, line].join(', ');
}

/* ------------------------------------------------------------------------ */
/* Layout                                                                     */
/* ------------------------------------------------------------------------ */

export const ASPECTS = {
  auto: null,
  '16:9': [16, 9],
  '4:3': [4, 3],
  '1:1': [1, 1],
  '4:5': [4, 5],
  '9:16': [9, 16],
} as const satisfies Record<string, readonly [number, number] | null>;

export type AspectId = keyof typeof ASPECTS;
export type BarStyle = 'none' | 'light' | 'dark';

export type FrameOptions = {
  aspect: string;
  /** 0 to 30: the room around the frame, in percent of the screenshot's shorter side. */
  padding: number;
  /** 0 to 100, where 100 rounds a corner by 12% of the frame's shorter side. */
  radius: number;
  /** 0 to 100. */
  shadow: number;
  /** A translucent mat between the backdrop and the screenshot. */
  inset: boolean;
  bar: string;
};

export type ShadowLayer = { blur: number; offsetY: number; alpha: number };

export type Layout = {
  /** The whole picture, in layout units, always whole numbers. */
  canvas: Size;
  unit: number;
  /** The mat, or the card itself when there is none. */
  frame: Rect;
  frameRadius: number;
  /** The title bar and the screenshot together: what the corners round and the shadow falls from. */
  card: Rect;
  cardRadius: number;
  bar: Rect | null;
  /** Where the screenshot is drawn: exactly its own size. */
  screen: Rect;
  /** Soft and wide first, then tight and close. Empty with the shadow at 0. */
  shadow: readonly ShadowLayer[];
};

const number = (value: number, min: number, max: number) =>
  clamp(Number.isFinite(value) ? value : min, min, max);

/** The smallest size of proportions `ratio` (width over height) that holds `size`. */
export function growToAspect(size: Size, ratio: number | null): Size {
  if (ratio === null || !(ratio > 0) || !Number.isFinite(ratio)) return size;
  if (size.width / size.height < ratio) {
    return { width: Math.max(size.width, Math.round(size.height * ratio)), height: size.height };
  }
  return { width: size.width, height: Math.max(size.height, Math.round(size.width / ratio)) };
}

/** Width over height for an aspect choice, or null for one that follows the screenshot. */
export function aspectRatio(aspect: string): number | null {
  const terms = Object.hasOwn(ASPECTS, aspect) ? ASPECTS[aspect as AspectId] : null;
  return terms ? terms[0] / terms[1] : null;
}

/** The two layers of a drop shadow: one wide and faint, one close and darker. */
export function shadowLayers(shadow: number, unit: number): ShadowLayer[] {
  const t = number(shadow, 0, 100) / 100;
  if (t === 0) return [];
  return [
    { blur: 96 * unit * t, offsetY: 34 * unit * t, alpha: 0.1 + 0.26 * t },
    { blur: 16 * unit * t, offsetY: 5 * unit * t, alpha: 0.06 + 0.12 * t },
  ];
}

/** Every rectangle of the picture, for a screenshot of this size and these options. */
export function layoutStudio(source: Size, options: FrameOptions): Layout {
  checkSource(source);
  const unit = unitOf(source);
  const barStyle: BarStyle =
    options.bar === 'light' || options.bar === 'dark' ? options.bar : 'none';
  const barHeight = barStyle === 'none' ? 0 : Math.max(1, Math.round(40 * unit));
  const mat = options.inset ? Math.max(1, Math.round(9 * unit)) : 0;
  const padding = Math.round(
    (number(options.padding, 0, 30) / 100) * Math.min(source.width, source.height),
  );

  const card = { width: source.width, height: source.height + barHeight };
  const frame = { width: card.width + mat * 2, height: card.height + mat * 2 };
  const canvas = growToAspect(
    { width: frame.width + padding * 2, height: frame.height + padding * 2 },
    aspectRatio(options.aspect),
  );
  const frameX = Math.round((canvas.width - frame.width) / 2);
  const frameY = Math.round((canvas.height - frame.height) / 2);
  const cardX = frameX + mat;
  const cardY = frameY + mat;
  const cardRadius = Math.round(
    (number(options.radius, 0, 100) / 100) * 0.12 * Math.min(card.width, card.height),
  );

  return {
    canvas,
    unit,
    frame: { x: frameX, y: frameY, ...frame },
    // A mat follows the card's corners at its own distance; a square card keeps a square mat.
    frameRadius: cardRadius === 0 ? 0 : cardRadius + mat,
    card: { x: cardX, y: cardY, ...card },
    cardRadius,
    bar: barHeight > 0 ? { x: cardX, y: cardY, width: card.width, height: barHeight } : null,
    screen: { x: cardX, y: cardY + barHeight, width: source.width, height: source.height },
    shadow: shadowLayers(options.shadow, unit),
  };
}

/** The parts of the plain window bar: three dots on the left and a blank pill in the middle. */
export function barParts(bar: Rect, unit: number): { dots: Point[]; radius: number; pill: Rect } {
  const radius = 5.5 * unit;
  const first = bar.x + 20 * unit;
  const middle = bar.y + bar.height / 2;
  const dots = [0, 1, 2].map((index) => ({ x: first + index * 19 * unit, y: middle }));
  const pillWidth = Math.max(0, Math.min(bar.width * 0.36, bar.width - 2 * (20 + 3 * 19) * unit));
  const pillHeight = bar.height * 0.5;
  return {
    dots,
    radius,
    pill: {
      x: bar.x + (bar.width - pillWidth) / 2,
      y: middle - pillHeight / 2,
      width: pillWidth,
      height: pillHeight,
    },
  };
}

/* ------------------------------------------------------------------------ */
/* Export                                                                     */
/* ------------------------------------------------------------------------ */

export type ExportPlan = Size & {
  /** Output pixels per layout unit, across and down. Equal unless a side rounded. */
  scaleX: number;
  scaleY: number;
  /** The size that was asked for, when this browser cannot draw it. */
  asked: Size | null;
};

/**
 * The size of the saved picture at `factor` times the screenshot's own resolution, brought down
 * as far as this browser's canvas needs: `maxPixels` in all, `maxSide` along a side.
 */
export function planExport(
  canvas: Size,
  factor: number,
  maxPixels: number,
  maxSide: number = MAX_SIDE,
): ExportPlan {
  const wanted = number(factor, 0.1, 8);
  const asked = {
    width: Math.max(1, Math.round(canvas.width * wanted)),
    height: Math.max(1, Math.round(canvas.height * wanted)),
  };
  const fits = Math.min(
    1,
    maxSide / asked.width,
    maxSide / asked.height,
    Math.sqrt(maxPixels / (asked.width * asked.height)),
  );
  if (!(fits < 1)) {
    return {
      ...asked,
      scaleX: asked.width / canvas.width,
      scaleY: asked.height / canvas.height,
      asked: null,
    };
  }
  // Rounded down, so the product can never pass the limit it was cut to.
  const width = Math.max(1, Math.floor(asked.width * fits));
  const height = Math.max(1, Math.floor(asked.height * fits));
  return {
    width,
    height,
    scaleX: width / canvas.width,
    scaleY: height / canvas.height,
    asked,
  };
}

/** `Dashboard.PNG` saved as WebP is `Dashboard-studio.webp`. */
export function studioName(name: string, type: EncodeType): string {
  return outputName(name, type, '-studio');
}

/** What is painted under a picture with no backdrop in a format that has no transparency. */
export function flattenColor(type: EncodeType, backdrop: Backdrop): string | null {
  return type === 'image/jpeg' && backdrop.kind === 'none' ? INK_LIGHT : null;
}

/* ------------------------------------------------------------------------ */
/* The stage                                                                  */
/* ------------------------------------------------------------------------ */

/** The size the picture is shown at: as large as the room allows, at most three times its own. */
export function stageSize(canvas: Size, room: Size): Size {
  const scale = Math.min(room.width / canvas.width, room.height / canvas.height, 3);
  if (!(scale > 0) || !Number.isFinite(scale)) return { width: 1, height: 1 };
  return {
    width: Math.max(1, Math.round(canvas.width * scale)),
    height: Math.max(1, Math.round(canvas.height * scale)),
  };
}

/* ------------------------------------------------------------------------ */
/* Marks                                                                      */
/* ------------------------------------------------------------------------ */

export type Mark =
  | { id: number; kind: 'redact'; rect: Rect }
  | { id: number; kind: 'box'; rect: Rect; color: string }
  | { id: number; kind: 'arrow'; from: Point; to: Point; color: string }
  | { id: number; kind: 'badge'; at: Point; color: string };

export type MarkKind = Mark['kind'];
export type Marks = readonly Mark[];

/** A corner of a box or a hidden area, or an end of an arrow. */
export type Handle = 'nw' | 'ne' | 'se' | 'sw' | 'from' | 'to';

export const MARK_KINDS: readonly MarkKind[] = ['redact', 'box', 'arrow', 'badge'];

/** The sizes marks are drawn at, in pixels of the screenshot. */
export type Metrics = {
  /** The outline of a highlight box. */
  stroke: number;
  boxRadius: number;
  /** The shaft of an arrow at its head. */
  shaft: number;
  head: number;
  badge: number;
  /** The side of one square of a pixelated area. */
  block: number;
};

export function metricsOf(source: Size): Metrics {
  const unit = unitOf(source);
  return {
    stroke: Math.max(2, Math.round(4 * unit)),
    boxRadius: Math.round(9 * unit),
    shaft: Math.max(2, 5.5 * unit),
    head: Math.max(8, 24 * unit),
    badge: Math.max(7, 17 * unit),
    block: Math.max(6, Math.round(14 * unit)),
  };
}

/* ------------------------------------------------------------------------ */
/* History                                                                    */
/* ------------------------------------------------------------------------ */

export type History = { past: readonly Marks[]; present: Marks };

export const NO_MARKS: History = { past: [], present: [] };
/** How many steps back are kept. */
export const HISTORY_LIMIT = 100;

/** A finished change: the marks as they were become a step to go back to. */
export function record(history: History, next: Marks): History {
  return { past: [...history.past, history.present].slice(-HISTORY_LIMIT), present: next };
}

/** A change still under way (a drag in progress): it replaces the present and adds no step. */
export function amend(history: History, next: Marks): History {
  return { past: history.past, present: next };
}

export function canUndo(history: History): boolean {
  return history.past.length > 0;
}

export function undo(history: History): History {
  const previous = history.past.at(-1);
  if (!previous) return history;
  return { past: history.past.slice(0, -1), present: previous };
}
