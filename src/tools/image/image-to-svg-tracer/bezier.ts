/*
 * Fitting cubic Bézier curves to a row of points by least squares: Philip J. Schneider's method
 * ("An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems, 1990), written here
 * from its description. A curve is fitted to the whole row with its end directions fixed; if it
 * strays too far, the points are given better positions along it and it is fitted again; if that
 * is not enough, the row is cut where the curve is worst and each half is fitted on its own.
 *
 * Unlike a line drawn through chosen points, a fitted curve runs through the middle of the
 * half-pixel jitter every traced outline has, which is what makes a traced circle round.
 */

export type CubicSink = (
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  x: number,
  y: number,
) => void;

type Points = ArrayLike<number>;

/** The cosine of the sharpest bend one cubic is given: 110°. */
const MOST_BEND = Math.cos((110 * Math.PI) / 180);

/** Unit vector, or zero when there is no length to speak of. */
function unit(x: number, y: number): [number, number] {
  const length = Math.hypot(x, y);
  return length < 1e-9 ? [0, 0] : [x / length, y / length];
}

/**
 * Fits cubics to points `first` to `last` and hands each to `emit`, in order. The first leaves
 * along (`inX`, `inY`); the last arrives against (`outX`, `outY`), which points from the last
 * point back into the curve. No point ends up farther than `tolerance` from the curve. `reach` is
 * the distance along the points over which a direction is measured where the row is cut.
 */
export function fitCubics(
  px: Points,
  py: Points,
  first: number,
  last: number,
  inX: number,
  inY: number,
  outX: number,
  outY: number,
  tolerance: number,
  reach: number,
  emit: CubicSink,
): void {
  const limit = tolerance * tolerance;

  // How far along the row each point is.
  const along = new Float64Array(last + 1);
  for (let i = first + 1; i <= last; i += 1) {
    along[i] = along[i - 1]! + Math.hypot(px[i]! - px[i - 1]!, py[i]! - py[i - 1]!);
  }

  /** The place `distance` along the row, between the points either side of it. */
  const placeAt = (distance: number, from: number, to: number): [number, number] => {
    let low = from;
    let high = to;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (along[middle]! <= distance) low = middle;
      else high = middle;
    }
    const gap = along[high]! - along[low]!;
    const t = gap <= 0 ? 0 : Math.min(1, Math.max(0, (distance - along[low]!) / gap));
    return [px[low]! + (px[high]! - px[low]!) * t, py[low]! + (py[high]! - py[low]!) * t];
  };

  /**
   * The direction of the row at `at`, pointing backwards. It is the chord between two places the
   * same distance before and after: exact on an arc, and the longer the piece being cut, the
   * farther apart they are taken, so the jitter of single points counts for less.
   */
  const directionAt = (at: number, from: number, to: number): [number, number] => {
    const here = along[at]!;
    const window = Math.min(
      Math.max(reach, (along[to]! - along[from]!) / 6),
      here - along[from]!,
      along[to]! - here,
    );
    const [bx, by] = placeAt(here - window, from, at);
    const [ax, ay] = placeAt(here + window, at, to);
    return unit(bx - ax, by - ay);
  };

  const fit = (
    from: number,
    to: number,
    t1x: number,
    t1y: number,
    t2x: number,
    t2y: number,
    depth: number,
  ): void => {
    const x0 = px[from]!;
    const y0 = py[from]!;
    const x3 = px[to]!;
    const y3 = py[to]!;
    const span = Math.hypot(x3 - x0, y3 - y0);
    const count = to - from + 1;
    if (count <= 2) {
      const third = span / 3;
      emit(x0 + t1x * third, y0 + t1y * third, x3 + t2x * third, y3 + t2y * third, x3, y3);
      return;
    }

    // Where each point sits along the curve, to begin with: by its distance along the row.
    const u = new Float64Array(count);
    for (let i = 1; i < count; i += 1) {
      u[i] =
        u[i - 1]! +
        Math.hypot(px[from + i]! - px[from + i - 1]!, py[from + i]! - py[from + i - 1]!);
    }
    const total = u[count - 1]!;
    if (total === 0) return;
    for (let i = 1; i < count; i += 1) u[i]! /= total;

    let c1x = 0;
    let c1y = 0;
    let c2x = 0;
    let c2y = 0;

    /** Chooses how far each control point sits along its direction: two unknowns, least squares. */
    const generate = () => {
      let c00 = 0;
      let c01 = 0;
      let c11 = 0;
      let r0 = 0;
      let r1 = 0;
      for (let i = 0; i < count; i += 1) {
        const t = u[i]!;
        const s = 1 - t;
        const b1 = 3 * t * s * s;
        const b2 = 3 * t * t * s;
        const near = s * s * s + b1;
        const far = t * t * t + b2;
        const a1x = t1x * b1;
        const a1y = t1y * b1;
        const a2x = t2x * b2;
        const a2y = t2y * b2;
        c00 += a1x * a1x + a1y * a1y;
        c01 += a1x * a2x + a1y * a2y;
        c11 += a2x * a2x + a2y * a2y;
        const dx = px[from + i]! - (x0 * near + x3 * far);
        const dy = py[from + i]! - (y0 * near + y3 * far);
        r0 += a1x * dx + a1y * dy;
        r1 += a2x * dx + a2y * dy;
      }
      const determinant = c00 * c11 - c01 * c01;
      let left = 0;
      let right = 0;
      if (Math.abs(determinant) > 1e-12) {
        left = (r0 * c11 - r1 * c01) / determinant;
        right = (c00 * r1 - c01 * r0) / determinant;
      }
      // A handle that points the wrong way, or one longer than the row itself, would loop or
      // overshoot: the plain third of the span is used instead.
      const floor = 1e-6 * span;
      if (!(left > floor) || !(right > floor) || left > total || right > total) {
        left = span / 3;
        right = span / 3;
      }
      c1x = x0 + t1x * left;
      c1y = y0 + t1y * left;
      c2x = x3 + t2x * right;
      c2y = y3 + t2y * right;
    };

    let worstAt = from + (count >> 1);
    /** The largest squared distance from a point to where the curve puts it. */
    const measure = (): number => {
      let worst = 0;
      for (let i = 1; i < count - 1; i += 1) {
        const t = u[i]!;
        const s = 1 - t;
        const b0 = s * s * s;
        const b1 = 3 * t * s * s;
        const b2 = 3 * t * t * s;
        const b3 = t * t * t;
        const dx = x0 * b0 + c1x * b1 + c2x * b2 + x3 * b3 - px[from + i]!;
        const dy = y0 * b0 + c1y * b1 + c2y * b2 + y3 * b3 - py[from + i]!;
        const distance = dx * dx + dy * dy;
        if (distance > worst) {
          worst = distance;
          worstAt = from + i;
        }
      }
      return worst;
    };

    /** Moves each point's position along the curve towards its nearest spot: one Newton step. */
    const reparameterize = () => {
      for (let i = 1; i < count - 1; i += 1) {
        const t = u[i]!;
        const s = 1 - t;
        const qx = x0 * s * s * s + c1x * 3 * t * s * s + c2x * 3 * t * t * s + x3 * t * t * t;
        const qy = y0 * s * s * s + c1y * 3 * t * s * s + c2y * 3 * t * t * s + y3 * t * t * t;
        const d1x = 3 * ((c1x - x0) * s * s + 2 * (c2x - c1x) * s * t + (x3 - c2x) * t * t);
        const d1y = 3 * ((c1y - y0) * s * s + 2 * (c2y - c1y) * s * t + (y3 - c2y) * t * t);
        const d2x = 6 * ((c2x - 2 * c1x + x0) * s + (x3 - 2 * c2x + c1x) * t);
        const d2y = 6 * ((c2y - 2 * c1y + y0) * s + (y3 - 2 * c2y + c1y) * t);
        const ex = qx - px[from + i]!;
        const ey = qy - py[from + i]!;
        const slope = d1x * d1x + d1y * d1y + ex * d2x + ey * d2y;
        if (Math.abs(slope) < 1e-12) continue;
        const next = t - (ex * d1x + ey * d1y) / slope;
        u[i] = next < 0 ? 0 : next > 1 ? 1 : next;
      }
    };

    generate();
    let error = measure();
    if (error >= limit && error < limit * 16) {
      for (let round = 0; round < 4 && error >= limit; round += 1) {
        reparameterize();
        generate();
        error = measure();
      }
    }
    // One cubic is trusted with a bend of up to about 110°. Asked for more it can meet every
    // point and still pinch into a cusp between them, so a sharper bend is always cut in two.
    const bendsTooFar = count > 3 && -(t1x * t2x + t1y * t2y) < MOST_BEND;
    if (error < limit && !bendsTooFar) {
      emit(c1x, c1y, c2x, c2y, x3, y3);
      return;
    }

    // Cut at the worst point; past a certain depth, in the middle, so the cutting must end.
    const cut = depth > 40 ? from + (count >> 1) : worstAt;
    let [mx, my] = directionAt(cut, from, to);
    if (mx === 0 && my === 0)
      [mx, my] = unit(px[cut - 1]! - px[cut + 1]!, py[cut - 1]! - py[cut + 1]!);
    fit(from, cut, t1x, t1y, mx, my, depth + 1);
    fit(cut, to, -mx, -my, t2x, t2y, depth + 1);
  };

  fit(first, last, inX, inY, outX, outY, 0);
}
