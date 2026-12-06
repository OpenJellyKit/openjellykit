/**
 * The arithmetic of the grid: where a dragged page would land, where the
 * arrow keys lead, and how fast to scroll near an edge. Every cell of the
 * grid is the same size, so none of this needs to measure the cells one by
 * one, and none of it needs a DOM to be tested.
 */

export type GridGeometry = {
  /** Top-left corner of the first cell, in the same coordinates as the pointer. */
  left: number;
  top: number;
  cellWidth: number;
  cellHeight: number;
  columnGap: number;
  rowGap: number;
  columns: number;
  /** How many cells the grid shows. */
  count: number;
};

export type Insertion = {
  /** The dragged pages go before the cell at this index; `count` means the end. */
  index: number;
  /** Where to draw the marker: the row, and the gap before this column (0 to `columns`). */
  row: number;
  column: number;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Where pages dropped at a point would be inserted. */
export function insertionAt(x: number, y: number, grid: GridGeometry): Insertion {
  const columns = Math.max(1, grid.columns);
  const count = Math.max(0, grid.count);
  const lastRow = Math.max(0, Math.ceil(count / columns) - 1);
  const rowPitch = grid.cellHeight + grid.rowGap;
  const columnPitch = grid.cellWidth + grid.columnGap;
  const row = clamp(
    rowPitch > 0 ? Math.floor((y - grid.top + grid.rowGap / 2) / rowPitch) : 0,
    0,
    lastRow,
  );
  const inRow = clamp(count - row * columns, 0, columns);
  const column = clamp(
    columnPitch > 0 ? Math.round((x - grid.left + grid.columnGap / 2) / columnPitch) : 0,
    0,
    inRow,
  );
  return { index: Math.min(count, row * columns + column), row, column };
}

/** The marker for an insertion: a vertical bar in the gap, the height of a cell. */
export function markerAt(
  insertion: Insertion,
  grid: GridGeometry,
): { x: number; y: number; height: number } {
  return {
    x: grid.left + insertion.column * (grid.cellWidth + grid.columnGap) - grid.columnGap / 2,
    y: grid.top + insertion.row * (grid.cellHeight + grid.rowGap),
    height: grid.cellHeight,
  };
}

export type StepKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End';

export function isStepKey(key: string): key is StepKey {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'Home' ||
    key === 'End'
  );
}

/**
 * The cell the focus moves to from `index`. Left and right run on across
 * rows, as reading does; up and down keep the column, and down from above a
 * short last row lands on the last cell. Home and End go to the ends of the
 * row, or of the whole grid with `whole`.
 */
export function stepFocus(
  index: number,
  key: StepKey,
  columns: number,
  count: number,
  whole = false,
): number {
  if (count <= 0) return 0;
  const cols = Math.max(1, columns);
  const at = clamp(index, 0, count - 1);
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, at - 1);
    case 'ArrowRight':
      return Math.min(count - 1, at + 1);
    case 'ArrowUp':
      return at - cols >= 0 ? at - cols : at;
    case 'ArrowDown': {
      if (at + cols < count) return at + cols;
      const lastRowStart = Math.floor((count - 1) / cols) * cols;
      return at < lastRowStart ? count - 1 : at;
    }
    case 'Home':
      return whole ? 0 : at - (at % cols);
    case 'End':
      return whole ? count - 1 : Math.min(count - 1, at - (at % cols) + cols - 1);
  }
}

/**
 * Where pages being moved by keyboard go next. `index` counts the cells that
 * are not moving, so it runs from 0 to `rest` (the end).
 */
export function stepInsertion(index: number, key: StepKey, columns: number, rest: number): number {
  const cols = Math.max(1, columns);
  const at = clamp(index, 0, Math.max(0, rest));
  switch (key) {
    case 'ArrowLeft':
      return Math.max(0, at - 1);
    case 'ArrowRight':
      return Math.min(rest, at + 1);
    case 'ArrowUp':
      return Math.max(0, at - cols);
    case 'ArrowDown':
      return Math.min(rest, at + cols);
    case 'Home':
      return 0;
    case 'End':
      return Math.max(0, rest);
  }
}

/**
 * How far to scroll this frame, in pixels, while a page is dragged at height
 * `y` in a viewport `height` tall whose top `inset` pixels are covered by bars
 * that stay put. Negative scrolls up. The pull grows the closer the pointer is
 * to the edge and is nothing in between.
 */
export function edgeScroll(y: number, height: number, inset = 0, zone = 72, fastest = 22): number {
  if (!(height > 0) || !(zone > 0)) return 0;
  const top = inset + zone;
  const bottom = height - zone;
  if (top >= bottom) return 0;
  if (y < top) return -Math.ceil(clamp((top - y) / zone, 0, 1) * fastest);
  if (y > bottom) return Math.ceil(clamp((y - bottom) / zone, 0, 1) * fastest);
  return 0;
}

/**
 * The whole pixels to scroll for a pull of `pull` (pixels per 60 Hz frame, from `edgeScroll`)
 * over `elapsed` milliseconds, so the page moves at the same speed whatever the display's
 * refresh rate. At least one pixel, always towards the pull: frames can share a timestamp
 * where timers are coarsened, and must not then move the page the other way.
 */
export function edgeStep(pull: number, elapsed: number): number {
  if (pull === 0) return 0;
  const step = pull * (Math.min(200, Math.max(0, elapsed)) / (1000 / 60));
  return pull > 0 ? Math.max(1, Math.round(step)) : Math.min(-1, Math.round(step));
}

/**
 * Whether a pull from `edgeScroll` should be followed. A page that is picked
 * up near an edge must not start the screen moving by itself: the pointer has
 * to have travelled towards that edge, by more than `slack` pixels, from
 * where the page was lifted.
 */
export function headsForEdge(pull: number, y: number, liftedAt: number, slack = 8): boolean {
  if (pull > 0) return y > liftedAt + slack;
  if (pull < 0) return y < liftedAt - slack;
  return false;
}
