/**
 * Page marks: rectangles a person places on a PDF page as it is shown (a
 * signature, a redaction box), and the arithmetic of moving and resizing them,
 * turning them into pixels of a drawn page, and into the page's own
 * coordinates. Pure: no DOM, no PDF library. See README.md.
 */
import { displaySize, toPageSpace, type PageBox } from '@/engines/pdf-stamp';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * A rectangle on the page as shown, in fractions of its shown width and
 * height: `x` and `y` are its top-left corner, measured from the top left of
 * the page, y growing downwards. Fractions stay true at any zoom and any DPI.
 */
export type Mark = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type Size = { width: number; height: number };

/** The crop box of a page in its own coordinates, and the clockwise turn it is shown with. */
export type PageFrame = PageBox;

/** Where a mark is taken hold of: a corner or the middle of a side. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const CORNER_HANDLES: readonly Handle[] = ['nw', 'ne', 'se', 'sw'];
export const ALL_HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export type Direction = 'left' | 'right' | 'up' | 'down';

/** The smallest side a mark may have: one hundredth of the page's. */
export const MIN_MARK = 0.01;

export type ResizeOptions = {
  /** Smallest width and height, as fractions. Default `MIN_MARK` each. */
  min?: Size;
  /**
   * Width over height, in fractions, to hold the mark to (see `fractionRatio`).
   * Without it each side moves freely.
   */
  ratio?: number;
};

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), Math.max(low, high));

/** Throws a ToolError unless the mark is four finite numbers with a positive size. */
export function checkMark(mark: Mark): Mark {
  const { x, y, width, height } = mark;
  const finite = [x, y, width, height].every((value) => Number.isFinite(value));
  if (!finite || !(width > 0) || !(height > 0)) throw new ToolError(s.badMark);
  return mark;
}

/**
 * The same mark made to lie on the page: no larger than the page, no smaller
 * than `min`, and moved (not squeezed) back inside when it hangs over an edge.
 */
export function clampMark(mark: Mark, min: Size = { width: MIN_MARK, height: MIN_MARK }): Mark {
  checkMark(mark);
  const width = clamp(mark.width, Math.min(min.width, 1), 1);
  const height = clamp(mark.height, Math.min(min.height, 1), 1);
  return {
    x: clamp(mark.x, 0, 1 - width),
    y: clamp(mark.y, 0, 1 - height),
    width,
    height,
  };
}

/** The mark moved by a distance in fractions, stopped at the page's edges. Its size is kept. */
export function moveMark(mark: Mark, dx: number, dy: number): Mark {
  checkMark(mark);
  const width = Math.min(mark.width, 1);
  const height = Math.min(mark.height, 1);
  return {
    x: clamp(mark.x + (Number.isFinite(dx) ? dx : 0), 0, 1 - width),
    y: clamp(mark.y + (Number.isFinite(dy) ? dy : 0), 0, 1 - height),
    width,
    height,
  };
}

const STEP: Record<Direction, readonly [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

/** The mark moved one `step` (a fraction of the page) in a direction, as an arrow key does. */
export function nudgeMark(mark: Mark, direction: Direction, step: number): Mark {
  const [dx, dy] = STEP[direction];
  return moveMark(mark, dx * step, dy * step);
}

/**
 * The mark with the side or corner at `handle` moved by (`dx`, `dy`) fractions.
 * The opposite side or corner stays where it is; the moved one stops at the
 * page's edge and at the smallest size. With `ratio` the shape is kept: a
 * corner follows whichever of the two movements asks for the larger mark.
 */
export function resizeMark(
  mark: Mark,
  handle: Handle,
  dx: number,
  dy: number,
  options: ResizeOptions = {},
): Mark {
  checkMark(mark);
  const minWidth = Math.min(options.min?.width ?? MIN_MARK, 1);
  const minHeight = Math.min(options.min?.height ?? MIN_MARK, 1);
  const moveX = Number.isFinite(dx) ? dx : 0;
  const moveY = Number.isFinite(dy) ? dy : 0;
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');

  let left = clamp(mark.x, 0, 1);
  let top = clamp(mark.y, 0, 1);
  let right = clamp(mark.x + mark.width, 0, 1);
  let bottom = clamp(mark.y + mark.height, 0, 1);

  const { ratio } = options;
  if (ratio === undefined || !(ratio > 0) || !Number.isFinite(ratio)) {
    if (west) left = clamp(left + moveX, 0, right - minWidth);
    if (east) right = clamp(right + moveX, left + minWidth, 1);
    if (north) top = clamp(top + moveY, 0, bottom - minHeight);
    if (south) bottom = clamp(bottom + moveY, top + minHeight, 1);
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  // The size each movement asks for on its own axis.
  const askedWidth = right - left + (east ? moveX : west ? -moveX : 0);
  const askedHeight = bottom - top + (south ? moveY : north ? -moveY : 0);
  const sideways = west || east;
  const upright = north || south;
  let width =
    sideways && upright
      ? Math.max(askedWidth, askedHeight * ratio)
      : sideways
        ? askedWidth
        : askedHeight * ratio;
  // Room from the corner that stays put to the page's edges.
  const roomWidth = west ? right : 1 - left;
  const roomHeight = north ? bottom : 1 - top;
  const most = Math.min(roomWidth, roomHeight * ratio);
  const least = Math.min(Math.max(minWidth, minHeight * ratio), most);
  width = clamp(width, least, most);
  const height = width / ratio;
  if (west) left = right - width;
  if (north) top = bottom - height;
  return { x: left, y: top, width, height };
}

/**
 * The mark made larger or smaller from the keyboard: its top-left corner
 * stays, `right` and `down` add a `step`, `left` and `up` take one away. With
 * `ratio` any direction changes both sides together.
 */
export function growMark(
  mark: Mark,
  direction: Direction,
  step: number,
  options: ResizeOptions = {},
): Mark {
  const [dx, dy] = STEP[direction];
  if (options.ratio !== undefined) {
    const amount = (dx + dy) * step;
    return resizeMark(mark, 'e', amount, 0, options);
  }
  return resizeMark(mark, dx !== 0 ? 'e' : 's', dx * step, dy * step, options);
}

/**
 * The rectangle between two points (a drag from one to the other, in any
 * direction), cut to the page. It may be thinner than a usable mark: ask
 * `isUsable` before keeping it.
 */
export function markBetween(from: Point, to: Point): Mark {
  const left = clamp(Math.min(from.x, to.x), 0, 1);
  const right = clamp(Math.max(from.x, to.x), 0, 1);
  const top = clamp(Math.min(from.y, to.y), 0, 1);
  const bottom = clamp(Math.max(from.y, to.y), 0, 1);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Whether a mark is at least `min` on both sides: a drag, not a slip of the finger. */
export function isUsable(mark: Mark, min: number = MIN_MARK): boolean {
  return (
    Number.isFinite(mark.width) &&
    Number.isFinite(mark.height) &&
    mark.width >= min &&
    mark.height >= min
  );
}

/** A mark of `size` centred on a point, pushed back inside the page where it would hang over. */
export function centeredMark(center: Point, size: Size): Mark {
  return clampMark({
    x: center.x - size.width / 2,
    y: center.y - size.height / 2,
    width: size.width,
    height: size.height,
  });
}

/**
 * Width over height, in fractions, of something whose real shape is
 * `shape` (pixels, points: any unit) on a page shown at `shown`. A square
 * picture on a tall page is wider in fractions than it is high.
 */
export function fractionRatio(shape: Size, shown: Size): number {
  return shape.width / shown.width / (shape.height / shown.height);
}

/** The mark as a box in the units of `shown` (points, CSS pixels), from the top left. */
export function markToBox(mark: Mark, shown: Size): Mark {
  return {
    x: mark.x * shown.width,
    y: mark.y * shown.height,
    width: mark.width * shown.width,
    height: mark.height * shown.height,
  };
}

/**
 * A mark from edges measured on the shown page (from its top left, in the
 * units of `shown`), grown by `pad` on every side and cut to the page. Null
 * when nothing of it lies on the page.
 */
export function markFromEdges(
  edges: { left: number; top: number; right: number; bottom: number },
  shown: Size,
  pad = 0,
): Mark | null {
  const values = [edges.left, edges.top, edges.right, edges.bottom, shown.width, shown.height];
  if (!values.every((value) => Number.isFinite(value))) return null;
  if (!(shown.width > 0 && shown.height > 0)) return null;
  const left = clamp((Math.min(edges.left, edges.right) - pad) / shown.width, 0, 1);
  const right = clamp((Math.max(edges.left, edges.right) + pad) / shown.width, 0, 1);
  const top = clamp((Math.min(edges.top, edges.bottom) - pad) / shown.height, 0, 1);
  const bottom = clamp((Math.max(edges.top, edges.bottom) + pad) / shown.height, 0, 1);
  if (!(right > left && bottom > top)) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * The whole pixels a mark covers on a page drawn `pixels` wide and high. Each
 * edge is moved outwards to the next pixel boundary, never inwards: a pixel
 * the mark touches at all is inside. That is the rule a redaction needs.
 */
export function markToPixels(mark: Mark, pixels: Size): Mark {
  checkMark(mark);
  const left = clamp(Math.floor(mark.x * pixels.width), 0, pixels.width);
  const top = clamp(Math.floor(mark.y * pixels.height), 0, pixels.height);
  const right = clamp(Math.ceil((mark.x + mark.width) * pixels.width), 0, pixels.width);
  const bottom = clamp(Math.ceil((mark.y + mark.height) * pixels.height), 0, pixels.height);
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Where to draw something in a page's own coordinates so that it fills a mark upright. */
export type PageRect = {
  /** The corner that is shown at the mark's bottom left. */
  x: number;
  y: number;
  /** The size as shown, in points. */
  width: number;
  height: number;
  /** Counter-clockwise turn, in degrees, that makes it read upright on the shown page. */
  angle: number;
};

/**
 * A mark in the page's own coordinates: the page's crop box need not start at
 * the origin, and a page the file turns is shown turned, so the picture is
 * turned the other way to read upright. Pass the result to pdf-lib's
 * `drawImage` as `{ x, y, width, height, rotate: degrees(angle) }`.
 */
export function markToPageRect(mark: Mark, frame: PageFrame): PageRect {
  checkMark(mark);
  const shown = displaySize(frame);
  const width = mark.width * shown.width;
  const height = mark.height * shown.height;
  // The stamp engine measures from the bottom left of the shown page, upwards.
  const { x, y, angle } = toPageSpace(
    frame,
    mark.x * shown.width,
    (1 - mark.y - mark.height) * shown.height,
  );
  return { x, y, width, height, angle };
}
