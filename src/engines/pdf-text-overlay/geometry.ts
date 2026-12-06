/**
 * Where a stamp goes. Everything here works in "view" coordinates: the page as
 * a reader sees it, after the page's own rotation, with the origin at the
 * bottom left and y going up, in points. `toPageSpace` then maps a view point
 * and angle back into the page's own coordinates for drawing.
 */

export const ANCHORS = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;
export type Anchor = (typeof ANCHORS)[number];

/** A line of text: its advance width, and how far it reaches above and below the baseline. */
export type LineBox = { width: number; ascent: number; descent: number };

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
/** Where to start drawing a line: the left end of its baseline, and its angle, counterclockwise. */
export type Placement = Point & { angle: number };

const RADIANS = Math.PI / 180;

/** The upright rectangle that holds a line box turned by `angle` degrees. */
export function boundsOf(box: LineBox, angle: number): Size {
  const cos = Math.abs(Math.cos(angle * RADIANS));
  const sin = Math.abs(Math.sin(angle * RADIANS));
  const height = box.ascent + box.descent;
  return { width: box.width * cos + height * sin, height: box.width * sin + height * cos };
}

/** The baseline start for a line box turned by `angle` and centred on `center`. */
export function placeAround(center: Point, box: LineBox, angle: number): Placement {
  const cos = Math.cos(angle * RADIANS);
  const sin = Math.sin(angle * RADIANS);
  const dx = -box.width / 2;
  const dy = box.descent - (box.ascent + box.descent) / 2;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos, angle };
}

/**
 * Places a line box at one of nine spots on a view, `margin` points in from
 * the edges it touches. The turned box's bounds, not the text's baseline, are
 * what keep the margin, so a turned stamp never pokes off the page.
 */
export function placeAt(
  view: Size,
  box: LineBox,
  anchor: Anchor,
  margin: number,
  angle = 0,
): Placement {
  const bounds = boundsOf(box, angle);
  const [vertical, horizontal] = anchor === 'center' ? ['middle', 'center'] : anchor.split('-');
  const x =
    horizontal === 'left'
      ? margin + bounds.width / 2
      : horizontal === 'right'
        ? view.width - margin - bounds.width / 2
        : view.width / 2;
  const y =
    vertical === 'top'
      ? view.height - margin - bounds.height / 2
      : vertical === 'bottom'
        ? margin + bounds.height / 2
        : view.height / 2;
  return placeAround({ x, y }, box, angle);
}

/**
 * Centres of a tiled pattern that covers the whole view: rows `gap` points
 * apart, every other row shifted by half a step like brickwork, and the middle
 * copy at the centre of the view. Only copies that touch the view are listed.
 */
export function tileCenters(view: Size, bounds: Size, gap: number): Point[] {
  const stepX = Math.max(1, bounds.width + gap);
  const stepY = Math.max(1, bounds.height + gap);
  const centers: Point[] = [];
  const rows = Math.ceil((view.height / 2 + bounds.height) / stepY);
  const columns = Math.ceil((view.width / 2 + bounds.width) / stepX) + 1;
  for (let row = -rows; row <= rows; row += 1) {
    const y = view.height / 2 + row * stepY;
    if (y + bounds.height / 2 < 0 || y - bounds.height / 2 > view.height) continue;
    const shift = Math.abs(row) % 2 === 1 ? stepX / 2 : 0;
    for (let column = -columns; column <= columns; column += 1) {
      const x = view.width / 2 + shift + column * stepX;
      if (x + bounds.width / 2 < 0 || x - bounds.width / 2 > view.width) continue;
      centers.push({ x, y });
    }
  }
  return centers;
}

/** How many copies `tileCenters` would return, without building them. */
export function tileCount(view: Size, bounds: Size, gap: number): number {
  const stepX = Math.max(1, bounds.width + gap);
  const stepY = Math.max(1, bounds.height + gap);
  return (
    (Math.floor((view.height + bounds.height) / stepY) + 2) *
    (Math.floor((view.width + bounds.width) / stepX) + 2)
  );
}

/** A page's visible area in its own coordinates. */
export type Box = { x: number; y: number; width: number; height: number };

/** The size of the visible area as a reader sees it, after a rotation of 0, 90, 180 or 270. */
export function viewSize(box: Box, rotation: number): Size {
  return rotation === 90 || rotation === 270
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

/**
 * Maps a placement on the view into the page's coordinates. `rotation` is the
 * page's clockwise display rotation, so text drawn upright on the view comes
 * out upright in every reader.
 */
export function toPageSpace(placement: Placement, box: Box, rotation: number): Placement {
  const { x: u, y: v, angle } = placement;
  switch (rotation) {
    case 90:
      return { x: box.x + box.width - v, y: box.y + u, angle: angle + 90 };
    case 180:
      return { x: box.x + box.width - u, y: box.y + box.height - v, angle: angle + 180 };
    case 270:
      return { x: box.x + v, y: box.y + box.height - u, angle: angle + 270 };
    default:
      return { x: box.x + u, y: box.y + v, angle };
  }
}

/** A point `distance` along, and `rise` across, a line at `angle` from `origin`. */
export function along(origin: Point, angle: number, distance: number, rise = 0): Point {
  const cos = Math.cos(angle * RADIANS);
  const sin = Math.sin(angle * RADIANS);
  return { x: origin.x + distance * cos - rise * sin, y: origin.y + distance * sin + rise * cos };
}
