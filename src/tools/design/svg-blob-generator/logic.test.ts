import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { blobPath, blobPoints, blobSvg, settingsOf } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

function numbersOf(text: string): number[] {
  return (text.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

describe('blobPoints', () => {
  it('with no randomness is a regular polygon starting at the top', () => {
    const points = blobPoints({ ...base, randomness: 0, points: 4, size: 224, style: 'fill' });
    const radius = 224 / 2 / 1.12; // 100
    expect(points[0]?.x).toBeCloseTo(112);
    expect(points[0]?.y).toBeCloseTo(112 - radius);
    expect(points[1]?.x).toBeCloseTo(112 + radius);
    expect(points[1]?.y).toBeCloseTo(112);
    for (const point of points) expect(Math.hypot(point.x - 112, point.y - 112)).toBeCloseTo(100);
  });

  it('pulls points inwards by at most 55% at full randomness', () => {
    const points = blobPoints({ ...base, randomness: 100, points: 16, size: 224, style: 'fill' });
    for (const point of points) {
      const distance = Math.hypot(point.x - 112, point.y - 112);
      expect(distance).toBeLessThanOrEqual(100 + 1e-9);
      expect(distance).toBeGreaterThanOrEqual(45 - 1e-9);
    }
  });

  it('gives the same blob for a seed and another for the next seed', () => {
    expect(blobPoints({ ...base, seed: 3 })).toEqual(blobPoints({ ...base, seed: 3 }));
    expect(blobPoints({ ...base, seed: 3 })).not.toEqual(blobPoints({ ...base, seed: 4 }));
  });
});

describe('blobPath', () => {
  it('is a closed curve with one segment per point', () => {
    const d = blobPath({ ...base, points: 7 });
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(7);
  });

  it('keeps the curve and its control points inside the drawing, for many seeds', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      for (const points of [3, 5, 16]) {
        const options = { ...base, seed, points, randomness: 100, size: 300 };
        for (const value of numbersOf(blobPath(options))) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(300);
        }
      }
    }
  });

  it('with no smoothness joins the points with straight segments', () => {
    const d = blobPath({ ...base, smoothness: 0, randomness: 0, points: 4, size: 224 });
    const numbers = numbersOf(d);
    // Each segment's control points coincide with its ends.
    expect(numbers.slice(2, 4)).toEqual(numbers.slice(0, 2));
    expect(numbers.slice(4, 6)).toEqual(numbers.slice(6, 8));
  });

  it('forces impossible values into range', () => {
    const d = blobPath({ ...base, points: 500, size: Number.NaN, seed: -4, randomness: 1e9 });
    expect(d.match(/C/g)).toHaveLength(16);
    expect(d).not.toMatch(/NaN|Infinity/);
    expect(settingsOf({ ...base, size: Number.NaN }).size).toBe(480);
  });
});

describe('blobSvg', () => {
  it('draws a gradient fill with its own definition', () => {
    const svg = blobSvg({ ...base, style: 'gradient', color: '#ff0000', color2: '#0000ff' });
    expect(svg).toContain('viewBox="0 0 480 480"');
    expect(svg).toContain('<stop offset="0" stop-color="#ff0000"/>');
    expect(svg).toContain('<stop offset="1" stop-color="#0000ff"/>');
    expect(svg).toContain('fill="url(#blob-gradient)"');
  });

  it('runs the gradient corner to corner of the drawing, as the preview and PNG do', () => {
    // The canvas gradient spans the whole square; a bounding-box gradient in the file did not.
    const svg = blobSvg({ ...base, style: 'gradient', size: 300 });
    expect(svg).toContain(
      '<linearGradient id="blob-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="300" y2="300">',
    );
  });

  it('draws a plain fill', () => {
    const svg = blobSvg({ ...base, style: 'fill', color: '#123456' });
    expect(svg).toContain('<path fill="#123456" d="M');
    expect(svg).not.toContain('<defs>');
  });

  it('draws an outline and leaves room for the line', () => {
    const svg = blobSvg({ ...base, style: 'outline', strokeWidth: 40, randomness: 0, size: 200 });
    expect(svg).toContain('fill="none" stroke="#7c3aed" stroke-width="40"');
    const top = blobPoints({
      ...base,
      style: 'outline',
      strokeWidth: 40,
      randomness: 0,
      size: 200,
    });
    // The top point sits a half line width plus the bulge margin below the edge.
    expect(top[0]?.y).toBeCloseTo(100 - 80 / 1.12);
  });
});
