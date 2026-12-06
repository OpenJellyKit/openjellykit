import { describe, expect, it } from 'vitest';
import {
  effectiveScale,
  fitScale,
  keyAction,
  MAX_ZOOM,
  MIN_ZOOM,
  naturalOrder,
  rotate,
  stepZoom,
  turnedSize,
  wrapIndex,
  zoomPercent,
} from './logic';

const plain = { shift: false, ctrlOrMeta: false };
const shift = { shift: true, ctrlOrMeta: false };

describe('wrapIndex', () => {
  it('moves and wraps at both ends', () => {
    expect(wrapIndex(0, 1, 3)).toBe(1);
    expect(wrapIndex(2, 1, 3)).toBe(0);
    expect(wrapIndex(0, -1, 3)).toBe(2);
    expect(wrapIndex(0, -7, 3)).toBe(2);
  });
  it('stays at 0 for one or no items', () => {
    expect(wrapIndex(0, 1, 1)).toBe(0);
    expect(wrapIndex(0, 1, 0)).toBe(0);
  });
});

describe('rotation', () => {
  it('turns by quarter turns and wraps', () => {
    expect(rotate(0, 90)).toBe(90);
    expect(rotate(270, 90)).toBe(0);
    expect(rotate(0, -90)).toBe(270);
  });
  it('swaps width and height for quarter turns only', () => {
    const size = { width: 400, height: 300 };
    expect(turnedSize(size, 0)).toEqual(size);
    expect(turnedSize(size, 90)).toEqual({ width: 300, height: 400 });
    expect(turnedSize(size, 180)).toEqual(size);
    expect(turnedSize(size, 270)).toEqual({ width: 300, height: 400 });
  });
});

describe('zoom', () => {
  it('fits a large picture by its tighter side, never enlarging a small one', () => {
    expect(fitScale({ width: 4000, height: 1000 }, { width: 800, height: 600 })).toBe(0.2);
    expect(fitScale({ width: 1000, height: 3000 }, { width: 800, height: 600 })).toBe(0.2);
    expect(fitScale({ width: 16, height: 16 }, { width: 800, height: 600 })).toBe(1);
  });
  it('falls back to 1 when there is nothing to measure', () => {
    expect(fitScale({ width: 0, height: 10 }, { width: 800, height: 600 })).toBe(1);
    expect(fitScale({ width: 10, height: 10 }, { width: 0, height: 0 })).toBe(1);
  });
  it('uses the fit or the set scale', () => {
    const size = { width: 2000, height: 1000 };
    const box = { width: 1000, height: 1000 };
    expect(effectiveScale('fit', size, box)).toBe(0.5);
    expect(effectiveScale(3, size, box)).toBe(3);
  });
  it('steps to the next zoom level from any scale', () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.2, 1)).toBe(0.25);
    expect(stepZoom(0.2, -1)).toBe(0.167);
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
    expect(stepZoom(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
    expect(stepZoom(0.001, -1)).toBe(MIN_ZOOM);
  });
  it('shows a whole percentage, at least 1', () => {
    expect(zoomPercent(0.1666)).toBe(17);
    expect(zoomPercent(0.001)).toBe(1);
    expect(zoomPercent(32)).toBe(3200);
  });
});

describe('naturalOrder', () => {
  it('sorts names with numbers the way people count', () => {
    const names = ['img10.png', 'img2.png', 'Img1.png', 'été.jpg', 'apple.jpg'];
    expect(naturalOrder(names.map((name) => ({ name }))).map((file) => file.name)).toEqual([
      'apple.jpg',
      'été.jpg',
      'Img1.png',
      'img2.png',
      'img10.png',
    ]);
  });
  it('leaves the input alone', () => {
    const files = [{ name: 'b' }, { name: 'a' }];
    naturalOrder(files);
    expect(files[0]?.name).toBe('b');
  });
});

describe('keyAction', () => {
  it('moves between images', () => {
    expect(keyAction('ArrowLeft', plain)).toEqual({ type: 'previous' });
    expect(keyAction('PageUp', plain)).toEqual({ type: 'previous' });
    expect(keyAction('ArrowRight', plain)).toEqual({ type: 'next' });
    expect(keyAction(' ', plain)).toEqual({ type: 'next' });
    expect(keyAction('Home', plain)).toEqual({ type: 'first' });
    expect(keyAction('End', plain)).toEqual({ type: 'last' });
  });
  it('zooms, rotates and flips', () => {
    expect(keyAction('+', plain)).toEqual({ type: 'zoom-in' });
    expect(keyAction('=', plain)).toEqual({ type: 'zoom-in' });
    expect(keyAction('-', plain)).toEqual({ type: 'zoom-out' });
    expect(keyAction('0', plain)).toEqual({ type: 'fit' });
    expect(keyAction('1', plain)).toEqual({ type: 'actual' });
    expect(keyAction('r', plain)).toEqual({ type: 'rotate', by: 90 });
    expect(keyAction('R', shift)).toEqual({ type: 'rotate', by: -90 });
    expect(keyAction('h', plain)).toEqual({ type: 'flip', axis: 'h' });
    expect(keyAction('V', shift)).toEqual({ type: 'flip', axis: 'v' });
  });
  it('pans with Shift and the arrows', () => {
    expect(keyAction('ArrowLeft', shift)).toEqual({ type: 'pan', dx: -1, dy: 0 });
    expect(keyAction('ArrowDown', shift)).toEqual({ type: 'pan', dx: 0, dy: 1 });
  });
  it('leaves other keys and browser shortcuts alone', () => {
    expect(keyAction('Tab', plain)).toBeNull();
    expect(keyAction('ArrowUp', plain)).toBeNull();
    expect(keyAction('x', plain)).toBeNull();
    expect(keyAction(' ', shift)).toBeNull();
    expect(keyAction('+', { shift: false, ctrlOrMeta: true })).toBeNull();
    expect(keyAction('r', { shift: false, ctrlOrMeta: true })).toBeNull();
  });
});
