/**
 * Where things sit on a page as a reader sees it. pdf.js reports text and
 * paths in the PDF's own user space: y grows upwards, the origin is wherever
 * the media box puts it, and a page's /Rotate is not applied. Everything here
 * is moved into display space instead (the page as shown, in points, origin at
 * the top left, y growing downwards, rotation applied), so that "left", "above"
 * and "horizontal" mean what they mean to a person looking at the page.
 */

/** An affine transform, as PDF and pdf.js write them: [a, b, c, d, e, f]. */
export type Matrix = readonly [number, number, number, number, number, number];

/** A page as it is shown: its size in points and the transform from user space. */
export type PageView = {
  width: number;
  height: number;
  /** User space to display space; pdf.js gives it as `page.getViewport({ scale: 1 }).transform`. */
  transform: Matrix;
};

/** One string of text in display space. */
export type PlacedRun = {
  text: string;
  /** Left edge of the box the string occupies. */
  x0: number;
  /** Right edge. */
  x1: number;
  /** Top edge (ascent). */
  top: number;
  /** Bottom edge (descent). */
  bottom: number;
  /** The baseline, for horizontal text; the box's middle otherwise. */
  baseline: number;
  /** Font size after every transform, in points. */
  size: number;
  /** Reads left to right along the page as shown. */
  horizontal: boolean;
  /** Written right to left. */
  rtl: boolean;
};

/** A straight line drawn along one axis: a table rule, a box edge, an underline. */
export type Rule = {
  /** `h`: runs across the page at y = `at`; `v`: runs down it at x = `at`. */
  axis: 'h' | 'v';
  at: number;
  /** Where the line starts and ends along its axis (from <= to). */
  from: number;
  to: number;
  /** How thick it is drawn, in points; 0 for the edge of a filled box. */
  thickness: number;
};

/** The pdf.js operator codes `findRules` reads. Pass pdf.js's own `OPS` table. */
export type PathOps = {
  save: number;
  restore: number;
  transform: number;
  setLineWidth: number;
  setGState: number;
  constructPath: number;
  paintFormXObjectBegin: number;
  paintFormXObjectEnd: number;
  beginGroup: number;
  endGroup: number;
  stroke: number;
  closeStroke: number;
  fill: number;
  eoFill: number;
  fillStroke: number;
  eoFillStroke: number;
  closeFillStroke: number;
  closeEOFillStroke: number;
  paintImageXObject: number;
  paintInlineImageXObject: number;
  paintImageXObjectRepeat: number;
  paintImageMaskXObject: number;
  paintInlineImageXObjectGroup: number;
  paintImageMaskXObjectGroup: number;
};

export type FoundRules = {
  rules: Rule[];
  /** Images the page paints: a page with images and no text is probably a scan. */
  images: number;
  /** The page drew more than the limits allow; the rules found before that are kept. */
  truncated: boolean;
};

export type RuleLimits = {
  /** Path segments examined before giving up. Default 200,000. */
  maxSegments?: number;
  /** Rules kept. Default 20,000. */
  maxRules?: number;
};

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function asMatrix(value: unknown): Matrix | null {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return null;
  const list = value as ArrayLike<unknown>;
  if (list.length < 6) return null;
  const m = [list[0], list[1], list[2], list[3], list[4], list[5]];
  return m.every(finite) ? (m as unknown as Matrix) : null;
}

/** `first` applied after `second`, as pdf.js's `Util.transform(first, second)`. */
export function multiply(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [p, q, r, s, t, u] = second;
  return [
    a * p + c * q,
    b * p + d * q,
    a * r + c * s,
    b * r + d * s,
    a * t + c * u + e,
    b * t + d * u + f,
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

// Share of the font size above and below the baseline, for a box when a font gives none.
const ASCENT = 0.8;
const DESCENT = 0.2;

/**
 * pdf.js text items (`page.getTextContent().items`) placed in display space.
 * Items with no string, or whose transform is not six finite numbers, are
 * left out: they cannot be put anywhere.
 */
export function placeRuns(items: readonly unknown[], view: Matrix): PlacedRun[] {
  const runs: PlacedRun[] = [];
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.str !== 'string') continue;
    const own = asMatrix(record.transform);
    if (!own) continue;
    const m = multiply(view, own);
    const along = Math.hypot(m[0], m[1]);
    const size = Math.hypot(m[2], m[3]);
    if (!(along > 0) || !(size > 0) || !Number.isFinite(along) || !Number.isFinite(size)) continue;
    const ux = m[0] / along;
    const uy = m[1] / along;
    // The glyphs' up direction; for upright text on a page shown normally it points to -y.
    const vx = m[2] / size;
    const vy = m[3] / size;
    const width = finite(record.width) ? Math.abs(record.width) : 0;
    const [ox, oy] = [m[4], m[5]];
    const xs: number[] = [];
    const ys: number[] = [];
    for (const s of [0, width]) {
      for (const t of [-DESCENT * size, ASCENT * size]) {
        xs.push(ox + ux * s + vx * t);
        ys.push(oy + uy * s + vy * t);
      }
    }
    const horizontal = ux > 0.995 && Math.abs(uy) < 0.1 && vy < 0;
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    runs.push({
      text: record.str,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      top,
      bottom,
      baseline: horizontal ? oy : (top + bottom) / 2,
      size,
      horizontal,
      rtl: record.dir === 'rtl',
    });
  }
  return runs;
}

type State = { ctm: Matrix; lineWidth: number };

// pdf.js path data: an opcode followed by its coordinates (see DrawOPS in pdf.js).
const MOVE = 0;
const LINE = 1;
const CURVE = 2;
const QUADRATIC = 3;
const CLOSE = 4;

type Point = [number, number];
type Subpath = { points: Point[]; closed: boolean; straight: boolean };

function readPath(data: ArrayLike<unknown>): Subpath[] {
  const paths: Subpath[] = [];
  let current: Subpath | null = null;
  const number = (index: number): number => {
    const value = data[index];
    return finite(value) ? value : Number.NaN;
  };
  for (let i = 0; i < data.length;) {
    const code = data[i++];
    if (code === MOVE || code === LINE) {
      const point: Point = [number(i), number(i + 1)];
      i += 2;
      if (code === MOVE || !current) {
        current = { points: [point], closed: false, straight: true };
        paths.push(current);
      } else {
        current.points.push(point);
      }
    } else if (code === CURVE || code === QUADRATIC) {
      const count = code === CURVE ? 6 : 4;
      const end: Point = [number(i + count - 2), number(i + count - 1)];
      i += count;
      if (!current) {
        current = { points: [], closed: false, straight: false };
        paths.push(current);
      }
      current.straight = false;
      current.points.push(end);
    } else if (code === CLOSE) {
      if (current) {
        current.closed = true;
        // Drawing continues from the start of a closed subpath.
        const start: Point | undefined = current.points[0];
        current = start ? { points: [start], closed: false, straight: true } : null;
        if (current) paths.push(current);
      }
    } else {
      break;
    }
  }
  return paths.filter((path) => path.points.length > 1 || path.closed);
}

/** Smallest length a segment needs to count as a rule, in points. */
const MIN_RULE = 2;
/** How far from exactly level or upright a line may lean and still be a rule. */
const LEAN = 0.5;
/** A filled box this thin or thinner is a rule drawn as a rectangle. */
const THIN_BOX = 3;

/**
 * The straight horizontal and vertical lines a page draws, in display space,
 * read from its pdf.js operator list (`page.getOperatorList()`): stroked line
 * segments, thin filled rectangles (how many programs draw rules), and the
 * edges of other filled rectangles (shaded cells). Curves, slanted lines and a
 * fill that covers the page are ignored. Also counts the images painted.
 * Bounded: it stops after `maxSegments` path segments or `maxRules` rules and
 * says so with `truncated`.
 */
export function findRules(
  fnArray: ArrayLike<number>,
  argsArray: ArrayLike<unknown>,
  ops: PathOps,
  view: PageView,
  limits: RuleLimits = {},
): FoundRules {
  const maxSegments = limits.maxSegments ?? 200_000;
  const maxRules = limits.maxRules ?? 20_000;
  const stroking = new Set([
    ops.stroke,
    ops.closeStroke,
    ops.fillStroke,
    ops.eoFillStroke,
    ops.closeFillStroke,
    ops.closeEOFillStroke,
  ]);
  const filling = new Set([
    ops.fill,
    ops.eoFill,
    ops.fillStroke,
    ops.eoFillStroke,
    ops.closeFillStroke,
    ops.closeEOFillStroke,
  ]);
  const imaging = new Set([
    ops.paintImageXObject,
    ops.paintInlineImageXObject,
    ops.paintImageXObjectRepeat,
    ops.paintImageMaskXObject,
    ops.paintInlineImageXObjectGroup,
    ops.paintImageMaskXObjectGroup,
  ]);
  const rules: Rule[] = [];
  let images = 0;
  let segments = 0;
  let truncated = false;
  const stack: State[] = [];
  let state: State = { ctm: IDENTITY, lineWidth: 1 };

  const push = (rule: Rule) => {
    if (rules.length >= maxRules) {
      truncated = true;
      return;
    }
    rules.push(rule);
  };

  const segment = (p: Point, q: Point, thickness: number) => {
    const dx = Math.abs(q[0] - p[0]);
    const dy = Math.abs(q[1] - p[1]);
    if (![p[0], p[1], q[0], q[1]].every(Number.isFinite)) return;
    if (dy <= LEAN && dx >= MIN_RULE) {
      push({
        axis: 'h',
        at: (p[1] + q[1]) / 2,
        from: Math.min(p[0], q[0]),
        to: Math.max(p[0], q[0]),
        thickness,
      });
    } else if (dx <= LEAN && dy >= MIN_RULE) {
      push({
        axis: 'v',
        at: (p[0] + q[0]) / 2,
        from: Math.min(p[1], q[1]),
        to: Math.max(p[1], q[1]),
        thickness,
      });
    }
  };

  const box = (points: Point[]) => {
    const first = points[0];
    const last = points[points.length - 1];
    // A rectangle drawn back to its starting corner lists that corner twice.
    const repeated =
      points.length > 1 &&
      first !== undefined &&
      last !== undefined &&
      Math.hypot(last[0] - first[0], last[1] - first[1]) <= LEAN;
    const unique = repeated ? points.slice(0, -1) : points;
    if (unique.length !== 4 || !unique.every((p) => Number.isFinite(p[0] + p[1]))) return;
    const xs = unique.map((p) => p[0]);
    const ys = unique.map((p) => p[1]);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const y0 = Math.min(...ys);
    const y1 = Math.max(...ys);
    const onCorners = unique.every(
      (p) =>
        (Math.abs(p[0] - x0) <= LEAN || Math.abs(p[0] - x1) <= LEAN) &&
        (Math.abs(p[1] - y0) <= LEAN || Math.abs(p[1] - y1) <= LEAN),
    );
    if (!onCorners) return;
    const w = x1 - x0;
    const h = y1 - y0;
    if (w < LEAN && h < LEAN) return;
    if (h <= THIN_BOX && w >= MIN_RULE) {
      push({ axis: 'h', at: (y0 + y1) / 2, from: x0, to: x1, thickness: h });
    } else if (w <= THIN_BOX && h >= MIN_RULE) {
      push({ axis: 'v', at: (x0 + x1) / 2, from: y0, to: y1, thickness: w });
    } else if (w < view.width * 0.9 || h < view.height * 0.9) {
      push({ axis: 'h', at: y0, from: x0, to: x1, thickness: 0 });
      push({ axis: 'h', at: y1, from: x0, to: x1, thickness: 0 });
      push({ axis: 'v', at: x0, from: y0, to: y1, thickness: 0 });
      push({ axis: 'v', at: x1, from: y0, to: y1, thickness: 0 });
    }
  };

  for (let i = 0; i < fnArray.length; i += 1) {
    if (truncated) break;
    const fn = fnArray[i];
    const args = argsArray[i];
    const list = Array.isArray(args) ? (args as unknown[]) : [];
    if (fn === ops.save) {
      stack.push(state);
    } else if (fn === ops.restore) {
      state = stack.pop() ?? state;
    } else if (fn === ops.transform) {
      const m = asMatrix(list);
      if (m) state = { ...state, ctm: multiply(state.ctm, m) };
    } else if (fn === ops.paintFormXObjectBegin || fn === ops.beginGroup) {
      stack.push(state);
      const source =
        fn === ops.beginGroup ? (list[0] as { matrix?: unknown } | undefined)?.matrix : list[0];
      const m = asMatrix(source);
      if (m) state = { ...state, ctm: multiply(state.ctm, m) };
    } else if (fn === ops.paintFormXObjectEnd || fn === ops.endGroup) {
      state = stack.pop() ?? state;
    } else if (fn === ops.setLineWidth) {
      if (finite(list[0]) && list[0] >= 0) state = { ...state, lineWidth: list[0] };
    } else if (fn === ops.setGState) {
      const entries = Array.isArray(list[0]) ? (list[0] as unknown[]) : [];
      for (const entry of entries) {
        if (Array.isArray(entry) && entry[0] === 'LW' && finite(entry[1]) && entry[1] >= 0) {
          state = { ...state, lineWidth: entry[1] };
        }
      }
    } else if (fn !== undefined && imaging.has(fn)) {
      images += 1;
    } else if (fn === ops.constructPath) {
      const paint = list[0];
      if (!finite(paint) || (!stroking.has(paint) && !filling.has(paint))) continue;
      const holder = list[1];
      const data = Array.isArray(holder) ? (holder[0] as unknown) : null;
      if (!Array.isArray(data) && !ArrayBuffer.isView(data)) continue;
      const toDisplay = multiply(view.transform, state.ctm);
      const scale = Math.sqrt(Math.abs(toDisplay[0] * toDisplay[3] - toDisplay[1] * toDisplay[2]));
      const thickness = state.lineWidth * scale;
      for (const path of readPath(data as ArrayLike<unknown>)) {
        segments += path.points.length;
        if (segments > maxSegments) {
          truncated = true;
          break;
        }
        if (!path.straight) continue;
        const points = path.points.map(([x, y]) => apply(toDisplay, x, y));
        if (stroking.has(paint)) {
          for (let k = 1; k < points.length; k += 1) segment(points[k - 1]!, points[k]!, thickness);
          if (path.closed && points.length > 2)
            segment(points[points.length - 1]!, points[0]!, thickness);
        }
        if (filling.has(paint)) box(points);
      }
    }
  }
  return { rules, images, truncated };
}
