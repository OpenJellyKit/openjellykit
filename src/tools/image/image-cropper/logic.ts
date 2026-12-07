import { fitScale, type EncodeType, type Size } from '@/engines/image-canvas';
import { outputName } from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import { clamp, formatNumber } from '@/lib/format';
import type { Options } from './options';
import { s } from './strings';

/**
 * The arithmetic of the crop stage. Everything is in whole pixels of the picture as it is shown
 * (after any turn or mirror), with x growing to the right and y downwards, so what the stage
 * draws, what the number fields say and what is saved are the same four numbers.
 */

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** Where the selection is taken hold of: a corner or the middle of a side. */
export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: readonly Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * How the picture is shown: mirrored left to right and top to bottom first, then turned
 * clockwise by quarter turns. The order is the image-canvas engine's (`planRender`), so the same
 * three values draw the preview and the saved file.
 */
export type Orientation = { quarters: 0 | 1 | 2 | 3; flipH: boolean; flipV: boolean };
export const UPRIGHT: Orientation = { quarters: 0, flipH: false, flipV: false };

type Aspect = Pick<Options, 'aspect' | 'swapped'>;
type Driver = 'width' | 'height';

/** A side of the picture as a whole number of pixels, at least one. */
function side(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.round(value)) : 1;
}

function whole(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.round(value) : fallback;
}

/** A ratio that can be held, or null: zero, negative and NaN all mean "free". */
function usable(ratio: number | null): number | null {
  return ratio !== null && Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

/** Refuses a picture with no pixels: there is nothing to select on it. */
export function checkPicture(size: Size): Size {
  if (
    !(Number.isFinite(size.width) && Number.isFinite(size.height)) ||
    size.width < 1 ||
    size.height < 1
  ) {
    throw new ToolError(s.noPixels);
  }
  return size;
}

/* -------------------------------------------------------------------------- */
/* Aspect ratio                                                                */
/* -------------------------------------------------------------------------- */

/** The two sides of the locked shape, turned on its side when `swapped`; null while free. */
export function aspectTerms(options: Aspect): [number, number] | null {
  if (options.aspect === 'free') return null;
  const [w, h] = options.aspect.split(':').map(Number) as [number, number];
  return options.swapped && w !== h ? [h, w] : [w, h];
}

/** Width over height of the locked shape, or null while the selection is free. */
export function aspectRatio(options: Aspect): number | null {
  const terms = aspectTerms(options);
  return terms ? terms[0] / terms[1] : null;
}

const PRESETS: readonly Options['aspect'][] = ['1:1', '4:3', '3:2', '16:9', '4:5', '9:16'];

/**
 * The locked shape turned on its side: landscape to portrait and back. Where the turned shape is
 * a choice of its own (16:9 and 9:16) that choice is made, so one shape never has two names.
 * Free and square have no other way up and come back unchanged.
 */
export function swapAspect(options: Aspect): Aspect {
  const terms = aspectTerms(options);
  if (!terms || terms[0] === terms[1]) return { aspect: options.aspect, swapped: options.swapped };
  const turned = `${terms[1]}:${terms[0]}`;
  const named = PRESETS.find((preset) => preset === turned);
  if (named) return { aspect: named, swapped: false };
  return { aspect: options.aspect, swapped: !options.swapped };
}

/* -------------------------------------------------------------------------- */
/* The selection                                                               */
/* -------------------------------------------------------------------------- */

/** The whole picture. */
export function fullRect(bounds: Size): Rect {
  return { x: 0, y: 0, width: side(bounds.width), height: side(bounds.height) };
}

/**
 * The same selection in whole pixels and inside the picture: at least 1 × 1, no larger than the
 * picture, and moved (not squeezed) back in when it hangs over an edge. Numbers that are not
 * numbers fall back to the whole picture.
 */
export function clampRect(rect: Rect, bounds: Size): Rect {
  const W = side(bounds.width);
  const H = side(bounds.height);
  const width = clamp(whole(rect.width, W), 1, W);
  const height = clamp(whole(rect.height, H), 1, H);
  return {
    x: clamp(whole(rect.x, 0), 0, W - width),
    y: clamp(whole(rect.y, 0), 0, H - height),
    width,
    height,
  };
}

/**
 * A whole-pixel size of the given proportions, as near `want` (measured along `by`) as the room
 * allows. When the room runs out, one side takes all of it, so the largest selection of a shape
 * always touches two opposite edges. Each side is at least one pixel, which is the only time the
 * proportions give way: a picture one pixel tall cannot hold a 9:16 selection.
 */
function lockedSize(want: number, ratio: number, maxW: number, maxH: number, by: Driver): Size {
  const asked = Number.isFinite(want) ? want : 0;
  const widest = Math.min(maxW, maxH * ratio);
  const wantWidth = by === 'width' ? asked : asked * ratio;
  if (wantWidth >= widest) {
    return maxH * ratio <= maxW
      ? { width: clamp(Math.round(maxH * ratio), 1, maxW), height: maxH }
      : { width: maxW, height: clamp(Math.round(maxW / ratio), 1, maxH) };
  }
  if (by === 'width') {
    const width = clamp(Math.round(asked), 1, maxW);
    return { width, height: clamp(Math.round(width / ratio), 1, maxH) };
  }
  const height = clamp(Math.round(asked), 1, maxH);
  return { width: clamp(Math.round(height * ratio), 1, maxW), height };
}

/**
 * The selection given a shape: the same middle and, as nearly as the picture allows, the same
 * area, so choosing 1:1 on a whole photo selects its largest square and stepping through the
 * shapes never shrinks the selection for good. With no ratio it is only made to fit.
 */
export function fitAspect(rect: Rect, bounds: Size, ratio: number | null): Rect {
  const current = clampRect(rect, bounds);
  const held = usable(ratio);
  if (held === null) return current;
  const W = side(bounds.width);
  const H = side(bounds.height);
  const size = lockedSize(Math.sqrt(current.width * current.height * held), held, W, H, 'width');
  return {
    x: clamp(Math.round(current.x + current.width / 2 - size.width / 2), 0, W - size.width),
    y: clamp(Math.round(current.y + current.height / 2 - size.height / 2), 0, H - size.height),
    ...size,
  };
}

/** The selection moved by a distance in picture pixels, stopping at the picture's edges. */
export function moveRect(rect: Rect, dx: number, dy: number, bounds: Size): Rect {
  const current = clampRect(rect, bounds);
  return clampRect(
    { ...current, x: current.x + whole(dx, 0), y: current.y + whole(dy, 0) },
    bounds,
  );
}

/** One edge fixed at `anchor`, the other following `to`: never empty, never outside 0…max. */
function span(anchor: number, to: number, max: number, prefer: 1 | -1): [number, number] {
  let other = clamp(whole(to, anchor), 0, max);
  if (other === anchor) {
    // One pixel is the least there is. It goes the way the handle points, where there is room.
    other = anchor + prefer;
    if (other < 0 || other > max) other = anchor - prefer;
  }
  return other > anchor ? [anchor, other] : [other, anchor];
}

/**
 * The rectangle between a fixed corner and a point that is being dragged. Dragging past the fixed
 * corner turns the rectangle over, as a selection drawn in any direction must. With a ratio the
 * longer pull decides the size and the rectangle stops where either side meets an edge.
 */
function between(
  anchor: Point,
  to: Point,
  bounds: Size,
  ratio: number | null,
  prefer: { x: 1 | -1; y: 1 | -1 },
): Rect {
  const W = side(bounds.width);
  const H = side(bounds.height);
  if (ratio === null) {
    const [left, right] = span(anchor.x, to.x, W, prefer.x);
    const [top, bottom] = span(anchor.y, to.y, H, prefer.y);
    return { x: left, y: top, width: right - left, height: bottom - top };
  }
  const pullX = Number.isFinite(to.x) ? to.x - anchor.x : 0;
  const pullY = Number.isFinite(to.y) ? to.y - anchor.y : 0;
  let dirX = pullX === 0 ? prefer.x : pullX > 0 ? 1 : -1;
  let dirY = pullY === 0 ? prefer.y : pullY > 0 ? 1 : -1;
  // A corner on the picture's edge has room on one side only.
  if (dirX > 0 ? anchor.x >= W : anchor.x <= 0) dirX = -dirX as 1 | -1;
  if (dirY > 0 ? anchor.y >= H : anchor.y <= 0) dirY = -dirY as 1 | -1;
  const roomX = dirX > 0 ? W - anchor.x : anchor.x;
  const roomY = dirY > 0 ? H - anchor.y : anchor.y;
  const byWidth = Math.abs(pullX) >= Math.abs(pullY) * ratio;
  const size = byWidth
    ? lockedSize(Math.abs(pullX), ratio, roomX, roomY, 'width')
    : lockedSize(Math.abs(pullY), ratio, roomX, roomY, 'height');
  return {
    x: dirX > 0 ? anchor.x : anchor.x - size.width,
    y: dirY > 0 ? anchor.y : anchor.y - size.height,
    ...size,
  };
}

/**
 * The selection after one of its eight handles is dragged to `to`, a point in picture pixels.
 * A corner moves against the opposite corner, a side against the opposite side. With a ratio the
 * shape is kept: a corner follows the longer pull, and a side grows the selection evenly about
 * its middle, sliding it along an edge it would otherwise cross.
 */
export function resizeRect(
  rect: Rect,
  handle: Handle,
  to: Point,
  bounds: Size,
  ratio: number | null,
): Rect {
  const current = clampRect(rect, bounds);
  const held = usable(ratio);
  const W = side(bounds.width);
  const H = side(bounds.height);
  const left = current.x;
  const top = current.y;
  const right = current.x + current.width;
  const bottom = current.y + current.height;
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');

  if ((west || east) && (north || south)) {
    const anchor = { x: west ? right : left, y: north ? bottom : top };
    return between(anchor, to, bounds, held, { x: west ? -1 : 1, y: north ? -1 : 1 });
  }

  if (west || east) {
    const anchor = west ? right : left;
    const prefer = west ? -1 : 1;
    if (held === null) {
      const [x0, x1] = span(anchor, to.x, W, prefer);
      return { ...current, x: x0, width: x1 - x0 };
    }
    const pull = Number.isFinite(to.x) ? to.x - anchor : 0;
    let dir = pull === 0 ? prefer : pull > 0 ? 1 : -1;
    if (dir > 0 ? anchor >= W : anchor <= 0) dir = -dir;
    const room = dir > 0 ? W - anchor : anchor;
    const size = lockedSize(Math.abs(pull), held, room, H, 'width');
    return {
      x: dir > 0 ? anchor : anchor - size.width,
      y: clamp(Math.round(top + current.height / 2 - size.height / 2), 0, H - size.height),
      ...size,
    };
  }

  const anchor = north ? bottom : top;
  const prefer = north ? -1 : 1;
  if (held === null) {
    const [y0, y1] = span(anchor, to.y, H, prefer);
    return { ...current, y: y0, height: y1 - y0 };
  }
  const pull = Number.isFinite(to.y) ? to.y - anchor : 0;
  let dir = pull === 0 ? prefer : pull > 0 ? 1 : -1;
  if (dir > 0 ? anchor >= H : anchor <= 0) dir = -dir;
  const room = dir > 0 ? H - anchor : anchor;
  const size = lockedSize(Math.abs(pull), held, W, room, 'height');
  return {
    x: clamp(Math.round(left + current.width / 2 - size.width / 2), 0, W - size.width),
    y: dir > 0 ? anchor : anchor - size.height,
    ...size,
  };
}

/** Where a handle sits on a selection, in picture pixels: what a drag of it starts from. */
export function handlePoint(rect: Rect, handle: Handle): Point {
  const x = handle.includes('w')
    ? rect.x
    : handle.includes('e')
      ? rect.x + rect.width
      : rect.x + rect.width / 2;
  const y = handle.includes('n')
    ? rect.y
    : handle.includes('s')
      ? rect.y + rect.height
      : rect.y + rect.height / 2;
  return { x, y };
}

/** A new selection drawn from one point of the picture to another, in any direction. */
export function drawRect(from: Point, to: Point, bounds: Size, ratio: number | null): Rect {
  const anchor = {
    x: clamp(whole(from.x, 0), 0, side(bounds.width)),
    y: clamp(whole(from.y, 0), 0, side(bounds.height)),
  };
  return between(anchor, to, bounds, usable(ratio), { x: 1, y: 1 });
}

export type RectField = 'x' | 'y' | 'width' | 'height';

/**
 * The selection with one of its four numbers typed in. A position stops at the edge. A size is
 * taken as typed up to the picture's own, and the selection slides back from the right or the
 * bottom edge to make room for it; with a ratio the other side follows.
 */
export function setRectField(
  rect: Rect,
  field: RectField,
  value: number,
  bounds: Size,
  ratio: number | null,
): Rect {
  const current = clampRect(rect, bounds);
  if (!Number.isFinite(value)) return current;
  const W = side(bounds.width);
  const H = side(bounds.height);
  if (field === 'x') return clampRect({ ...current, x: value }, bounds);
  if (field === 'y') return clampRect({ ...current, y: value }, bounds);
  const held = usable(ratio);
  const size =
    held === null
      ? field === 'width'
        ? { width: clamp(Math.round(value), 1, W), height: current.height }
        : { width: current.width, height: clamp(Math.round(value), 1, H) }
      : lockedSize(value, held, W, H, field);
  return {
    x: Math.min(current.x, W - size.width),
    y: Math.min(current.y, H - size.height),
    ...size,
  };
}

/* -------------------------------------------------------------------------- */
/* Turning and mirroring                                                       */
/* -------------------------------------------------------------------------- */

/** The picture's size as shown: its sides change places after an odd number of quarter turns. */
export function orientedSize(source: Size, orientation: Orientation): Size {
  return orientation.quarters % 2 === 1
    ? { width: source.height, height: source.width }
    : { width: source.width, height: source.height };
}

/** One more quarter turn, clockwise (1) or anticlockwise (-1). */
export function turnOrientation(orientation: Orientation, turn: 1 | -1): Orientation {
  return {
    ...orientation,
    quarters: ((orientation.quarters + turn + 4) % 4) as Orientation['quarters'],
  };
}

/**
 * Mirrored as the person sees it: 'h' swaps left and right of the picture on screen. Mirrors
 * are stored as done before the turn, and after an odd number of quarter turns the picture's own
 * left and right lie along the screen's top and bottom, so the other mirror is the one to change.
 */
export function mirrorOrientation(orientation: Orientation, axis: 'h' | 'v'): Orientation {
  const own = orientation.quarters % 2 === 1 ? (axis === 'h' ? 'v' : 'h') : axis;
  return own === 'h'
    ? { ...orientation, flipH: !orientation.flipH }
    : { ...orientation, flipV: !orientation.flipV };
}

/** A selection carried along when the picture it lies on is turned a quarter turn. */
export function turnRect(rect: Rect, bounds: Size, turn: 1 | -1): { rect: Rect; bounds: Size } {
  const turned = { width: bounds.height, height: bounds.width };
  const { x, y, width, height } = rect;
  return turn === 1
    ? {
        rect: { x: bounds.height - (y + height), y: x, width: height, height: width },
        bounds: turned,
      }
    : {
        rect: { x: y, y: bounds.width - (x + width), width: height, height: width },
        bounds: turned,
      };
}

/** A selection carried along when the picture it lies on is mirrored. */
export function mirrorRect(rect: Rect, bounds: Size, axis: 'h' | 'v'): Rect {
  return axis === 'h'
    ? { ...rect, x: bounds.width - (rect.x + rect.width) }
    : { ...rect, y: bounds.height - (rect.y + rect.height) };
}

/**
 * The part of the stored picture that a selection on the shown picture covers: the turn undone,
 * then the mirrors. Cutting that part out and then turning and mirroring it gives exactly the
 * pixels inside the selection, without ever drawing the whole picture turned.
 */
export function toSourceRect(rect: Rect, source: Size, orientation: Orientation): Rect {
  let bounds = orientedSize(source, orientation);
  let out = clampRect(rect, bounds);
  for (let turn = 0; turn < orientation.quarters; turn += 1) {
    ({ rect: out, bounds } = turnRect(out, bounds, -1));
  }
  if (orientation.flipV) out = mirrorRect(out, bounds, 'v');
  if (orientation.flipH) out = mirrorRect(out, bounds, 'h');
  return out;
}

/* -------------------------------------------------------------------------- */
/* Screen and picture                                                          */
/* -------------------------------------------------------------------------- */

/** Most a small picture is enlarged on the stage: past this a pixel is a blur of its own. */
export const MAX_STAGE_ZOOM = 16;

/**
 * The size, in CSS pixels, at which the picture is shown: as large as the room it is given, its
 * proportions kept. A picture smaller than the room is enlarged, so a 64 pixel icon is still
 * something a finger can crop, up to `MAX_STAGE_ZOOM` times.
 */
export function stageSize(image: Size, room: Size): Size {
  const W = side(image.width);
  const H = side(image.height);
  const roomW = Number.isFinite(room.width) ? Math.max(1, room.width) : W;
  const roomH = Number.isFinite(room.height) ? Math.max(1, room.height) : H;
  const scale = Math.min(roomW / W, roomH / H, MAX_STAGE_ZOOM);
  return {
    width: Math.max(1, Math.round(W * scale)),
    height: Math.max(1, Math.round(H * scale)),
  };
}

/** The size the preview is drawn at: the picture's own, or smaller so its longer side fits. */
export function previewSize(image: Size, maxSide: number): Size {
  const W = side(image.width);
  const H = side(image.height);
  const scale = Math.min(1, maxSide / Math.max(W, H));
  return {
    width: Math.max(1, Math.round(W * scale)),
    height: Math.max(1, Math.round(H * scale)),
  };
}

/** A box on screen, as `getBoundingClientRect` gives it. */
export type ScreenBox = { left: number; top: number; width: number; height: number };

/**
 * A point on screen as a point of the picture, in picture pixels and not rounded: the stage may
 * show the picture at any size. A point outside the stage is outside the picture; what uses it
 * decides what that means.
 */
export function toImagePoint(client: Point, box: ScreenBox, image: Size): Point {
  if (!(box.width > 0 && box.height > 0)) return { x: 0, y: 0 };
  return {
    x: ((client.x - box.left) / box.width) * image.width,
    y: ((client.y - box.top) / box.height) * image.height,
  };
}

/** A length of the picture as a length on screen, in CSS pixels. */
export function toScreenLength(pixels: number, shown: number, image: number): number {
  return image > 0 ? (pixels / image) * shown : 0;
}

/** A selection as percentages of the picture, which place it on the stage at any size. */
export function rectPercent(rect: Rect, bounds: Size): ScreenBox {
  const W = side(bounds.width);
  const H = side(bounds.height);
  return {
    left: (rect.x / W) * 100,
    top: (rect.y / H) * 100,
    width: (rect.width / W) * 100,
    height: (rect.height / H) * 100,
  };
}

/* -------------------------------------------------------------------------- */
/* What is saved                                                               */
/* -------------------------------------------------------------------------- */

export type ExportPlan = {
  /** The part of the stored picture to cut out. */
  piece: Rect;
  /** How to draw that part: the engine's `rotate`, `flipH` and `flipV`. */
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  /** The size of the saved picture. */
  width: number;
  height: number;
  /** True when this device cannot draw the selection at full size and it is saved smaller. */
  reduced: boolean;
};

/**
 * What to cut and how to draw it. The saved picture has the selection's own size, pixel for
 * pixel, unless that is more than this device's canvas holds (`maxPixels`, from the engine's
 * `maxCanvasPixels()`): then it is made as large as the canvas allows, proportions kept.
 */
export function planExport(
  rect: Rect,
  source: Size,
  orientation: Orientation,
  maxPixels: number,
): ExportPlan {
  checkPicture(source);
  const selection = clampRect(rect, orientedSize(source, orientation));
  const scale = fitScale(selection, maxPixels);
  return {
    piece: toSourceRect(selection, source, orientation),
    rotate: orientation.quarters * 90,
    flipH: orientation.flipH,
    flipV: orientation.flipV,
    width: scale < 1 ? Math.max(1, Math.round(selection.width * scale)) : selection.width,
    height: scale < 1 ? Math.max(1, Math.round(selection.height * scale)) : selection.height,
    reduced: scale < 1,
  };
}

/** "beach.heic" cropped and saved as PNG -> "beach-cropped.png". */
export function croppedName(inputName: string, type: EncodeType): string {
  return outputName(inputName, type, '-cropped');
}

/** Shapes worth calling by name when a selection is within a pixel of them. */
const NAMED_SHAPES: readonly (readonly [number, number])[] = [
  [1, 1],
  [4, 3],
  [3, 4],
  [3, 2],
  [2, 3],
  [16, 9],
  [9, 16],
  [5, 4],
  [4, 5],
  [2, 1],
  [1, 2],
  [21, 9],
];

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/**
 * A size's proportions the way people say them: "16:9" when the sides reduce to small whole
 * numbers or are within a pixel of a common shape (1688 × 3000 is 9:16), otherwise the width for
 * a height of one, "2.39:1".
 */
export function describeAspect(width: number, height: number): string {
  const w = side(width);
  const h = side(height);
  const divisor = gcd(w, h);
  if (w / divisor <= 16 && h / divisor <= 16) return s.ratio(w / divisor, h / divisor);
  const near = NAMED_SHAPES.find(
    ([a, b]) => Math.round((h * a) / b) === w || Math.round((w * b) / a) === h,
  );
  if (near) return s.ratio(near[0], near[1]);
  return s.ratioToOne(formatNumber(w / h, 2));
}

/** How the saved picture compares with the whole one: "−1,200 × −300 px, 64% of the pixels". */
export function describeChange(size: Size, original: Size): string {
  const lostW = side(original.width) - side(size.width);
  const lostH = side(original.height) - side(size.height);
  if (lostW === 0 && lostH === 0) return s.wholePicture;
  const share =
    (side(size.width) * side(size.height)) / (side(original.width) * side(original.height));
  // A sliver of a large photo is not "0%": say less than one.
  const percent = share * 100 < 1 ? s.underOnePercent : s.percent(Math.round(share * 100));
  const signed = (lost: number) => (lost === 0 ? '0' : s.less(formatNumber(lost, 0)));
  return s.delta(signed(lostW), signed(lostH), percent);
}

/** A selection in words, for the stage's label and for what a screen reader is told. */
export function describeRect(rect: Rect): string {
  return s.selection(
    formatNumber(rect.width, 0),
    formatNumber(rect.height, 0),
    formatNumber(rect.x, 0),
    formatNumber(rect.y, 0),
  );
}
