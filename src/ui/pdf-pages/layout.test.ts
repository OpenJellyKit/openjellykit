import { describe, expect, it } from 'vitest';
import {
  edgeScroll,
  edgeStep,
  headsForEdge,
  insertionAt,
  isStepKey,
  markerAt,
  stepFocus,
  stepInsertion,
  type GridGeometry,
} from './layout';

/** Four columns of 100 by 150 cells, 10 apart, starting at (20, 50); ten cells: 4 + 4 + 2. */
const grid: GridGeometry = {
  left: 20,
  top: 50,
  cellWidth: 100,
  cellHeight: 150,
  columnGap: 10,
  rowGap: 10,
  columns: 4,
  count: 10,
};

describe('insertionAt', () => {
  it('inserts before the cell whose left half the pointer is over', () => {
    expect(insertionAt(30, 60, grid)).toEqual({ index: 0, row: 0, column: 0 });
    expect(insertionAt(60, 60, grid)).toEqual({ index: 0, row: 0, column: 0 });
    // Past the middle of the first cell: before the second.
    expect(insertionAt(80, 60, grid)).toEqual({ index: 1, row: 0, column: 1 });
    expect(insertionAt(20 + 110 * 2 + 10, 120, grid)).toEqual({ index: 2, row: 0, column: 2 });
  });

  it('marks the end of a row where the next row begins', () => {
    expect(insertionAt(455, 100, grid)).toEqual({ index: 4, row: 0, column: 4 });
    expect(insertionAt(25, 50 + 160 + 20, grid)).toEqual({ index: 4, row: 1, column: 0 });
  });

  it('stops at the end of a short last row', () => {
    expect(insertionAt(1000, 50 + 320 + 20, grid)).toEqual({ index: 10, row: 2, column: 2 });
    expect(insertionAt(1000, 9999, grid)).toEqual({ index: 10, row: 2, column: 2 });
  });

  it('clamps a pointer outside the grid to its nearest edge', () => {
    expect(insertionAt(-500, -500, grid)).toEqual({ index: 0, row: 0, column: 0 });
    expect(insertionAt(-500, 50 + 170, grid)).toEqual({ index: 4, row: 1, column: 0 });
  });

  it('copes with an empty grid and with one that has no size yet', () => {
    expect(insertionAt(10, 10, { ...grid, count: 0 })).toEqual({ index: 0, row: 0, column: 0 });
    const flat = { ...grid, cellWidth: 0, cellHeight: 0, columnGap: 0, rowGap: 0 };
    expect(insertionAt(10, 10, flat)).toEqual({ index: 0, row: 0, column: 0 });
    expect(insertionAt(10, 10, { ...grid, columns: 0 }).index).toBeLessThanOrEqual(10);
  });

  it('draws the marker in the gap before the column', () => {
    expect(markerAt({ index: 1, row: 0, column: 1 }, grid)).toEqual({ x: 125, y: 50, height: 150 });
    expect(markerAt({ index: 4, row: 0, column: 4 }, grid)).toEqual({ x: 455, y: 50, height: 150 });
    expect(markerAt({ index: 4, row: 1, column: 0 }, grid)).toEqual({ x: 15, y: 210, height: 150 });
  });
});

describe('stepFocus', () => {
  it('moves left and right across rows and stops at the ends', () => {
    expect(stepFocus(3, 'ArrowRight', 4, 10)).toBe(4);
    expect(stepFocus(4, 'ArrowLeft', 4, 10)).toBe(3);
    expect(stepFocus(0, 'ArrowLeft', 4, 10)).toBe(0);
    expect(stepFocus(9, 'ArrowRight', 4, 10)).toBe(9);
  });

  it('moves up and down within the column', () => {
    expect(stepFocus(1, 'ArrowDown', 4, 10)).toBe(5);
    expect(stepFocus(5, 'ArrowDown', 4, 10)).toBe(9);
    expect(stepFocus(5, 'ArrowUp', 4, 10)).toBe(1);
    expect(stepFocus(1, 'ArrowUp', 4, 10)).toBe(1);
  });

  it('lands on the last cell when the row below is too short', () => {
    expect(stepFocus(6, 'ArrowDown', 4, 10)).toBe(9);
    expect(stepFocus(7, 'ArrowDown', 4, 10)).toBe(9);
    expect(stepFocus(9, 'ArrowDown', 4, 10)).toBe(9);
    expect(stepFocus(8, 'ArrowDown', 4, 10)).toBe(8);
  });

  it('goes to the ends of the row, or of the grid', () => {
    expect(stepFocus(6, 'Home', 4, 10)).toBe(4);
    expect(stepFocus(5, 'End', 4, 10)).toBe(7);
    expect(stepFocus(8, 'End', 4, 10)).toBe(9);
    expect(stepFocus(6, 'Home', 4, 10, true)).toBe(0);
    expect(stepFocus(1, 'End', 4, 10, true)).toBe(9);
  });

  it('works in the two columns of a phone', () => {
    expect(stepFocus(0, 'ArrowDown', 2, 5)).toBe(2);
    expect(stepFocus(3, 'ArrowDown', 2, 5)).toBe(4);
    expect(stepFocus(4, 'ArrowUp', 2, 5)).toBe(2);
  });

  it('copes with an empty grid, one cell and a broken column count', () => {
    expect(stepFocus(0, 'ArrowRight', 4, 0)).toBe(0);
    expect(stepFocus(0, 'ArrowDown', 4, 1)).toBe(0);
    expect(stepFocus(99, 'ArrowLeft', 4, 3)).toBe(1);
    expect(stepFocus(1, 'ArrowDown', 0, 3)).toBe(2);
  });
});

describe('stepInsertion', () => {
  it('moves a page being carried one place or one row at a time', () => {
    // Nine cells stay; the insertion point runs from 0 to 9.
    expect(stepInsertion(3, 'ArrowRight', 4, 9)).toBe(4);
    expect(stepInsertion(3, 'ArrowLeft', 4, 9)).toBe(2);
    expect(stepInsertion(3, 'ArrowDown', 4, 9)).toBe(7);
    expect(stepInsertion(7, 'ArrowDown', 4, 9)).toBe(9);
    expect(stepInsertion(2, 'ArrowUp', 4, 9)).toBe(0);
    expect(stepInsertion(9, 'ArrowRight', 4, 9)).toBe(9);
    expect(stepInsertion(0, 'ArrowLeft', 4, 9)).toBe(0);
    expect(stepInsertion(5, 'Home', 4, 9)).toBe(0);
    expect(stepInsertion(5, 'End', 4, 9)).toBe(9);
    expect(stepInsertion(0, 'ArrowRight', 4, 0)).toBe(0);
  });
});

describe('isStepKey', () => {
  it('knows the keys that move', () => {
    expect(['ArrowLeft', 'ArrowUp', 'Home', 'End'].every(isStepKey)).toBe(true);
    expect(['a', 'Enter', ' ', 'PageDown'].some(isStepKey)).toBe(false);
  });
});

describe('edgeScroll', () => {
  it('does nothing in the middle of the screen', () => {
    expect(edgeScroll(400, 800)).toBe(0);
    expect(edgeScroll(72, 800)).toBe(0);
    expect(edgeScroll(728, 800)).toBe(0);
  });

  it('pulls harder the nearer the pointer is to an edge', () => {
    expect(edgeScroll(60, 800)).toBeLessThan(0);
    expect(edgeScroll(0, 800)).toBe(-22);
    expect(edgeScroll(-50, 800)).toBe(-22);
    expect(edgeScroll(740, 800)).toBeGreaterThan(0);
    expect(edgeScroll(800, 800)).toBe(22);
    expect(Math.abs(edgeScroll(10, 800))).toBeGreaterThan(Math.abs(edgeScroll(60, 800)));
  });

  it('starts below bars that stay at the top', () => {
    expect(edgeScroll(100, 800, 56)).toBeLessThan(0);
    expect(edgeScroll(130, 800, 56)).toBe(0);
  });

  it('does nothing on a screen too short to have a middle', () => {
    expect(edgeScroll(50, 100)).toBe(0);
    expect(edgeScroll(50, 0)).toBe(0);
    expect(edgeScroll(50, Number.NaN)).toBe(0);
  });
});

describe('headsForEdge', () => {
  it('does not scroll for a page lifted near an edge until the pointer moves towards it', () => {
    expect(headsForEdge(12, 780, 780)).toBe(false);
    expect(headsForEdge(12, 785, 780)).toBe(false);
    expect(headsForEdge(12, 790, 780)).toBe(true);
    expect(headsForEdge(-12, 60, 60)).toBe(false);
    expect(headsForEdge(-12, 40, 60)).toBe(true);
  });

  it('does not scroll for a pointer that is moving away from the edge', () => {
    expect(headsForEdge(12, 760, 780)).toBe(false);
    expect(headsForEdge(-12, 80, 60)).toBe(false);
    expect(headsForEdge(0, 400, 100)).toBe(false);
  });
});

describe('edgeStep', () => {
  it('moves as far per second at any refresh rate', () => {
    expect(edgeStep(12, 1000 / 60)).toBe(12);
    expect(edgeStep(12, 1000 / 120)).toBe(6);
    expect(edgeStep(-12, 1000 / 30)).toBe(-24);
  });

  it('catches up after a slow frame, but not after a pause', () => {
    expect(edgeStep(10, 50)).toBe(30);
    expect(edgeStep(10, 5000)).toBe(edgeStep(10, 200));
  });

  it('always moves at least a pixel towards the pull, even with no time between frames', () => {
    expect(edgeStep(12, 0)).toBe(1);
    expect(edgeStep(-12, 0)).toBe(-1);
    expect(edgeStep(1, 1)).toBe(1);
    expect(edgeStep(-1, 1)).toBe(-1);
    expect(edgeStep(12, -5)).toBe(1);
  });

  it('does nothing without a pull', () => {
    expect(edgeStep(0, 16)).toBe(0);
  });
});
