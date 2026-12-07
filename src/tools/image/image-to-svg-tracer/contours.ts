/*
 * From a label map to its boundaries, exactly.
 *
 * The lines between pixels of different labels form a planar map on the pixel grid. It is cut into
 * segments: chains of pixel edges that run from one junction (a grid point where three or four
 * boundary edges meet) to the next, or closed rings that meet no junction. Every segment has one
 * label on each side for its whole length, so the two shapes that share it can later be given the
 * very same simplified curve, and no gap or overlap can open between them.
 *
 * A shape's outline is then a loop of segments, each walked forwards or backwards. Loops keep
 * their shape on the right-hand side: outlines run clockwise on screen and holes anticlockwise.
 */

/** Directions on the grid, clockwise on screen (y runs down): east, south, west, north. */
export const DX = [1, 0, -1, 0] as const;
export const DY = [0, 1, 0, -1] as const;

export type Segment = {
  /** The grid point it starts at. */
  x: number;
  y: number;
  /** Straight runs of pixel edges: a direction and a length each. */
  dirs: number[];
  lens: number[];
  /** A ring that meets no junction. Its start is then a turn, never the middle of a run. */
  closed: boolean;
  /** The labels beside it, seen walking forwards. */
  left: number;
  right: number;
  /** Twice the signed area swept walking forwards: the sum of x·y′ − x′·y over its edges. */
  cross: number;
  startVertex: number;
  endVertex: number;
};

export type Loop = {
  /** Its segments in order, each as `index * 2 + (1 if walked backwards)`. */
  parts: number[];
  label: number;
  /** Twice the signed area in pixels: positive for an outline, negative for a hole. */
  area2: number;
  /** A pixel of the shape this loop bounds. */
  pixel: number;
};

export type Contours = { segments: Segment[]; loops: Loop[] };

const DEGREE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4] as const;
/** The direction of the only set bit, for masks with exactly one. */
const ONLY: Record<number, number> = { 1: 0, 2: 1, 4: 2, 8: 3 };

/**
 * Every boundary of the label map as segments, and every closed loop around a labelled shape.
 * Label 0 is "nothing": it has boundaries with its neighbors but no loops of its own. Shapes are
 * joined along pixel sides only, so two pixels that touch at a corner are two shapes.
 */
export function traceContours(labels: Uint8Array, width: number, height: number): Contours {
  // A ring of zeros around the map, so that no lookup needs a bounds check.
  const pw = width + 2;
  const padded = new Uint8Array(pw * (height + 2));
  for (let y = 0; y < height; y += 1) {
    padded.set(labels.subarray(y * width, (y + 1) * width), (y + 1) * pw + 1);
  }
  const vw = width + 1;
  const vertices = vw * (height + 1);

  // Which of a grid point's four edges are boundaries, one bit per direction.
  const mask = new Uint8Array(vertices);
  for (let vy = 0; vy <= height; vy += 1) {
    for (let vx = 0; vx <= width; vx += 1) {
      const nw = padded[vy * pw + vx]!;
      const ne = padded[vy * pw + vx + 1]!;
      const sw = padded[(vy + 1) * pw + vx]!;
      const se = padded[(vy + 1) * pw + vx + 1]!;
      mask[vy * vw + vx] =
        (ne !== se ? 1 : 0) | (sw !== se ? 2 : 0) | (nw !== sw ? 4 : 0) | (nw !== ne ? 8 : 0);
    }
  }

  /** The label on the right of the edge leaving grid point (vx, vy) in direction `d`. */
  const rightOf = (vx: number, vy: number, d: number) =>
    padded[(vy + (d === 0 || d === 1 ? 1 : 0)) * pw + vx + (d === 0 || d === 3 ? 1 : 0)]!;
  const leftOf = (vx: number, vy: number, d: number) =>
    padded[(vy + (d === 1 || d === 2 ? 1 : 0)) * pw + vx + (d === 0 || d === 1 ? 1 : 0)]!;

  // Each edge once: those leaving a point east or south name it.
  const walked = new Uint8Array(vertices * 2);
  const edgeOf = (vertex: number, d: number) =>
    d === 0
      ? vertex * 2
      : d === 1
        ? vertex * 2 + 1
        : d === 2
          ? (vertex - 1) * 2
          : (vertex - vw) * 2 + 1;

  const segments: Segment[] = [];
  /** Where each segment can be picked up: grid point and leaving direction → part number. */
  const pickUp = new Map<number, number>();

  const walk = (start: number, direction: number) => {
    const x0 = start % vw;
    const y0 = (start - x0) / vw;
    const startsAtJunction = DEGREE[mask[start]!]! >= 3;
    const dirs: number[] = [];
    const lens: number[] = [];
    let x = x0;
    let y = y0;
    let vertex = start;
    let d = direction;
    let length = 0;
    let cross = 0;
    let closed = false;
    for (;;) {
      walked[edgeOf(vertex, d)] = 1;
      const nx = x + DX[d]!;
      const ny = y + DY[d]!;
      cross += x * ny - nx * y;
      x = nx;
      y = ny;
      vertex = y * vw + x;
      length += 1;
      if (DEGREE[mask[vertex]!]! >= 3) break;
      if (vertex === start) {
        closed = true;
        break;
      }
      const onward = ONLY[mask[vertex]! & ~(1 << ((d + 2) & 3))]!;
      if (onward !== d) {
        dirs.push(d);
        lens.push(length);
        d = onward;
        length = 0;
      }
    }
    dirs.push(d);
    lens.push(length);
    const segment: Segment = {
      x: x0,
      y: y0,
      dirs,
      lens,
      closed: closed && !startsAtJunction,
      left: leftOf(x0, y0, direction),
      right: rightOf(x0, y0, direction),
      cross,
      startVertex: start,
      endVertex: vertex,
    };
    if (segment.closed && dirs.length > 1 && dirs[0] === dirs[dirs.length - 1]) {
      // The walk began mid-run: start it at the turn before instead.
      const tail = lens.pop()!;
      dirs.pop();
      lens[0]! += tail;
      segment.x -= DX[dirs[0]!]! * tail;
      segment.y -= DY[dirs[0]!]! * tail;
    }
    const index = segments.length;
    segments.push(segment);
    if (!segment.closed) {
      pickUp.set(start * 4 + direction, index * 2);
      pickUp.set(vertex * 4 + ((d + 2) & 3), index * 2 + 1);
    }
  };

  for (let vertex = 0; vertex < vertices; vertex += 1) {
    if (DEGREE[mask[vertex]!]! < 3) continue;
    for (let d = 0; d < 4; d += 1) {
      if ((mask[vertex]! >> d) & 1 && !walked[edgeOf(vertex, d)]) walk(vertex, d);
    }
  }
  for (let vertex = 0; vertex < vertices; vertex += 1) {
    if (DEGREE[mask[vertex]!]! !== 2) continue;
    for (let d = 0; d < 4; d += 1) {
      if ((mask[vertex]! >> d) & 1 && !walked[edgeOf(vertex, d)]) walk(vertex, d);
    }
  }

  const loops: Loop[] = [];
  const used = new Uint8Array(segments.length * 2);
  for (let first = 0; first < used.length; first += 1) {
    if (used[first]) continue;
    const opening = segments[first >> 1]!;
    const label = first & 1 ? opening.left : opening.right;
    if (label === 0) continue;
    const parts: number[] = [];
    let area2 = 0;
    let part = first;
    do {
      used[part] = 1;
      parts.push(part);
      const segment = segments[part >> 1]!;
      const backwards = (part & 1) === 1;
      area2 += backwards ? -segment.cross : segment.cross;
      if (segment.closed) break;
      const at = backwards ? segment.startVertex : segment.endVertex;
      const arriving = backwards
        ? (segment.dirs[0]! + 2) & 3
        : segment.dirs[segment.dirs.length - 1]!;
      const vx = at % vw;
      const vy = (at - vx) / vw;
      // Hugging the shape: the tightest turn towards it that is one of its edges.
      let next = -1;
      for (const turn of [1, 0, 3]) {
        const leaving = (arriving + turn) & 3;
        if ((mask[at]! >> leaving) & 1 && rightOf(vx, vy, leaving) === label) {
          next = pickUp.get(at * 4 + leaving) ?? -1;
          break;
        }
      }
      // Cannot happen on a consistent map; a wrong picture is better than a loop without end.
      if (next === -1 || (used[next] && next !== first)) break;
      part = next;
    } while (part !== first);

    // The pixel on the right of the loop's first edge. A ring's recorded start is its own
    // (it may have been moved to a turn), and walked backwards it leaves by its last edge.
    const backwards = (first & 1) === 1;
    const at = backwards ? opening.endVertex : opening.startVertex;
    const leaving = backwards ? (opening.dirs[opening.dirs.length - 1]! + 2) & 3 : opening.dirs[0]!;
    const vx = opening.closed ? opening.x : at % vw;
    const vy = opening.closed ? opening.y : (at - (at % vw)) / vw;
    const px = vx - (leaving === 1 || leaving === 2 ? 1 : 0);
    const py = vy - (leaving === 2 || leaving === 3 ? 1 : 0);
    loops.push({ parts, label, area2, pixel: py * width + px });
  }

  return { segments, loops };
}

/**
 * Numbers the shapes of the map: pixels of one label joined along their sides share a number.
 * Label 0 is given none (-1). Also returns each shape's pixel count.
 */
export function numberShapes(labels: Uint8Array, width: number, height: number) {
  const total = width * height;
  const shape = new Int32Array(total).fill(-1);
  const areas: number[] = [];
  const queue = new Int32Array(total);
  for (let seed = 0; seed < total; seed += 1) {
    if (shape[seed] !== -1 || labels[seed] === 0) continue;
    const id = areas.length;
    const label = labels[seed]!;
    let head = 0;
    let tail = 0;
    queue[tail++] = seed;
    shape[seed] = id;
    while (head < tail) {
      const pixel = queue[head++]!;
      const x = pixel % width;
      if (x > 0 && shape[pixel - 1] === -1 && labels[pixel - 1] === label) {
        shape[pixel - 1] = id;
        queue[tail++] = pixel - 1;
      }
      if (x + 1 < width && shape[pixel + 1] === -1 && labels[pixel + 1] === label) {
        shape[pixel + 1] = id;
        queue[tail++] = pixel + 1;
      }
      if (pixel >= width && shape[pixel - width] === -1 && labels[pixel - width] === label) {
        shape[pixel - width] = id;
        queue[tail++] = pixel - width;
      }
      if (pixel + width < total && shape[pixel + width] === -1 && labels[pixel + width] === label) {
        shape[pixel + width] = id;
        queue[tail++] = pixel + width;
      }
    }
    areas.push(tail);
  }
  return { shape, areas };
}
