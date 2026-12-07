/*
 * The geometry of what is marked on the screenshot: making, finding, moving and resizing marks,
 * and the shapes they are drawn as. Pure arithmetic, like logic.ts, but kept apart from it: none
 * of this is needed until someone starts to annotate, so it is loaded then (see annotate.ts).
 */

import { clamp } from '@/lib/format';
import type { Handle, Layout, Mark, MarkKind, Marks, Metrics, Point, Rect, Size } from './logic';
import { s } from './strings';

/** A point on the page as a point of the screenshot. Not clamped: it may lie outside it. */
export function toSourcePoint(
  client: Point,
  box: { left: number; top: number; width: number; height: number },
  layout: Layout,
): Point {
  if (!(box.width > 0) || !(box.height > 0)) return { x: 0, y: 0 };
  return {
    x: ((client.x - box.left) / box.width) * layout.canvas.width - layout.screen.x,
    y: ((client.y - box.top) / box.height) * layout.canvas.height - layout.screen.y,
  };
}

/** A rectangle of the screenshot in percent of the whole picture, for laying a control over it. */
export function toStagePercent(
  rect: Rect,
  layout: Layout,
): { left: number; top: number; width: number; height: number } {
  return {
    left: ((layout.screen.x + rect.x) / layout.canvas.width) * 100,
    top: ((layout.screen.y + rect.y) / layout.canvas.height) * 100,
    width: (rect.width / layout.canvas.width) * 100,
    height: (rect.height / layout.canvas.height) * 100,
  };
}

export function clampPoint(point: Point, bounds: Size): Point {
  return {
    x: clamp(Math.round(point.x), 0, bounds.width),
    y: clamp(Math.round(point.y), 0, bounds.height),
  };
}

/** The whole-pixel rectangle between two corners, kept inside the screenshot, never empty. */
export function rectBetween(a: Point, b: Point, bounds: Size): Rect {
  const p = clampPoint(a, bounds);
  const q = clampPoint(b, bounds);
  const width = Math.min(bounds.width, Math.max(1, Math.abs(q.x - p.x)));
  const height = Math.min(bounds.height, Math.max(1, Math.abs(q.y - p.y)));
  return {
    x: clamp(Math.min(p.x, q.x), 0, bounds.width - width),
    y: clamp(Math.min(p.y, q.y), 0, bounds.height - height),
    width,
    height,
  };
}

/** A rectangle of a comfortable size around a point: what a tap with a box tool leaves. */
export function rectAround(centre: Point, bounds: Size): Rect {
  const width = clamp(Math.round(bounds.width * 0.24), 1, bounds.width);
  const height = clamp(Math.round(bounds.height * 0.14), 1, bounds.height);
  return {
    x: clamp(Math.round(centre.x - width / 2), 0, bounds.width - width),
    y: clamp(Math.round(centre.y - height / 2), 0, bounds.height - height),
    width,
    height,
  };
}

/** An arrow pointing at `tip` from below and to the left: what a tap with the arrow tool leaves. */
export function arrowTo(tip: Point, bounds: Size, metrics: Metrics): { from: Point; to: Point } {
  const to = clampPoint(tip, bounds);
  const reach = metrics.head * 4;
  // Away from whichever edges are near, so the arrow keeps its length inside the picture.
  const dx = to.x - reach >= 0 ? -reach : reach;
  const dy = to.y + reach * 0.7 <= bounds.height ? reach * 0.7 : -reach * 0.7;
  return { from: clampPoint({ x: to.x + dx, y: to.y + dy }, bounds), to };
}

/** The id for the next mark: one more than any in use. */
export function nextId(marks: Marks): number {
  return marks.reduce((most, mark) => Math.max(most, mark.id), 0) + 1;
}

/** A new mark of this kind in the middle of the screenshot, for making one without a pointer. */
export function centredMark(
  kind: MarkKind,
  marks: Marks,
  bounds: Size,
  metrics: Metrics,
  color: string,
): Mark {
  const id = nextId(marks);
  // Each one a little further along, so several made in a row do not hide one another.
  const step = (marks.length % 6) * metrics.badge * 1.5;
  const centre = { x: bounds.width / 2 + step, y: bounds.height / 2 + step };
  switch (kind) {
    case 'redact':
      return { id, kind, rect: rectAround(centre, bounds) };
    case 'box':
      return { id, kind, rect: rectAround(centre, bounds), color };
    case 'arrow':
      return { id, kind, ...arrowTo(centre, bounds, metrics), color };
    case 'badge':
      return { id, kind, at: clampPoint(centre, bounds), color };
  }
}

/** The number a step badge shows: its place among the badges, in the order they were added. */
export function badgeNumber(marks: Marks, id: number): number {
  let count = 0;
  for (const mark of marks) {
    if (mark.kind !== 'badge') continue;
    count += 1;
    if (mark.id === id) return count;
  }
  return 0;
}

/** The box a mark is drawn inside, in pixels of the screenshot. */
export function markBounds(mark: Mark, metrics: Metrics): Rect {
  switch (mark.kind) {
    case 'redact':
      return mark.rect;
    case 'box': {
      const half = metrics.stroke / 2;
      return {
        x: mark.rect.x - half,
        y: mark.rect.y - half,
        width: mark.rect.width + metrics.stroke,
        height: mark.rect.height + metrics.stroke,
      };
    }
    case 'arrow': {
      const half = metrics.head / 2;
      const x = Math.min(mark.from.x, mark.to.x) - half;
      const y = Math.min(mark.from.y, mark.to.y) - half;
      return {
        x,
        y,
        width: Math.abs(mark.to.x - mark.from.x) + metrics.head,
        height: Math.abs(mark.to.y - mark.from.y) + metrics.head,
      };
    }
    case 'badge':
      return {
        x: mark.at.x - metrics.badge,
        y: mark.at.y - metrics.badge,
        width: metrics.badge * 2,
        height: metrics.badge * 2,
      };
  }
}

/** How far a point is from the nearest point of a segment. */
export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / length, 0, 1);
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

function inside(point: Point, rect: Rect, grow: number): boolean {
  return (
    point.x >= rect.x - grow &&
    point.x <= rect.x + rect.width + grow &&
    point.y >= rect.y - grow &&
    point.y <= rect.y + rect.height + grow
  );
}

/** Whether a point is on a mark, give or take `slop`. A box is its outline, not what it frames. */
export function hitsMark(mark: Mark, point: Point, metrics: Metrics, slop: number): boolean {
  switch (mark.kind) {
    case 'redact':
      return inside(point, mark.rect, slop);
    case 'box': {
      const reach = metrics.stroke / 2 + slop;
      if (!inside(point, mark.rect, reach)) return false;
      const { rect } = mark;
      // Inside the outline's inner edge is the picture, unless the box is too small to have one.
      const hollow =
        point.x > rect.x + reach &&
        point.x < rect.x + rect.width - reach &&
        point.y > rect.y + reach &&
        point.y < rect.y + rect.height - reach;
      return !hollow;
    }
    case 'arrow':
      return distanceToSegment(point, mark.from, mark.to) <= metrics.head / 2 + slop;
    case 'badge':
      return Math.hypot(point.x - mark.at.x, point.y - mark.at.y) <= metrics.badge + slop;
  }
}

/** The mark under a point: the one drawn last wins, as it is the one seen. */
export function hitTest(marks: Marks, point: Point, metrics: Metrics, slop = 0): number | null {
  for (let index = marks.length - 1; index >= 0; index -= 1) {
    const mark = marks[index];
    if (mark && hitsMark(mark, point, metrics, slop)) return mark.id;
  }
  return null;
}

/** Moves a mark, stopping it whole at the screenshot's edges. */
export function moveMark(mark: Mark, dx: number, dy: number, bounds: Size): Mark {
  switch (mark.kind) {
    case 'redact':
    case 'box': {
      const { rect } = mark;
      return {
        ...mark,
        rect: {
          ...rect,
          x: clamp(Math.round(rect.x + dx), 0, Math.max(0, bounds.width - rect.width)),
          y: clamp(Math.round(rect.y + dy), 0, Math.max(0, bounds.height - rect.height)),
        },
      };
    }
    case 'arrow': {
      // Both ends move by the same amount, so the arrow keeps its length and direction.
      const left = Math.min(mark.from.x, mark.to.x);
      const right = Math.max(mark.from.x, mark.to.x);
      const top = Math.min(mark.from.y, mark.to.y);
      const bottom = Math.max(mark.from.y, mark.to.y);
      const mx = clamp(Math.round(dx), -left, Math.max(-left, bounds.width - right));
      const my = clamp(Math.round(dy), -top, Math.max(-top, bounds.height - bottom));
      return {
        ...mark,
        from: { x: mark.from.x + mx, y: mark.from.y + my },
        to: { x: mark.to.x + mx, y: mark.to.y + my },
      };
    }
    case 'badge':
      return { ...mark, at: clampPoint({ x: mark.at.x + dx, y: mark.at.y + dy }, bounds) };
  }
}

/** The corners of a box, or the ends of an arrow, that can be taken hold of. A badge has none. */
export function handlesOf(mark: Mark): readonly Handle[] {
  if (mark.kind === 'arrow') return ['from', 'to'];
  if (mark.kind === 'badge') return [];
  return ['nw', 'ne', 'se', 'sw'];
}

/** Where a handle sits, in pixels of the screenshot. */
export function handlePoint(mark: Mark, handle: Handle): Point {
  if (mark.kind === 'arrow') return handle === 'from' ? mark.from : mark.to;
  if (mark.kind === 'badge') return mark.at;
  const { rect } = mark;
  return {
    x: handle === 'nw' || handle === 'sw' ? rect.x : rect.x + rect.width,
    y: handle === 'nw' || handle === 'ne' ? rect.y : rect.y + rect.height,
  };
}

const OPPOSITE: Record<Handle, Handle> = {
  nw: 'se',
  ne: 'sw',
  se: 'nw',
  sw: 'ne',
  from: 'to',
  to: 'from',
};

/** Drags one handle of a mark to a point. The opposite corner, or the other end, stays put. */
export function resizeMark(mark: Mark, handle: Handle, to: Point, bounds: Size): Mark {
  switch (mark.kind) {
    case 'arrow':
      return handle === 'from'
        ? { ...mark, from: clampPoint(to, bounds) }
        : { ...mark, to: clampPoint(to, bounds) };
    case 'badge':
      return { ...mark, at: clampPoint(to, bounds) };
    default:
      return { ...mark, rect: rectBetween(handlePoint(mark, OPPOSITE[handle]), to, bounds) };
  }
}

/**
 * A step from the keyboard. Plain, it moves the mark; with `resize` it grows or shrinks a box
 * from its top left corner, or moves the head of an arrow.
 */
export function nudgeMark(mark: Mark, dx: number, dy: number, bounds: Size, resize: boolean): Mark {
  if (!resize || mark.kind === 'badge') return moveMark(mark, dx, dy, bounds);
  if (mark.kind === 'arrow') {
    return { ...mark, to: clampPoint({ x: mark.to.x + dx, y: mark.to.y + dy }, bounds) };
  }
  const { rect } = mark;
  return {
    ...mark,
    rect: {
      ...rect,
      width: clamp(Math.round(rect.width + dx), 1, Math.max(1, bounds.width - rect.x)),
      height: clamp(Math.round(rect.height + dy), 1, Math.max(1, bounds.height - rect.y)),
    },
  };
}

/** What a mark is called: "Arrow", "Step 2". */
export function markName(mark: Mark, marks: Marks): string {
  switch (mark.kind) {
    case 'redact':
      return s.kindRedact;
    case 'box':
      return s.kindBox;
    case 'arrow':
      return s.kindArrow;
    case 'badge':
      return s.kindBadge(badgeNumber(marks, mark.id));
  }
}

/** Where a mark is, in words: its size and corner, the point an arrow aims at, a badge's centre. */
export function markPlace(mark: Mark): string {
  switch (mark.kind) {
    case 'arrow':
      return s.arrowPlace(mark.to.x, mark.to.y);
    case 'badge':
      return s.pointPlace(mark.at.x, mark.at.y);
    default:
      return s.rectPlace(mark.rect.width, mark.rect.height, mark.rect.x, mark.rect.y);
  }
}

/** The same marks with one replaced, or added at the end when it is new. */
export function putMark(marks: Marks, mark: Mark): Mark[] {
  return marks.some((other) => other.id === mark.id)
    ? marks.map((other) => (other.id === mark.id ? mark : other))
    : [...marks, mark];
}

export function removeMark(marks: Marks, id: number): Mark[] {
  return marks.filter((mark) => mark.id !== id);
}

/** A mark in another color. A hidden area has none to change. */
export function recolorMark(mark: Mark, color: string): Mark {
  return mark.kind === 'redact' ? mark : { ...mark, color };
}

/**
 * The outline of an arrow from tail to tip: a shaft that widens toward a triangular head. Seven
 * points, clockwise from the tail. The head is shortened on an arrow too short to carry it.
 */
export function arrowOutline(from: Point, to: Point, metrics: Metrics): Point[] {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return [];
  const ux = (to.x - from.x) / length;
  const uy = (to.y - from.y) / length;
  // Across the arrow, to the left of its direction.
  const nx = uy;
  const ny = -ux;
  const head = Math.min(metrics.head, length * 0.6);
  const wing = head * 0.46;
  const neck = Math.min(metrics.shaft / 2, wing * 0.5);
  const tail = neck * 0.45;
  const base = { x: to.x - ux * head, y: to.y - uy * head };
  const at = (origin: Point, across: number): Point => ({
    x: origin.x + nx * across,
    y: origin.y + ny * across,
  });
  return [
    at(from, tail),
    at(base, neck),
    at(base, wing),
    to,
    at(base, -wing),
    at(base, -neck),
    at(from, -tail),
  ];
}

/** How many squares a pixelated area is cut into: at least one each way. */
export function redactionGrid(rect: Size, block: number): { columns: number; rows: number } {
  const side = Math.max(1, block);
  return {
    columns: Math.max(1, Math.ceil(rect.width / side)),
    rows: Math.max(1, Math.ceil(rect.height / side)),
  };
}
