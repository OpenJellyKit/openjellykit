import { parseHex, px, readableOn, rule, toHex } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

export type Direction = Options['direction'];
export type Side = Options['side'];
type Props = Record<string, string>;

const MAX_SIZE = 400;
const clampSize = (value: number, min = 0) =>
  Math.min(MAX_SIZE, Math.max(min, Number.isFinite(value) ? value : min));
const solid = (length: number, color: string) => code`${px(length)} solid ${color}`;
const clear = (length: number) => code`${px(length)} solid transparent`;

/**
 * The border technique: an empty box whose borders meet on diagonals. Only the border on the
 * side opposite the point is colored; the two beside it are transparent and set the base.
 */
export function borderTriangle(
  direction: Direction,
  width: number,
  height: number,
  color: string,
): Props {
  const w = clampSize(width);
  const h = clampSize(height);
  const c = toHex(parseHex(color));
  const box = { width: '0', height: '0' };
  switch (direction) {
    case 'up':
      return {
        ...box,
        'border-left': clear(w / 2),
        'border-right': clear(w / 2),
        'border-bottom': solid(h, c),
      };
    case 'down':
      return {
        ...box,
        'border-left': clear(w / 2),
        'border-right': clear(w / 2),
        'border-top': solid(h, c),
      };
    case 'left':
      return {
        ...box,
        'border-top': clear(h / 2),
        'border-bottom': clear(h / 2),
        'border-right': solid(w, c),
      };
    case 'right':
      return {
        ...box,
        'border-top': clear(h / 2),
        'border-bottom': clear(h / 2),
        'border-left': solid(w, c),
      };
    case 'up-left':
      return { ...box, 'border-top': solid(h, c), 'border-right': clear(w) };
    case 'up-right':
      return { ...box, 'border-top': solid(h, c), 'border-left': clear(w) };
    case 'down-left':
      return { ...box, 'border-bottom': solid(h, c), 'border-right': clear(w) };
    case 'down-right':
      return { ...box, 'border-bottom': solid(h, c), 'border-left': clear(w) };
  }
}

/** The three corners of each triangle, as percentages of its box. */
export const POLYGONS: Record<Direction, string> = {
  up: '50% 0%, 100% 100%, 0% 100%',
  down: '0% 0%, 100% 0%, 50% 100%',
  left: '100% 0%, 100% 100%, 0% 50%',
  right: '0% 0%, 100% 50%, 0% 100%',
  'up-left': '0% 0%, 100% 0%, 0% 100%',
  'up-right': '0% 0%, 100% 0%, 100% 100%',
  'down-left': '0% 0%, 100% 100%, 0% 100%',
  'down-right': '100% 0%, 100% 100%, 0% 100%',
};

/** The clip-path technique: a real box of the full size, cut to a triangle. */
export function clipTriangle(
  direction: Direction,
  width: number,
  height: number,
  color: string,
): Props {
  return {
    width: px(clampSize(width)),
    height: px(clampSize(height)),
    background: toHex(parseHex(color)),
    'clip-path': code`polygon(${POLYGONS[direction]})`,
  };
}

export function triangleProps(options: Options): Props {
  const make = options.technique === 'clip-path' ? clipTriangle : borderTriangle;
  return make(options.direction, options.width, options.height, options.color);
}

/** The arrow points away from the bubble, so it is a triangle aimed at the side it sits on. */
const POINTS: Record<Side, Direction> = { top: 'up', bottom: 'down', left: 'left', right: 'right' };

export type TooltipParts = { bubble: Props; arrow: Props };

export function tooltipParts(options: Options): TooltipParts {
  const color = toHex(parseHex(options.color));
  const base = clampSize(options.arrowBase, 1);
  const length = clampSize(options.arrowLength, 1);
  const along = Math.min(90, Math.max(10, options.position));
  const offset = code`calc(${along}% - ${px(base / 2)})`;
  const horizontal = options.side === 'top' || options.side === 'bottom';
  const triangle = horizontal
    ? borderTriangle(POINTS[options.side], base, length, color)
    : borderTriangle(POINTS[options.side], length, base, color);
  const outside: Record<Side, string> = {
    top: 'bottom',
    bottom: 'top',
    left: 'right',
    right: 'left',
  };
  return {
    bubble: {
      position: 'relative',
      display: 'inline-block',
      padding: '8px 12px',
      'border-radius': px(Math.max(0, options.radius)),
      background: color,
      color: readableOn(color),
    },
    arrow: {
      content: '""',
      position: 'absolute',
      [outside[options.side]]: '100%',
      [horizontal ? 'left' : 'top']: offset,
      ...triangle,
    },
  };
}

export function buildCss(options: Options): string {
  if (options.make === 'tooltip') {
    const { bubble, arrow } = tooltipParts(options);
    return [rule('.tooltip', bubble), rule('.tooltip::after', arrow)].join('\n\n');
  }
  return rule('.triangle', triangleProps(options));
}
