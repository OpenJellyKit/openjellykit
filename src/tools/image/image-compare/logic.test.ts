import { describe, expect, it } from 'vitest';
import { diffPixels } from '@/engines/image-diff';
import {
  checkDiffSize,
  diffReadout,
  mapName,
  shareText,
  sizeNotes,
  sliderClips,
  toleranceLevels,
} from './logic';

describe('toleranceLevels', () => {
  it('turns a percentage into 0 to 255 levels', () => {
    expect(toleranceLevels(0)).toBe(0);
    expect(toleranceLevels(10)).toBe(26);
    expect(toleranceLevels(50)).toBe(128);
    expect(toleranceLevels(100)).toBe(255);
    expect(toleranceLevels(-5)).toBe(0);
    expect(toleranceLevels(400)).toBe(255);
  });
});

describe('shareText', () => {
  it('rounds to hundredths and names tiny shares', () => {
    expect(shareText(0, 100)).toBe('0%');
    expect(shareText(1, 8)).toBe('12.5%');
    expect(shareText(1, 3)).toBe('33.33%');
    expect(shareText(1, 12_000_000)).toBe('under 0.01%');
    expect(shareText(255, 255)).toBe('100%');
    expect(shareText(3, 0)).toBe('0%');
  });
});

describe('sizeNotes', () => {
  it('says nothing when sizes match', () => {
    expect(sizeNotes({ width: 10, height: 5 }, { width: 10, height: 5 })).toEqual([]);
  });

  it('explains stretching, and warns when the proportions differ', () => {
    expect(sizeNotes({ width: 1000, height: 500 }, { width: 2000, height: 1000 })).toEqual([
      'The second image is 2000 × 1000 px, so it was stretched to 1000 × 500 px, the size of the first, before comparing.',
    ]);
    expect(sizeNotes({ width: 1000, height: 500 }, { width: 500, height: 500 })).toHaveLength(2);
  });
});

describe('checkDiffSize', () => {
  it('allows up to 25 megapixels', () => {
    expect(() => checkDiffSize({ width: 5000, height: 5000 })).not.toThrow();
    expect(() => checkDiffSize({ width: 5001, height: 5000 })).toThrow(
      'The difference map works on images up to 25 megapixels.',
    );
  });
});

describe('diffReadout', () => {
  const grey = new Uint8ClampedArray([9, 9, 9, 255, 9, 9, 9, 255, 9, 9, 9, 255, 9, 9, 9, 255]);

  it('reports identical pictures', () => {
    const readout = diffReadout(diffPixels(grey, grey.slice(), 2, 2), 0, []);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'The images are identical, pixel for pixel.',
    });
    expect(diffReadout(diffPixels(grey, grey, 2, 2), 5, []).summary?.text).toBe(
      'No pixel differs by more than the tolerance.',
    );
  });

  it('counts, sizes and places the change', () => {
    const changed = grey.slice();
    changed.set([255, 9, 9, 255], 12);
    const readout = diffReadout(diffPixels(grey, changed, 2, 2), 0, ['note']);
    expect(readout.summary).toEqual({ tone: 'warn', text: '1 pixel of 4 differs (25%).' });
    expect(readout.sections[0]).toMatchObject({
      kind: 'stats',
      stats: [{ value: '1' }, { value: '25%' }, { value: '96.47%' }, { value: '24.12%' }],
    });
    expect(readout.sections[1]).toMatchObject({ rows: [{ value: '1 × 1 px at 1, 1' }] });
    expect(readout.sections[2]).toEqual({ kind: 'note', tone: 'info', text: 'note' });
  });
});

describe('mapName', () => {
  it('names both inputs', () => {
    expect(mapName('before.png', 'after.jpg')).toBe('before-vs-after-difference.png');
    expect(mapName('.png', 'v2')).toBe('image-vs-v2-difference.png');
    expect(mapName('写真.webp', '写真 2.webp')).toBe('写真-vs-写真 2-difference.png');
  });
});

describe('sliderClips', () => {
  it('shows each image only on its own side, so a transparent first image never reveals the second', () => {
    expect(sliderClips(30)).toEqual({ first: 'inset(0 70% 0 0)', second: 'inset(0 0 0 30%)' });
    expect(sliderClips(0)).toEqual({ first: 'inset(0 100% 0 0)', second: 'inset(0 0 0 0%)' });
    expect(sliderClips(100)).toEqual({ first: 'inset(0 0% 0 0)', second: 'inset(0 0 0 100%)' });
  });
});
