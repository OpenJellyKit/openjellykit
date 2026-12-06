import { describe, expect, it } from 'vitest';
import {
  MAX_THUMBNAIL_PIXELS,
  canvasBytes,
  createLedger,
  memoryCeiling,
  thumbnailSize,
} from './thumbnail-budget';

const A4 = { width: 595, height: 842 };

describe('thumbnailSize', () => {
  it('fits the page into the box at the pixel ratio of the screen', () => {
    // A4 in a 150 by 250 box is held by its width: 150 CSS pixels wide.
    const once = thumbnailSize(A4, { width: 150, height: 250 }, 1);
    expect(once.width).toBe(150);
    expect(once.height).toBe(Math.floor(842 * (150 / 595)));
    const twice = thumbnailSize(A4, { width: 150, height: 250 }, 2);
    expect(twice.width).toBe(300);
    expect(twice.scale).toBeCloseTo(once.scale * 2);
  });

  it('holds a landscape page by its width and a tall one by its height', () => {
    const landscape = thumbnailSize({ width: 842, height: 595 }, { width: 160, height: 200 }, 1);
    expect(landscape.width).toBe(160);
    const tall = thumbnailSize({ width: 100, height: 1000 }, { width: 160, height: 200 }, 1);
    expect(tall.height).toBe(200);
    expect(tall.width).toBe(20);
  });

  it('never draws sharper than three times, nor below once', () => {
    const box = { width: 100, height: 142 };
    expect(thumbnailSize(A4, box, 8).width).toBe(thumbnailSize(A4, box, 3).width);
    expect(thumbnailSize(A4, box, 0.5).width).toBe(thumbnailSize(A4, box, 1).width);
    expect(thumbnailSize(A4, box, Number.NaN).width).toBe(thumbnailSize(A4, box, 1).width);
  });

  it('stays under the pixel limit, keeping the shape of the page', () => {
    const size = thumbnailSize(A4, { width: 600, height: 850 }, 3);
    expect(size.width * size.height).toBeLessThanOrEqual(MAX_THUMBNAIL_PIXELS);
    expect(size.width / size.height).toBeCloseTo(595 / 842, 2);
    const tiny = thumbnailSize(A4, { width: 600, height: 850 }, 3, 10_000);
    expect(tiny.width * tiny.height).toBeLessThanOrEqual(10_000);
  });

  it('gives a one-pixel canvas for sizes that make no sense', () => {
    const one = { width: 1, height: 1, scale: 1 };
    expect(thumbnailSize({ width: 0, height: 842 }, { width: 100, height: 100 }, 2)).toEqual(one);
    expect(thumbnailSize(A4, { width: -5, height: 100 }, 2)).toEqual(one);
    expect(thumbnailSize({ width: Number.NaN, height: 1 }, { width: 9, height: 9 }, 2)).toEqual(
      one,
    );
    expect(
      thumbnailSize({ width: Number.POSITIVE_INFINITY, height: 1 }, { width: 9, height: 9 }, 2),
    ).toEqual(one);
  });

  it('never gives a canvas with no pixels', () => {
    const sliver = thumbnailSize({ width: 14_400, height: 3 }, { width: 100, height: 100 }, 1);
    expect(sliver.width).toBe(100);
    expect(sliver.height).toBe(1);
  });
});

describe('memory', () => {
  it('counts four bytes a pixel', () => {
    expect(canvasBytes(300, 400)).toBe(480_000);
    expect(canvasBytes(-1, 10)).toBe(0);
  });

  it('allows a phone less than a desktop', () => {
    expect(memoryCeiling(true)).toBeLessThan(memoryCeiling(false));
  });

  it('lets go of the least recently used first, once over the ceiling', () => {
    const ledger = createLedger<string>(250);
    ledger.hold('a', 100);
    ledger.hold('b', 100);
    expect(ledger.overflow(() => false)).toEqual([]);
    ledger.hold('c', 100);
    expect(ledger.bytes).toBe(300);
    expect(ledger.overflow(() => false)).toEqual(['a']);
    ledger.touch('a');
    expect(ledger.overflow(() => false)).toEqual(['b']);
  });

  it('never lets go of what is on screen', () => {
    const ledger = createLedger<string>(100);
    ledger.hold('a', 100);
    ledger.hold('b', 100);
    ledger.hold('c', 100);
    expect(ledger.overflow((key) => key === 'a')).toEqual(['b', 'c']);
    expect(ledger.overflow(() => true)).toEqual([]);
  });

  it('keeps its sums straight through holding again and releasing', () => {
    const ledger = createLedger<string>(1000);
    ledger.hold('a', 100);
    ledger.hold('a', 300);
    expect(ledger.bytes).toBe(300);
    expect(ledger.count).toBe(1);
    ledger.release('a');
    ledger.release('a');
    ledger.touch('gone');
    expect(ledger.bytes).toBe(0);
    ledger.hold('b', Number.NaN);
    ledger.hold('c', -50);
    expect(ledger.bytes).toBe(0);
    expect(ledger.count).toBe(2);
  });
});
