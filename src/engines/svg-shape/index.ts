/**
 * SVG shape engine: path data for generated shapes, and SVG packed for CSS.
 *
 * Used by the SVG wave, SVG blob and dashed border generators. Everything here
 * is plain arithmetic on numbers and strings, so it runs in tests, workers and
 * on the server alike.
 */
import { code } from '@/lib/strings';

export type Point = { x: number; y: number };

/** Rounds for output: at most `digits` decimals, no trailing zeros, never "-0". */
export function num(value: number, digits = 2): string {
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function pair(point: Point, digits: number): string {
  return `${num(point.x, digits)} ${num(point.y, digits)}`;
}

/**
 * Straight segments through the points: `M x y L x y …`, closed with `Z` when
 * asked. An empty list gives an empty string.
 */
export function polylinePath(points: readonly Point[], closed = false, digits = 2): string {
  const [first, ...rest] = points;
  if (!first) return '';
  const parts = [`M${pair(first, digits)}`, ...rest.map((point) => `L${pair(point, digits)}`)];
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * A smooth curve through every point, as cubic Bézier segments (a Catmull-Rom
 * spline). `tension` 1 is the standard spline; 0 gives straight segments, and
 * values in between flatten the curves. An open curve starts at the first point
 * and ends at the last; a closed one returns to the first and ends with `Z`,
 * with no corner where it joins.
 */
export function smoothPath(
  points: readonly Point[],
  options: { closed?: boolean; tension?: number; digits?: number } = {},
): string {
  const closed = options.closed ?? false;
  const digits = options.digits ?? 2;
  const tension = Math.min(1, Math.max(0, options.tension ?? 1));
  const count = points.length;
  const first = points[0];
  if (!first) return '';
  if (count < 3 && closed) return polylinePath(points, true, digits);
  if (count < 2) return `M${pair(first, digits)}`;

  const at = (index: number): Point => {
    if (closed) return points[((index % count) + count) % count] as Point;
    return points[Math.min(count - 1, Math.max(0, index))] as Point;
  };
  const k = tension / 6;
  const segments = closed ? count : count - 1;
  const parts = [`M${pair(first, digits)}`];
  for (let i = 0; i < segments; i += 1) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const c1 = { x: p1.x + (p2.x - p0.x) * k, y: p1.y + (p2.y - p0.y) * k };
    const c2 = { x: p2.x - (p3.x - p1.x) * k, y: p2.y - (p3.y - p1.y) * k };
    parts.push(`C${pair(c1, digits)} ${pair(c2, digits)} ${pair(p2, digits)}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * SVG markup as a `data:` URL for CSS `url("…")`. Only the characters that
 * break a URL or a double-quoted CSS string are escaped, which keeps it far
 * shorter than Base64. Line breaks and tabs become spaces.
 */
export function svgDataUri(svg: string): string {
  const body = svg
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[%#<>"{}|\\^`]/g, (character) => encodeURIComponent(character));
  return code`data:image/svg+xml,${body}`;
}
