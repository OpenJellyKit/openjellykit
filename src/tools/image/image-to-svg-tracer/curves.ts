/*
 * From a chain of pixel edges to a short line or curve.
 *
 * A segment is turned into geometry once, and both shapes beside it use that same geometry (one of
 * them backwards), which is what keeps neighbors flush. Three steps:
 *
 *   1. The staircase becomes a chain of points: the middle of each short run of pixel edges and
 *      of each tread, so a slanted edge is a straight row of points and not a zigzag; both ends
 *      of each other long run; and the exact grid corner wherever two long runs meet.
 *   2. Ramer-Douglas-Peucker drops every point the line can do without, within a tolerance.
 *   3. Corners that are really corners stay sharp, and a tip the pixels blunted is put back where
 *      its two sides meet. Between corners, cubic curves are fitted to the chain (bezier.ts).
 *
 * Coordinates are kept as whole tenths of a pixel from here on, so that a curve reads the same
 * in both directions.
 */

import { fitCubics } from './bezier';
import { DX, DY, type Segment } from './contours';

/** A run at least this long gives both of its ends as points, not just its middle. */
const LONG_RUN = 4;
/** Two runs at least this long that meet make an exact corner. */
const CORNER_RUN = 6;
/** A vertex with a shorter edge beside it is never kept sharp on its own: it is detail. */
const MIN_CORNER_EDGE = 2;
/** A real corner makes this share of its turn within a few pixels; an arc spreads it out. */
const SHARPNESS = 0.6;
/** A tip no wider than this (in pixels of the picture) was a point before the pixels blunted it. */
const BLUNT_TIP = 2;
/** A fitted curve may stray this much more than a straight edge: the jitter it averages out. */
const FIT_SLACK = 0.3;

export type Curve = {
  /** Points on the path, x then y, in tenths of a pixel. A closed curve ends where it starts. */
  on: number[];
  /**
   * For each piece between two points, the two control points of a cubic (x, y, x, y), or NaN
   * four times for a straight line.
   */
  control: number[];
};

export type FitOptions = {
  /** Farthest a simplified line may stray from the traced edge, in pixels. */
  tolerance: number;
  /** 0 for straight edges only; up to 1 to curve through all but the sharpest corners. */
  smoothing: number;
  /** Traced pixels per pixel of the picture (1 or more): the scale its soft edges are spread over. */
  unit: number;
  /** The picture's size, whose four corners always stay sharp. */
  width: number;
  height: number;
};

/** The turn a vertex needs to stay a corner, in radians: from 10° to 120° as smoothing rises. */
export function cornerAngle(smoothing: number): number {
  return ((10 + 110 * smoothing * smoothing) * Math.PI) / 180;
}

/**
 * The chain of points for a segment (step 1). A closed chain repeats its first point at the end.
 * Given the picture's size, its four corners are always points of the chain.
 */
export function chainOf(
  segment: Segment,
  frame?: { width: number; height: number },
): { xs: number[]; ys: number[] } {
  const { dirs, lens, closed } = segment;
  const xs: number[] = [];
  const ys: number[] = [];
  let x = segment.x;
  let y = segment.y;
  if (!closed) {
    xs.push(x);
    ys.push(y);
  }
  const count = dirs.length;
  /** The run before or after `run`, if the chain has one: a closed chain wraps around. */
  const neighbor = (run: number, step: 1 | -1) => {
    const other = run + step;
    if (other >= 0 && other < count) return other;
    return closed ? (other + count) % count : -1;
  };
  for (let run = 0; run < count; run += 1) {
    const dx = DX[dirs[run]!]!;
    const dy = DY[dirs[run]!]!;
    const length = lens[run]!;
    const ex = x + dx * length;
    const ey = y + dy * length;
    const prev = neighbor(run, -1);
    const following = neighbor(run, 1);
    // A tread of a staircase: entered by turning one way and left by turning the other, with a
    // single-pixel riser beside it. That is how a slightly slanted line is drawn in pixels, so
    // its middle is on the line and its ends are not.
    const tread =
      prev !== -1 &&
      following !== -1 &&
      (dirs[run]! - dirs[prev]! + 4) % 4 !== (dirs[following]! - dirs[run]! + 4) % 4 &&
      (lens[prev] === 1 || lens[following] === 1);
    if (length >= LONG_RUN && !tread) {
      xs.push(x + dx * 0.5, ex - dx * 0.5);
      ys.push(y + dy * 0.5, ey - dy * 0.5);
    } else {
      xs.push((x + ex) / 2);
      ys.push((y + ey) / 2);
    }
    const next = run + 1 < count ? lens[run + 1] : closed ? lens[0] : undefined;
    // The four corners of the picture are corners whatever the runs: a shape that fills the
    // frame must reach into them.
    const frameCorner =
      frame !== undefined && (ex === 0 || ex === frame.width) && (ey === 0 || ey === frame.height);
    if (next !== undefined && (frameCorner || (length >= CORNER_RUN && next >= CORNER_RUN))) {
      xs.push(ex);
      ys.push(ey);
    }
    x = ex;
    y = ey;
  }
  if (closed) {
    xs.push(xs[0]!);
    ys.push(ys[0]!);
  } else {
    xs.push(x);
    ys.push(y);
  }
  return { xs, ys };
}

function distance2ToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const length2 = abx * abx + aby * aby;
  let t = length2 === 0 ? 0 : ((px - ax) * abx + (py - ay) * aby) / length2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  return dx * dx + dy * dy;
}

/** Ramer-Douglas-Peucker without recursion: the indexes of the points to keep, in order. */
export function simplify(
  xs: readonly number[],
  ys: readonly number[],
  tolerance: number,
): number[] {
  const last = xs.length - 1;
  if (last < 2) return xs.map((_, index) => index);
  const keep = new Uint8Array(xs.length);
  keep[0] = 1;
  keep[last] = 1;
  const limit = tolerance * tolerance;
  const stack = [0, last];
  while (stack.length) {
    const to = stack.pop()!;
    const from = stack.pop()!;
    let worst = -1;
    let worstDistance = limit;
    for (let index = from + 1; index < to; index += 1) {
      const distance = distance2ToSegment(
        xs[index]!,
        ys[index]!,
        xs[from]!,
        ys[from]!,
        xs[to]!,
        ys[to]!,
      );
      if (distance > worstDistance) {
        worstDistance = distance;
        worst = index;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push(from, worst, worst, to);
    }
  }
  const kept: number[] = [];
  for (let index = 0; index <= last; index += 1) if (keep[index]) kept.push(index);
  return kept;
}

function turnBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
}

/**
 * The point `reach` pixels along the chain from point `from`, forwards or backwards. A closed
 * chain wraps around; an open one stops at its end.
 */
function pointAlong(
  xs: readonly number[],
  ys: readonly number[],
  from: number,
  step: 1 | -1,
  reach: number,
  closed: boolean,
): [number, number] {
  // A closed chain holds its first point twice: `unique` is how many it really has.
  const unique = closed ? xs.length - 1 : xs.length;
  let index = from;
  let px = xs[from]!;
  let py = ys[from]!;
  let left = reach;
  for (let guard = 0; guard < unique; guard += 1) {
    let next = index + step;
    if (closed) next = (next + unique) % unique;
    else if (next < 0 || next >= unique) break;
    const qx = xs[next]!;
    const qy = ys[next]!;
    const length = Math.hypot(qx - px, qy - py);
    if (length >= left) {
      const t = length === 0 ? 0 : left / length;
      return [px + (qx - px) * t, py + (qy - py) * t];
    }
    left -= length;
    px = qx;
    py = qy;
    index = next;
  }
  return [px, py];
}

const tenths = (value: number) => Math.round(value * 10);

/** A sharp corner: where it is drawn, and the stretch of the chain it stands for. */
type Corner = { x: number; y: number; from: number; to: number };

/** Where the line through `a` towards `b` meets the line through `d` towards `c`, if they do. */
function meet(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): [number, number] | null {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = cx - dx;
  const sy = cy - dy;
  const cross = rx * sy - ry * sx;
  if (Math.abs(cross) < 1e-9) return null;
  const t = ((dx - ax) * sy - (dy - ay) * sx) / cross;
  return [ax + rx * t, ay + ry * t];
}

/**
 * The line or curve for a segment (steps 1 to 3). Returns null for a ring that simplifies to
 * nothing: a sliver thinner than the tolerance.
 */
export function fitSegment(segment: Segment, options: FitOptions): Curve | null {
  const chain = chainOf(segment, options);
  const { closed } = segment;
  let { xs, ys } = chain;

  if (closed) {
    // Start at the top-left point so that the same ring always simplifies the same way.
    let start = 0;
    for (let index = 1; index + 1 < xs.length; index += 1) {
      if (ys[index]! < ys[start]! || (ys[index] === ys[start] && xs[index]! < xs[start]!)) {
        start = index;
      }
    }
    if (start !== 0) {
      const unique = xs.length - 1;
      xs = xs.slice(start, unique).concat(xs.slice(0, start), xs[start]!);
      ys = ys.slice(start, unique).concat(ys.slice(0, start), ys[start]!);
    }
  }

  const kept = simplify(xs, ys, options.tolerance);
  // Vertices of the simplified line; a closed one lists its start once.
  const count = closed ? kept.length - 1 : kept.length;
  if (closed && count < 3) return null;
  /** The last index of the chain. In a closed chain it holds the first point again. */
  const end = xs.length - 1;

  const on: number[] = [];
  const control: number[] = [];
  let atX = NaN;
  let atY = NaN;
  const moveTo = (x: number, y: number) => {
    atX = tenths(x);
    atY = tenths(y);
    on.push(atX, atY);
  };
  const lineTo = (x: number, y: number) => {
    const tx = tenths(x);
    const ty = tenths(y);
    if (tx === atX && ty === atY) return;
    on.push(tx, ty);
    control.push(NaN, NaN, NaN, NaN);
    atX = tx;
    atY = ty;
  };
  const curveTo = (c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) => {
    const tx = tenths(x);
    const ty = tenths(y);
    const controls = [tenths(c1x), tenths(c1y), tenths(c2x), tenths(c2y)];
    // A curve that ends where it began and never left is nothing at all.
    if (
      tx === atX &&
      ty === atY &&
      controls[0] === atX &&
      controls[1] === atY &&
      controls[2] === atX &&
      controls[3] === atY
    ) {
      return;
    }
    on.push(tx, ty);
    control.push(...controls);
    atX = tx;
    atY = ty;
  };

  // Vertex `index` of the simplified line; a closed line wraps around.
  const wrap = (index: number) => (closed ? ((index % count) + count) % count : index);
  const vx = (index: number) => xs[kept[wrap(index)]!]!;
  const vy = (index: number) => ys[kept[wrap(index)]!]!;

  if (options.smoothing <= 0 || (!closed && count < 3)) {
    moveTo(vx(0), vy(0));
    for (let index = 1; index < count; index += 1) lineTo(vx(index), vy(index));
    if (closed) lineTo(vx(0), vy(0));
    return on.length >= 4 ? { on, control } : null;
  }

  const unit = Math.max(1, options.unit);
  const sharpFrom = cornerAngle(options.smoothing);
  const minEdge = MIN_CORNER_EDGE * unit;
  const bluntTip = BLUNT_TIP * unit;
  const edge = (index: number) => Math.hypot(vx(index + 1) - vx(index), vy(index + 1) - vy(index));
  /** The turn at a vertex: positive one way, negative the other. */
  const turn = (index: number) => {
    const ax = vx(index) - vx(index - 1);
    const ay = vy(index) - vy(index - 1);
    const bx = vx(index + 1) - vx(index);
    const by = vy(index + 1) - vy(index);
    return Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  };

  // The vertices that can be corners: all of a closed line, all but the ends of an open one.
  const lowest = closed ? 0 : 1;
  const highest = closed ? count - 1 : count - 2;
  const taken = new Uint8Array(count);
  const corners: Corner[] = [];

  // First the blunted tips: two or three vertices close together that turn the same way, between
  // two proper edges. The corner is put where those edges meet, which is where the tip was.
  for (let index = lowest; index <= highest; index += 1) {
    if (taken[wrap(index)]) continue;
    for (const more of [2, 1]) {
      const lastOf = index + more;
      if (closed ? more + 2 > count : lastOf > highest) continue;
      let fits = edge(index - 1) >= minEdge && edge(lastOf) >= minEdge;
      let total = 0;
      const direction = Math.sign(turn(index));
      for (let k = index; fits && k <= lastOf; k += 1) {
        const angle = turn(k);
        fits =
          !taken[wrap(k)] &&
          Math.sign(angle) === direction &&
          Math.abs(angle) > 0.08 &&
          (k === lastOf || edge(k) <= bluntTip);
        total += Math.abs(angle);
      }
      fits &&=
        Math.hypot(vx(lastOf) - vx(index), vy(lastOf) - vy(index)) <= bluntTip &&
        total >= sharpFrom &&
        total <= (170 * Math.PI) / 180;
      if (!fits) continue;
      const tip = meet(
        vx(index - 1),
        vy(index - 1),
        vx(index),
        vy(index),
        vx(lastOf),
        vy(lastOf),
        vx(lastOf + 1),
        vy(lastOf + 1),
      );
      if (!tip) continue;
      const midX = (vx(index) + vx(lastOf)) / 2;
      const midY = (vy(index) + vy(lastOf)) / 2;
      if (Math.hypot(tip[0] - midX, tip[1] - midY) > 3 * bluntTip) continue;
      const from = kept[wrap(index)]!;
      const to = kept[wrap(lastOf)]!;
      // A tip that straddles the start of a closed chain ends past its end.
      corners.push({ x: tip[0], y: tip[1], from, to: to < from ? to + end : to });
      for (let k = index; k <= lastOf; k += 1) taken[wrap(k)] = 1;
      break;
    }
  }

  // Then single vertices that turn sharply, and do it within a few pixels.
  for (let index = lowest; index <= highest; index += 1) {
    if (taken[index]) continue;
    const x = vx(index);
    const y = vy(index);
    const la = edge(index - 1);
    const lb = edge(index);
    let sharp = (x === 0 || x === options.width) && (y === 0 || y === options.height);
    if (!sharp && la > 0 && lb > 0) {
      const angle = Math.abs(turn(index));
      if (angle >= sharpFrom && Math.min(la, lb) >= minEdge) {
        // Measured on the traced chain itself, a short way either side of the vertex.
        const reach = Math.min(4 * unit, Math.max(1.5 * unit, 0.35 * Math.min(la, lb)));
        const [bx, by] = pointAlong(xs, ys, kept[index]!, -1, reach, closed);
        const [fx, fy] = pointAlong(xs, ys, kept[index]!, 1, reach, closed);
        sharp = turnBetween(x - bx, y - by, fx - x, fy - y) >= SHARPNESS * angle;
      }
    }
    if (sharp) corners.push({ x, y, from: kept[index]!, to: kept[index]! });
  }
  corners.sort((a, b) => a.from - b.from);

  const isVertex = new Uint8Array(end + 1);
  for (const index of kept) isVertex[index] = 1;
  const tolerance = options.tolerance + FIT_SLACK;
  const reach = Math.max(2 * options.tolerance, 2.5 * unit);

  /**
   * Draws from where the path stands to (`toX`, `toY`), following chain points `first` to `last`
   * between them (indexes past the end of a closed chain wrap around). `leave` and `arrive` are
   * the directions at the two ends when the path runs smoothly through them; without one, the
   * end is a corner and takes its direction from the chain.
   */
  const stretch = (
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    first: number,
    last: number,
    leave: [number, number] | null,
    arrive: [number, number] | null,
  ) => {
    let straight = !leave && !arrive;
    for (let index = first; straight && index <= last; index += 1) {
      if (isVertex[closed ? index % end : index]) straight = false;
    }
    if (straight) {
      lineTo(toX, toY);
      return;
    }
    const px = [fromX];
    const py = [fromY];
    // Right beside a corner or a junction the pixels are a mix of everything that meets there,
    // and the chain wanders. Those points are left out: the curve runs to the corner on the
    // evidence of the clean points beyond them.
    const trim = 1.5 * unit;
    // A long straight run is two points in the chain. The fit is judged at its points, so more
    // are put along such a gap: a curve may not bulge where nothing was looking.
    const spacing = 2 * unit;
    const add = (x: number, y: number) => {
      const lastX = px[px.length - 1]!;
      const lastY = py[py.length - 1]!;
      const gap = Math.hypot(x - lastX, y - lastY);
      const parts = Math.ceil(gap / spacing);
      for (let part = 1; part < parts; part += 1) {
        px.push(lastX + ((x - lastX) * part) / parts);
        py.push(lastY + ((y - lastY) * part) / parts);
      }
      px.push(x);
      py.push(y);
    };
    for (let index = first; index <= last; index += 1) {
      const at = closed ? index % end : index;
      const x = xs[at]!;
      const y = ys[at]!;
      if (!leave && Math.hypot(x - fromX, y - fromY) < trim) continue;
      if (!arrive && Math.hypot(x - toX, y - toY) < trim) continue;
      add(x, y);
    }
    add(toX, toY);
    const final = px.length - 1;
    let length = 0;
    for (let index = 1; index <= final; index += 1) {
      length += Math.hypot(px[index]! - px[index - 1]!, py[index]! - py[index - 1]!);
    }
    // A corner's direction is read from two chords, one twice as long as the other, and carried
    // back to the corner itself: on a curve, a single chord would lean into the bend.
    const look = Math.min(Math.max(reach, length / 10), length / 4);
    const towards = (origin: number, step: 1 | -1): [number, number] => {
      const [nx, ny] = pointAlong(px, py, origin, step, look, false);
      const [fx, fy] = pointAlong(px, py, origin, step, look * 2, false);
      const near = Math.hypot(nx - px[origin]!, ny - py[origin]!);
      const far = Math.hypot(fx - px[origin]!, fy - py[origin]!);
      if (near < 1e-9 || far < 1e-9) return [0, 0];
      const dx = (2 * (nx - px[origin]!)) / near - (fx - px[origin]!) / far;
      const dy = (2 * (ny - py[origin]!)) / near - (fy - py[origin]!) / far;
      const size = Math.hypot(dx, dy);
      return size < 1e-9 ? [0, 0] : [dx / size, dy / size];
    };
    const [inX, inY] = leave ?? towards(0, 1);
    const [outX, outY] = arrive ?? towards(final, -1);
    fitCubics(px, py, 0, final, inX, inY, outX, outY, tolerance, reach, curveTo);
  };

  /** The direction a closed chain runs in at point `index`, forwards: a chord across the point. */
  const heading = (index: number): [number, number] => {
    let around = 0;
    for (let k = 1; k <= end; k += 1)
      around += Math.hypot(xs[k]! - xs[k - 1]!, ys[k]! - ys[k - 1]!);
    const window = Math.max(reach, around / 16);
    const [bx, by] = pointAlong(xs, ys, index, -1, window, closed);
    const [fx, fy] = pointAlong(xs, ys, index, 1, window, closed);
    const size = Math.hypot(fx - bx, fy - by);
    return size < 1e-9 ? [1, 0] : [(fx - bx) / size, (fy - by) / size];
  };

  if (!closed) {
    moveTo(xs[0]!, ys[0]!);
    let fromX = xs[0]!;
    let fromY = ys[0]!;
    let after = 0;
    for (const corner of corners) {
      stretch(fromX, fromY, corner.x, corner.y, after + 1, corner.from - 1, null, null);
      fromX = corner.x;
      fromY = corner.y;
      after = corner.to;
    }
    stretch(fromX, fromY, xs[end]!, ys[end]!, after + 1, end - 1, null, null);
    return { on, control };
  }

  if (corners.length > 0) {
    const opening = corners[0]!;
    moveTo(opening.x, opening.y);
    for (let index = 0; index < corners.length; index += 1) {
      const corner = corners[index]!;
      const next = corners[(index + 1) % corners.length]!;
      const until = index + 1 < corners.length ? next.from : next.from + end;
      stretch(corner.x, corner.y, next.x, next.y, corner.to + 1, until - 1, null, null);
    }
  } else {
    // No corner anywhere: a smooth ring, drawn as two halves that meet at a tangent.
    let far = 0;
    let farthest = 0;
    for (let index = 1; index < end; index += 1) {
      const distance = Math.hypot(xs[index]! - xs[0]!, ys[index]! - ys[0]!);
      if (distance > farthest) {
        farthest = distance;
        far = index;
      }
    }
    if (far === 0) return null;
    const [ax, ay] = heading(0);
    const [bx, by] = heading(far);
    moveTo(xs[0]!, ys[0]!);
    stretch(xs[0]!, ys[0]!, xs[far]!, ys[far]!, 1, far - 1, [ax, ay], [-bx, -by]);
    stretch(xs[far]!, ys[far]!, xs[0]!, ys[0]!, far + 1, end - 1, [bx, by], [-ax, -ay]);
  }
  return on.length >= 4 ? { on, control } : null;
}
