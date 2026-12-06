import { describe, expect, it } from 'vitest';
import { applyMatrix, planRender } from '@/engines/image-canvas';
import { describeSource, rotatedName, rotationGeometry } from './logic';

const photo = { width: 4000, height: 3000 };

/** Where the source's top-left pixel centre ends up, rounded. */
function topLeftLandsAt(geometry: ReturnType<typeof rotationGeometry>, size = photo) {
  const plan = planRender(size, geometry);
  const [x, y] = applyMatrix(plan.matrix, 0.5, 0.5);
  return { width: plan.width, height: plan.height, x: Math.floor(x), y: Math.floor(y) };
}

describe('rotationGeometry', () => {
  it('turns 90° right by default: landscape becomes portrait, top-left goes top-right', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '90', flipH: false, flipV: false }))).toEqual({
      width: 3000,
      height: 4000,
      x: 2999,
      y: 0,
    });
  });

  it('turns 90° left: top-left goes bottom-left', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '270', flipH: false, flipV: false }))).toEqual({
      width: 3000,
      height: 4000,
      x: 0,
      y: 3999,
    });
  });

  it('turns 180°: same size, top-left goes bottom-right', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '180', flipH: false, flipV: false }))).toEqual({
      width: 4000,
      height: 3000,
      x: 3999,
      y: 2999,
    });
  });

  it('mirrors without turning', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '0', flipH: true, flipV: false }))).toEqual({
      width: 4000,
      height: 3000,
      x: 3999,
      y: 0,
    });
    expect(topLeftLandsAt(rotationGeometry({ turn: '0', flipH: false, flipV: true }))).toEqual({
      width: 4000,
      height: 3000,
      x: 0,
      y: 2999,
    });
  });

  it('mirrors before turning: left-right mirror then 90° right sends top-left to bottom-right', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '90', flipH: true, flipV: false }))).toEqual({
      width: 3000,
      height: 4000,
      x: 2999,
      y: 3999,
    });
  });

  it('handles a one-pixel-wide image and a very large one', () => {
    const geometry = rotationGeometry({ turn: '90', flipH: false, flipV: false });
    expect(planRender({ width: 1, height: 9000 }, geometry)).toMatchObject({
      width: 9000,
      height: 1,
    });
    expect(planRender({ width: 16_384, height: 2 }, geometry)).toMatchObject({
      width: 2,
      height: 16_384,
    });
  });

  it('refuses a run that would change nothing', () => {
    expect(() => rotationGeometry({ turn: '0', flipH: false, flipV: false })).toThrow(
      'Choose a turn or a mirror: with neither, the images would come out unchanged.',
    );
  });
});

describe('rotatedName', () => {
  it('adds -rotated and the output extension', () => {
    expect(rotatedName('IMG_0042.HEIC', 'image/png')).toBe('IMG_0042-rotated.png');
    expect(rotatedName('scan.jpeg', 'image/jpeg')).toBe('scan-rotated.jpg');
    expect(rotatedName('été 🌞.webp', 'image/webp')).toBe('été 🌞-rotated.webp');
    expect(rotatedName('', 'image/png')).toBe('image-rotated.png');
  });
});

describe('describeSource', () => {
  it('names the size and flags animation', () => {
    expect(describeSource({ width: 640, height: 480 }, false)).toBe('640 × 480 px');
    expect(describeSource({ width: 640, height: 480 }, true)).toContain('only the first frame');
  });
});

describe('rotationGeometry, combined', () => {
  it('both mirrors plus a half turn put every pixel back where it started', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '180', flipH: true, flipV: true }))).toEqual({
      width: 4000,
      height: 3000,
      x: 0,
      y: 0,
    });
  });

  it('a left-right mirror then 90° left is a transpose: top-left stays top-left', () => {
    expect(topLeftLandsAt(rotationGeometry({ turn: '270', flipH: true, flipV: false }))).toEqual({
      width: 3000,
      height: 4000,
      x: 0,
      y: 0,
    });
  });
});
