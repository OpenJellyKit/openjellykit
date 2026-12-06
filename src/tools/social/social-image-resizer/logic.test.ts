import { describe, expect, it } from 'vitest';
import { leavesGaps, placeImage, presetFileName, PRESETS, type Placement } from './logic';

const centred: Placement = { fit: 'cover', zoom: 100, focusX: 50, focusY: 50 };
const square = { width: 1000, height: 1000 };
const wide = { width: 2000, height: 1000 };
const tall = { width: 1000, height: 2000 };

describe('placeImage: cover', () => {
  it('fills the frame and centres the overflow', () => {
    expect(placeImage(wide, square, centred)).toEqual({ x: -500, y: 0, width: 2000, height: 1000 });
    expect(placeImage(tall, square, centred)).toEqual({ x: 0, y: -500, width: 1000, height: 2000 });
  });

  it('never leaves gaps at 100% zoom, whatever the focus', () => {
    for (const source of [wide, tall, square, { width: 333, height: 777 }]) {
      for (const target of [
        PRESETS['instagram-story'],
        PRESETS['x-header'],
        PRESETS['instagram-square'],
      ]) {
        for (const focus of [0, 37, 50, 100]) {
          const rect = placeImage(source, target, {
            ...centred,
            focusX: focus,
            focusY: 100 - focus,
          });
          expect(leavesGaps(rect, target)).toBe(false);
        }
      }
    }
  });

  it('moves the visible part with the focus', () => {
    expect(placeImage(wide, square, { ...centred, focusX: 0 }).x).toBe(0);
    expect(placeImage(wide, square, { ...centred, focusX: 100 }).x).toBe(-1000);
    expect(placeImage(tall, square, { ...centred, focusY: 100 }).y).toBe(-1000);
  });

  it('enlarges small images to cover', () => {
    const rect = placeImage({ width: 100, height: 50 }, square, centred);
    expect(rect).toEqual({ x: -500, y: 0, width: 2000, height: 1000 });
  });
});

describe('placeImage: contain', () => {
  const fit: Placement = { ...centred, fit: 'contain' };

  it('shows the whole image, centred, with bars', () => {
    const rect = placeImage(wide, square, fit);
    expect(rect).toEqual({ x: 0, y: 250, width: 1000, height: 500 });
    expect(leavesGaps(rect, square)).toBe(true);
  });

  it('leaves no gaps when the shapes match', () => {
    expect(leavesGaps(placeImage({ width: 500, height: 500 }, square, fit), square)).toBe(false);
  });

  it('positions the image inside the frame with the focus', () => {
    expect(placeImage(wide, square, { ...fit, focusY: 0 }).y).toBe(0);
    expect(placeImage(wide, square, { ...fit, focusY: 100 }).y).toBe(500);
  });
});

describe('zoom', () => {
  it('scales around the focus point', () => {
    const rect = placeImage(square, square, { ...centred, zoom: 200 });
    expect(rect).toEqual({ x: -500, y: -500, width: 2000, height: 2000 });
  });

  it('can shrink below the frame, which leaves gaps', () => {
    const rect = placeImage(square, square, { ...centred, zoom: 50 });
    expect(rect).toEqual({ x: 250, y: 250, width: 500, height: 500 });
    expect(leavesGaps(rect, square)).toBe(true);
  });

  it('clamps extreme values', () => {
    expect(placeImage(square, square, { ...centred, zoom: 0 }).width).toBe(100);
    expect(placeImage(square, square, { ...centred, zoom: 99_999 }).width).toBe(10_000);
    expect(placeImage(wide, square, { ...centred, focusX: 250 }).x).toBe(-1000);
  });
});

describe('presets', () => {
  it('have sensible, unique names and positive integer sizes', () => {
    const labels = new Set<string>();
    for (const preset of Object.values(PRESETS)) {
      expect(Number.isInteger(preset.width) && preset.width > 0).toBe(true);
      expect(Number.isInteger(preset.height) && preset.height > 0).toBe(true);
      labels.add(preset.label);
    }
    expect(labels.size).toBe(Object.keys(PRESETS).length);
  });

  it('builds download names from the preset', () => {
    expect(presetFileName('youtube-thumbnail')).toBe('youtube-thumbnail-1280x720');
  });
});
