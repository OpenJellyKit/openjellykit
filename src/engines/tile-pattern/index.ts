/**
 * Tile-pattern engine: one geometric definition of each repeating pattern,
 * written out as seamless SVG or canvas shapes and, where gradients can draw
 * it, as layered CSS backgrounds.
 *
 * Used by the CSS pattern generator (CSS output) and the pattern generator
 * (SVG and PNG tiles). Keeping both on one definition means a pattern looks
 * the same whichever of the two made it.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export type PatternKind = 'dots' | 'stripes' | 'checks' | 'grid' | 'zigzag' | 'waves';
export type StripeDirection = 'horizontal' | 'vertical' | 'diagonal-up' | 'diagonal-down';

export type PatternSpec = {
  kind: PatternKind;
  /** Edge of one square tile, in pixels. */
  size: number;
  /** How much of the tile the mark takes, in percent. Ignored by checks and zigzag. */
  weight: number;
  /** Stripes only. */
  direction: StripeDirection;
  /** Dots only: a second dot at the tile corners, giving a half-drop layout. */
  stagger: boolean;
};

export type Colors = {
  foreground: string;
  /** `null` leaves the background transparent. */
  background: string | null;
};

export type TileShape =
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  | { type: 'circle'; cx: number; cy: number; r: number }
  | { type: 'polygon'; points: readonly (readonly [number, number])[] }
  /** A stroked open path. It runs past the tile on both sides; clip to the tile. */
  | { type: 'wave'; d: string; width: number };

export type CssPattern = {
  /** Comma-separated `background-image` layers. */
  image: string;
  /** Comma-separated `background-position`, one per layer. */
  position: string;
  /** `background-size`, shared by every layer. */
  size: string;
};

export const MIN_TILE = 4;
export const MAX_TILE = 1000;
export const MAX_REPEAT = 16;

/** Kinds that CSS gradients can draw. */
export const CSS_KINDS: readonly PatternKind[] = ['dots', 'stripes', 'checks', 'grid', 'zigzag'];

const HEX = /^#[0-9a-f]{6}$/i;

/** Rounds for output: three decimals, no trailing zeros, never "-0". */
export function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function checkSize(size: number): number {
  if (!Number.isFinite(size) || size < MIN_TILE || size > MAX_TILE)
    throw new ToolError(s.badSize(MIN_TILE, MAX_TILE));
  return size;
}

function checkColor(value: string): string {
  if (!HEX.test(value)) throw new ToolError(s.badColor(value));
  return value.toLowerCase();
}

/** The weight as a fraction, kept off 0 and 1 so a mark never vanishes or fills its tile. */
function fraction(weight: number): number {
  const value = Number.isFinite(weight) ? weight : 50;
  return Math.min(95, Math.max(5, value)) / 100;
}

/** Dot radius. Staggered dots are kept small enough not to touch their neighbours. */
function dotRadius(spec: PatternSpec): number {
  const w = fraction(spec.weight);
  return spec.stagger ? (w * spec.size * Math.SQRT2) / 4 : (w * spec.size) / 2;
}

function diagonalBands(size: number, w: number, mirror: boolean): TileShape[] {
  const t = w * size;
  const x = (value: number) => (mirror ? size - value : value);
  return [
    {
      type: 'polygon',
      points: [
        [x(0), 0],
        [x(t), 0],
        [x(0), t],
      ],
    },
    {
      type: 'polygon',
      points: [
        [x(size), 0],
        [x(size), t],
        [x(t), size],
        [x(0), size],
      ],
    },
  ];
}

/** A wave one tile long, extended a full period past each side so the stroke ends off the tile. */
function wavePath(size: number): string {
  const mid = size / 2;
  const lift = size / 2;
  const parts = [code`M ${num(-size)} ${num(mid)}`];
  parts.push(code`Q ${num(-size * 0.75)} ${num(mid - lift)} ${num(-size / 2)} ${num(mid)}`);
  for (let step = 0; step <= 4; step += 1)
    parts.push(code`T ${num(size * (step / 2))} ${num(mid)}`);
  return parts.join(' ');
}

/** The shapes of one tile, in tile pixels, all in the foreground color. */
export function tileShapes(spec: PatternSpec): TileShape[] {
  const size = checkSize(spec.size);
  const w = fraction(spec.weight);
  const half = size / 2;
  switch (spec.kind) {
    case 'dots': {
      const r = dotRadius(spec);
      const dots: TileShape[] = [{ type: 'circle', cx: half, cy: half, r }];
      if (spec.stagger)
        for (const [cx, cy] of [
          [0, 0],
          [size, 0],
          [0, size],
          [size, size],
        ] as const)
          dots.push({ type: 'circle', cx, cy, r });
      return dots;
    }
    case 'stripes':
      switch (spec.direction) {
        case 'horizontal':
          return [{ type: 'rect', x: 0, y: 0, width: size, height: w * size }];
        case 'vertical':
          return [{ type: 'rect', x: 0, y: 0, width: w * size, height: size }];
        case 'diagonal-up':
          return diagonalBands(size, w, false);
        case 'diagonal-down':
          return diagonalBands(size, w, true);
      }
      break;
    case 'checks':
      return [
        { type: 'rect', x: half, y: 0, width: half, height: half },
        { type: 'rect', x: 0, y: half, width: half, height: half },
      ];
    case 'grid': {
      const line = w * half;
      return [
        { type: 'rect', x: 0, y: 0, width: line, height: size },
        { type: 'rect', x: 0, y: 0, width: size, height: line },
      ];
    }
    case 'zigzag':
      return [
        {
          type: 'polygon',
          points: [
            [0, 0],
            [size, 0],
            [half, half],
          ],
        },
        {
          type: 'polygon',
          points: [
            [0, half],
            [half, size],
            [0, size],
          ],
        },
        {
          type: 'polygon',
          points: [
            [size, half],
            [size, size],
            [half, size],
          ],
        },
      ];
    case 'waves':
      return [{ type: 'wave', d: wavePath(size), width: (w * size) / 2 }];
  }
  return [];
}

function shapeSvg(shape: TileShape, fill: string): string {
  switch (shape.type) {
    case 'rect':
      return code`<rect x="${num(shape.x)}" y="${num(shape.y)}" width="${num(shape.width)}" height="${num(shape.height)}" fill="${fill}"/>`;
    case 'circle':
      return code`<circle cx="${num(shape.cx)}" cy="${num(shape.cy)}" r="${num(shape.r)}" fill="${fill}"/>`;
    case 'polygon':
      return code`<polygon points="${shape.points.map(([x, y]) => `${num(x)},${num(y)}`).join(' ')}" fill="${fill}"/>`;
    case 'wave':
      return code`<path d="${shape.d}" fill="none" stroke="${fill}" stroke-width="${num(shape.width)}"/>`;
  }
}

function tileBody(spec: PatternSpec, colors: Colors): string {
  const fill = checkColor(colors.foreground);
  const size = num(spec.size);
  const back =
    colors.background === null
      ? ''
      : code`<rect width="${size}" height="${size}" fill="${checkColor(colors.background)}"/>`;
  return (
    back +
    tileShapes(spec)
      .map((shape) => shapeSvg(shape, fill))
      .join('')
  );
}

/**
 * SVG of `repeat` × `repeat` tiles. With `repeat` 1 it is the seamless tile itself,
 * ready to be used as a repeating background image.
 */
export function patternSvg(spec: PatternSpec, colors: Colors, repeat = 1): string {
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > MAX_REPEAT)
    throw new ToolError(s.badRepeat(MAX_REPEAT));
  const size = checkSize(spec.size);
  const body = tileBody(spec, colors);
  const tile = num(size);
  const edge = num(size * repeat);
  const open = code`<svg xmlns="http://www.w3.org/2000/svg" width="${edge}" height="${edge}" viewBox="0 0 ${edge} ${edge}">`;
  if (repeat === 1) return code`${open}${body}</svg>`;
  return code`${open}<defs><pattern id="tile" width="${tile}" height="${tile}" patternUnits="userSpaceOnUse">${body}</pattern></defs><rect width="${edge}" height="${edge}" fill="url(#tile)"/></svg>`;
}

/** The pattern as CSS background layers. Throws for waves, which gradients cannot draw. */
export function patternCss(spec: PatternSpec, foreground: string): CssPattern {
  const size = checkSize(spec.size);
  const fg = checkColor(foreground);
  const w = fraction(spec.weight);
  const tile = num(size);
  const layers: { image: string; position: string }[] = [];
  const at = (image: string, position = '0 0') => layers.push({ image, position });
  switch (spec.kind) {
    case 'dots': {
      const r = dotRadius(spec);
      // One pixel of soft edge, centred on the true radius, so the dots are not jagged.
      const dot = code`radial-gradient(circle at center, ${fg} ${num(Math.max(0, r - 0.5))}px, transparent ${num(r + 0.5)}px)`;
      at(dot);
      if (spec.stagger) at(dot, code`${num(size / 2)}px ${num(size / 2)}px`);
      break;
    }
    case 'stripes': {
      if (spec.direction === 'horizontal' || spec.direction === 'vertical') {
        const toward = spec.direction === 'horizontal' ? 'bottom' : 'right';
        at(
          code`linear-gradient(to ${toward}, ${fg} 0 ${num(w * 100)}%, transparent ${num(w * 100)}%)`,
        );
      } else {
        // Across a square tile at 135deg (or 225deg) a gradient position is (x + y) / 2size,
        // so the two diagonal bands of the SVG tile start at 0% and 50%.
        const angle = spec.direction === 'diagonal-up' ? 135 : 225;
        const a = num(w * 50);
        const b = num(50 + w * 50);
        at(
          code`linear-gradient(${angle}deg, ${fg} 0 ${a}%, transparent ${a}% 50%, ${fg} 50% ${b}%, transparent ${b}%)`,
        );
      }
      break;
    }
    case 'checks':
      at(code`conic-gradient(${fg} 0 25%, transparent 0 50%, ${fg} 0 75%, transparent 0)`);
      break;
    case 'grid': {
      const line = num(w * 50);
      at(code`linear-gradient(to right, ${fg} 0 ${line}%, transparent ${line}%)`);
      at(code`linear-gradient(to bottom, ${fg} 0 ${line}%, transparent ${line}%)`);
      break;
    }
    case 'zigzag': {
      const shift = code`${num(-size / 2)}px 0`;
      at(code`linear-gradient(135deg, ${fg} 25%, transparent 25%)`, shift);
      at(code`linear-gradient(225deg, ${fg} 25%, transparent 25%)`, shift);
      at(code`linear-gradient(315deg, ${fg} 25%, transparent 25%)`);
      at(code`linear-gradient(45deg, ${fg} 25%, transparent 25%)`);
      break;
    }
    case 'waves':
      throw new ToolError(s.notInCss);
  }
  return {
    image: layers.map((layer) => layer.image).join(', '),
    position: layers.map((layer) => layer.position).join(', '),
    size: code`${tile}px ${tile}px`,
  };
}

/** A declaration block for the pattern, ready to paste into a rule. */
export function patternCssBlock(spec: PatternSpec, colors: Colors): string {
  const css = patternCss(spec, colors.foreground);
  const lines: string[] = [];
  if (colors.background !== null)
    lines.push(code`background-color: ${checkColor(colors.background)};`);
  lines.push(code`background-image: ${css.image};`);
  lines.push(code`background-size: ${css.size};`);
  if (css.position.split(', ').some((position) => position !== '0 0'))
    lines.push(code`background-position: ${css.position};`);
  return lines.join('\n');
}
