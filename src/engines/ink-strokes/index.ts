/**
 * Ink strokes engine: turns the points of a pen, finger or mouse stroke into a
 * smooth filled shape whose width follows the pressure or the speed of the
 * hand, and keeps an undo history of a drawing.
 *
 * Pure arithmetic on plain data: no DOM, no canvas. Every function returns new
 * data and leaves its arguments untouched, so a drawing can be kept as a list
 * of past states. Coordinates are in the drawing's own units; times are in
 * milliseconds.
 */
import { num } from '@/engines/svg-shape';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export {
  checkStroke,
  type InkBox,
  type InkPoint,
  type InkStroke,
  type Vec,
  type WidePoint,
} from './points';
import {
  checkStroke,
  type InkBox,
  type InkPoint,
  type InkStroke,
  type Vec,
  type WidePoint,
} from './points';

/** Where the width of the line comes from. */
export type WidthSource = 'auto' | 'pressure' | 'speed' | 'constant';

export type StrokeStyle = {
  /** The widest the line gets, in drawing units. */
  readonly size: number;
  /** The thinnest the line gets, as a share of `size`, 0.05 to 1. Default 0.4. */
  readonly thinnest?: number;
  /**
   * `auto` (default) follows pressure when the device really reports it and
   * speed when it does not; `constant` draws every point at `size`.
   */
  readonly widthFrom?: WidthSource;
  /** Speed, in units per millisecond, at which the line is at its thinnest. Default 0.4 × size. */
  readonly fastSpeed?: number;
  /** Points closer than this to the last kept point are dropped. Default 0.15 × size. */
  readonly tolerance?: number;
  /** Smoothing passes over the positions, 0 to 8. Default 2. */
  readonly smoothing?: number;
  /** Distance between samples of the smoothed centre line. Default 0.5 × size. */
  readonly spacing?: number;
};

/**
 * The ink of one stroke: one or more closed outlines, all wound the same way,
 * to be filled with the non-zero rule (the default in SVG and canvas). A
 * stroke that turns more tightly than its own width is cut into pieces there,
 * joined by their round ends, so a sharp corner never leaves a hole.
 */
export type StrokeShape = {
  readonly outlines: readonly (readonly Vec[])[];
  readonly bounds: InkBox | null;
};

/** How far apart pressures must be before they count as really reported. */
const PRESSURE_SPREAD = 0.02;
/** How quickly the measured speed follows the hand (exponential smoothing). */
const SPEED_EASE = 0.35;
/** Most the width may change per unit of length, so the line never blots or pinches. */
const WIDTH_SLOPE = 0.6;
/** Segments in each half circle of a round end. */
const CAP_STEPS = 8;
const MAX_SMOOTHING = 8;
/** Furthest smoothing may move a point, as a share of the pen size. */
const MAX_SHIFT = 0.35;

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function setting(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value < 0) throw new ToolError(s.badSetting(name));
  return value;
}

type Resolved = {
  size: number;
  thinnest: number;
  widthFrom: WidthSource;
  fastSpeed: number;
  tolerance: number;
  smoothing: number;
  spacing: number;
};

function resolveStyle(style: StrokeStyle): Resolved {
  const { size } = style;
  if (!Number.isFinite(size) || size <= 0) throw new ToolError(s.badSize);
  return {
    size,
    thinnest: clamp(setting(style.thinnest, 0.4, 'thinnest'), 0.05, 1),
    widthFrom: style.widthFrom ?? 'auto',
    fastSpeed: Math.max(1e-6, setting(style.fastSpeed, size * 0.4, 'fastSpeed')),
    tolerance: setting(style.tolerance, size * 0.15, 'tolerance'),
    smoothing: Math.round(clamp(setting(style.smoothing, 2, 'smoothing'), 0, MAX_SMOOTHING)),
    spacing: Math.max(size * 0.05, setting(style.spacing, size * 0.5, 'spacing')),
  };
}

/**
 * Drops every point closer than `tolerance` to the last point kept, and every
 * exact repeat. The first point is always kept, and so is the last, so the
 * line still ends where the pen was lifted: it takes the place of the last
 * point kept when the two are closer than the tolerance.
 */
export function thinPoints(points: InkStroke, tolerance: number): InkPoint[] {
  checkStroke(points);
  const limit = setting(tolerance, 0, 'tolerance');
  const first = points[0];
  if (!first) return [];
  const kept: InkPoint[] = [first];
  let last = first;
  for (const point of points) {
    const gap = distance(point, last);
    if (gap > 0 && gap >= limit) {
      kept.push(point);
      last = point;
    }
  }
  const end = points[points.length - 1] ?? first;
  if (end !== last && distance(end, last) > 0) {
    if (kept.length > 1) kept[kept.length - 1] = end;
    else kept.push(end);
  }
  return kept;
}

/**
 * True when the points carry pressures that vary. A mouse, and most fingers,
 * report one constant value (often 0.5) whatever the hand does: that is not a
 * pressure to draw with.
 */
export function hasRealPressure(points: InkStroke): boolean {
  if (points.length === 0) return false;
  let low = Infinity;
  let high = -Infinity;
  for (const point of points) {
    if (point.pressure === undefined || !Number.isFinite(point.pressure)) return false;
    low = Math.min(low, point.pressure);
    high = Math.max(high, point.pressure);
  }
  return high > 0 && high - low > PRESSURE_SPREAD;
}

/**
 * The width of the line at each point: from the pressure where the device
 * really reports one, otherwise from the speed of the hand (faster is
 * thinner). Always between `thinnest × size` and `size`, and never changing
 * faster along the line than the line is long, so it neither vanishes nor
 * blots.
 */
export function pointWidths(points: InkStroke, style: StrokeStyle): number[] {
  checkStroke(points);
  const { size, thinnest, widthFrom, fastSpeed } = resolveStyle(style);
  const least = size * thinnest;
  if (widthFrom === 'constant' || thinnest >= 1) return points.map(() => size);

  const byPressure = widthFrom === 'pressure' || (widthFrom === 'auto' && hasRealPressure(points));
  const fullness: number[] = [];
  if (byPressure) {
    let eased = clamp(points[0]?.pressure ?? 0.5, 0, 1);
    for (const point of points) {
      eased += 0.5 * (clamp(point.pressure ?? 0.5, 0, 1) - eased);
      fullness.push(eased);
    }
  } else {
    let speed = 0;
    points.forEach((point, index) => {
      const before = points[index - 1];
      if (before) {
        const elapsed = point.time - before.time;
        // Coalesced or synthetic events can share a time stamp: keep the last speed.
        if (elapsed > 0) speed += SPEED_EASE * (distance(point, before) / elapsed - speed);
      }
      fullness.push(1 - Math.min(1, speed / fastSpeed));
    });
  }

  const widths = fullness.map((share) => least + (size - least) * share);
  // Limit how fast the width changes, forwards then backwards.
  for (let index = 1; index < widths.length; index += 1) {
    const step = WIDTH_SLOPE * distance(points[index]!, points[index - 1]!);
    const before = widths[index - 1]!;
    widths[index] = clamp(widths[index]!, before - step, before + step);
  }
  for (let index = widths.length - 2; index >= 0; index -= 1) {
    const step = WIDTH_SLOPE * distance(points[index]!, points[index + 1]!);
    const after = widths[index + 1]!;
    widths[index] = clamp(widths[index]!, after - step, after + step);
  }
  return widths;
}

/**
 * Evens out the jitter of a hand-drawn line: each pass moves every point
 * except the ends towards the average of itself and its neighbours (weights
 * 1, 2, 1). No point moves further than `maxShift` from where it was drawn.
 */
export function smoothPoints(points: InkStroke, passes = 2, maxShift = Infinity): InkPoint[] {
  checkStroke(points);
  const rounds = Math.round(clamp(setting(passes, 0, 'smoothing'), 0, MAX_SMOOTHING));
  const reach = maxShift === Infinity ? maxShift : setting(maxShift, 0, 'maxShift');
  let current: InkPoint[] = points.map((point) => ({ ...point }));
  if (points.length < 3) return current;
  for (let round = 0; round < rounds; round += 1) {
    current = current.map((point, index) => {
      const before = current[index - 1];
      const after = current[index + 1];
      if (!before || !after) return point;
      const origin = points[index]!;
      let x = (before.x + 2 * point.x + after.x) / 4;
      let y = (before.y + 2 * point.y + after.y) / 4;
      const moved = Math.hypot(x - origin.x, y - origin.y);
      if (moved > reach) {
        x = origin.x + ((x - origin.x) * reach) / moved;
        y = origin.y + ((y - origin.y) * reach) / moved;
      }
      return { ...point, x, y };
    });
  }
  return current;
}

/** A point of a centripetal Catmull-Rom segment from b to c, at u from 0 to 1. */
function catmullRom(a: Vec, b: Vec, c: Vec, d: Vec, u: number): Vec {
  // Knot gaps are square roots of the distances (centripetal): no cusps, no loops.
  const t1 = Math.max(Math.sqrt(distance(a, b)), 1e-9);
  const t2 = t1 + Math.max(Math.sqrt(distance(b, c)), 1e-9);
  const t3 = t2 + Math.max(Math.sqrt(distance(c, d)), 1e-9);
  const t = t1 + (t2 - t1) * u;
  const mix = (p: Vec, q: Vec, from: number, to: number): Vec => {
    const share = (t - from) / (to - from);
    return { x: p.x + (q.x - p.x) * share, y: p.y + (q.y - p.y) * share };
  };
  const a1 = mix(a, b, 0, t1);
  const a2 = mix(b, c, t1, t2);
  const a3 = mix(c, d, t2, t3);
  const b1 = mix(a1, a2, 0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

/**
 * The smoothed centre line: a centripetal Catmull-Rom curve through every
 * point, sampled about every `spacing` units, with the width interpolated
 * between the points. Consecutive points must differ (as `thinPoints` leaves
 * them).
 */
export function centerline(
  points: readonly Vec[],
  widths: readonly number[],
  spacing: number,
): WidePoint[] {
  const step = Math.max(1e-6, setting(spacing, 0, 'spacing'));
  const first = points[0];
  if (!first) return [];
  const widthAt = (index: number) => widths[index] ?? widths[widths.length - 1] ?? 0;
  if (points.length === 1) return [{ x: first.x, y: first.y, width: widthAt(0) }];

  const samples: WidePoint[] = [];
  const last = points.length - 1;
  for (let index = 0; index < last; index += 1) {
    const b = points[index]!;
    const c = points[index + 1]!;
    // Mirror the neighbour at each end so the curve leaves and arrives straight.
    const a = points[index - 1] ?? { x: 2 * b.x - c.x, y: 2 * b.y - c.y };
    const d = points[index + 2] ?? { x: 2 * c.x - b.x, y: 2 * c.y - b.y };
    const count = Math.max(1, Math.ceil(distance(b, c) / step));
    for (let part = 0; part < count; part += 1) {
      const u = part / count;
      const at = part === 0 ? b : catmullRom(a, b, c, d, u);
      samples.push({
        x: at.x,
        y: at.y,
        width: widthAt(index) + (widthAt(index + 1) - widthAt(index)) * u,
      });
    }
  }
  const end = points[last]!;
  samples.push({ x: end.x, y: end.y, width: widthAt(last) });
  return samples;
}

/** True where the line turns more tightly than its own half width. */
function tooTight(before: WidePoint, at: WidePoint, after: WidePoint): boolean {
  const ax = at.x - before.x;
  const ay = at.y - before.y;
  const bx = after.x - at.x;
  const by = after.y - at.y;
  const inLength = Math.hypot(ax, ay);
  const outLength = Math.hypot(bx, by);
  const across = Math.hypot(after.x - before.x, after.y - before.y);
  const cross = Math.abs(ax * by - ay * bx);
  const half = Math.max(before.width, at.width, after.width) / 2;
  if (cross <= 1e-12 * inLength * outLength) return ax * bx + ay * by < 0;
  // Radius of the circle through the three samples.
  const radius = (inLength * outLength * across) / (2 * cross);
  return radius < half * 1.02;
}

/** A round dot, wound the same way as the outline of a line (see `pieceOutline`). */
function circle(center: WidePoint): Vec[] {
  const radius = center.width / 2;
  const steps = CAP_STEPS * 4;
  return Array.from({ length: steps }, (_, k) => {
    const angle = (-k * 2 * Math.PI) / steps;
    return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
  });
}

/** The closed outline of one piece of line: one side, a round end, the other side back, a round start. */
function pieceOutline(piece: readonly WidePoint[]): Vec[] {
  const count = piece.length;
  const directions = piece.map((point, index) => {
    const from = piece[Math.max(0, index - 1)]!;
    const to = piece[Math.min(count - 1, index + 1)]!;
    return { x: to.x - from.x, y: to.y - from.y };
  });
  // A sample with no direction (its neighbours coincide) takes the one before it.
  let known = directions.find((d) => Math.hypot(d.x, d.y) > 0) ?? { x: 1, y: 0 };
  const angles = directions.map((d) => {
    if (Math.hypot(d.x, d.y) > 0) known = d;
    return Math.atan2(known.y, known.x);
  });
  const side = (point: WidePoint, angle: number, turn: number): Vec => ({
    x: point.x + (point.width / 2) * Math.cos(angle + turn),
    y: point.y + (point.width / 2) * Math.sin(angle + turn),
  });
  const cap = (point: WidePoint, angle: number): Vec[] =>
    Array.from({ length: 2 * CAP_STEPS - 1 }, (_, k) =>
      side(point, angle, Math.PI / 2 - ((k + 1) * Math.PI) / (2 * CAP_STEPS)),
    );
  const left = piece.map((point, index) => side(point, angles[index]!, Math.PI / 2));
  const right = piece.map((point, index) => side(point, angles[index]!, -Math.PI / 2));
  const end = piece[count - 1]!;
  const start = piece[0]!;
  return [
    ...left,
    ...cap(end, angles[count - 1]!),
    ...right.reverse(),
    ...cap(start, angles[0]! + Math.PI),
  ];
}

/**
 * The outline of a line of varying width, as closed polygons with round ends
 * (a single sample gives a round dot). Where the line turns more tightly than
 * its half width it is cut into pieces that overlap at their round ends.
 */
export function strokeOutlines(center: readonly WidePoint[]): Vec[][] {
  const first = center[0];
  if (!first) return [];
  if (center.length === 1) return [circle(first)];
  const pieces: Vec[][] = [];
  let start = 0;
  for (let index = 1; index < center.length - 1; index += 1) {
    if (tooTight(center[index - 1]!, center[index]!, center[index + 1]!)) {
      pieces.push(pieceOutline(center.slice(start, index + 1)));
      start = index;
    }
  }
  pieces.push(pieceOutline(center.slice(start)));
  return pieces;
}

/** The smallest box around the outlines, grown by `margin` on every side; null when there are none. */
export function outlineBounds(outlines: readonly (readonly Vec[])[], margin = 0): InkBox | null {
  const grow = setting(margin, 0, 'margin');
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const outline of outlines) {
    for (const point of outline) {
      left = Math.min(left, point.x);
      top = Math.min(top, point.y);
      right = Math.max(right, point.x);
      bottom = Math.max(bottom, point.y);
    }
  }
  if (left > right) return null;
  return {
    x: left - grow,
    y: top - grow,
    width: right - left + 2 * grow,
    height: bottom - top + 2 * grow,
  };
}

/**
 * The ink of one stroke: thinned, given widths, smoothed (no point moves more
 * than 0.35 × the pen size), sampled as a curve and outlined.
 */
export function strokeShape(points: InkStroke, style: StrokeStyle): StrokeShape {
  const resolved = resolveStyle(style);
  const thinned = thinPoints(points, resolved.tolerance);
  if (thinned.length === 0) return { outlines: [], bounds: null };
  const widths = pointWidths(thinned, style);
  const smooth = smoothPoints(thinned, resolved.smoothing, resolved.size * MAX_SHIFT);
  const outlines = strokeOutlines(centerline(smooth, widths, resolved.spacing));
  return { outlines, bounds: outlineBounds(outlines) };
}

/** The box around every shape's ink, grown by `margin`; null when nothing is drawn. */
export function inkBounds(shapes: readonly StrokeShape[], margin = 0): InkBox | null {
  return outlineBounds(
    shapes.flatMap((shape) => shape.outlines),
    margin,
  );
}

/**
 * SVG path data for one closed outline, as quadratic curves through the
 * midpoints of its sides (smooth at any scale). Coordinates are rounded to
 * `digits` decimals.
 */
export function outlinePath(outline: readonly Vec[], digits = 2): string {
  const count = outline.length;
  if (count === 0) return '';
  const pair = (point: Vec) => `${num(point.x, digits)} ${num(point.y, digits)}`;
  const middle = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const lastPoint = outline[count - 1]!;
  const parts = [`M${pair(middle(lastPoint, outline[0]!))}`];
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % count]!;
    parts.push(`Q${pair(point)} ${pair(middle(point, next))}`);
  });
  parts.push('Z');
  return parts.join('');
}

/** SVG path data for a whole stroke: one closed sub-path per outline. Fill it non-zero. */
export function shapePath(shape: StrokeShape, digits = 2): string {
  return shape.outlines.map((outline) => outlinePath(outline, digits)).join('');
}

export {
  addStroke,
  canRedo,
  canUndo,
  clearDrawing,
  emptyHistory,
  redo,
  undo,
  type InkDrawing,
  type InkHistory,
} from './history';
