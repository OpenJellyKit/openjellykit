import { describe, expect, it } from 'vitest';
import { outputName, outputType, radiusFor, roundedRectPath, type PathSink } from './logic';

const message = 'The radius must be a number within the range of the control.';
const pct = (percent: number) => ({ unit: 'percent' as const, percent, pixels: 0 });
const px = (pixels: number) => ({ unit: 'pixels' as const, percent: 0, pixels });

function record(width: number, height: number, radius: number): string[] {
  const calls: string[] = [];
  const sink: PathSink = {
    moveTo: (x, y) => calls.push(`M ${x} ${y}`),
    lineTo: (x, y) => calls.push(`L ${x} ${y}`),
    arcTo: (x1, y1, x2, y2, r) => calls.push(`A ${x1} ${y1} ${x2} ${y2} ${r}`),
    closePath: () => calls.push('Z'),
  };
  roundedRectPath(sink, width, height, radius);
  return calls;
}

describe('radiusFor', () => {
  it('takes a percentage of the shorter side', () => {
    expect(radiusFor({ width: 400, height: 300 }, pct(10))).toBe(30);
    expect(radiusFor({ width: 300, height: 400 }, pct(50))).toBe(150);
    expect(radiusFor({ width: 400, height: 300 }, pct(0))).toBe(0);
  });

  it('uses pixels as given, capped at half the shorter side', () => {
    expect(radiusFor({ width: 400, height: 300 }, px(40))).toBe(40);
    expect(radiusFor({ width: 400, height: 300 }, px(8192))).toBe(150);
    expect(radiusFor({ width: 1, height: 1 }, px(10))).toBe(0.5);
  });

  it('refuses values outside the control’s range', () => {
    for (const options of [pct(-1), pct(51), px(-1), px(8193), pct(Number.NaN)]) {
      expect(() => radiusFor({ width: 10, height: 10 }, options)).toThrow(message);
    }
  });
});

describe('roundedRectPath', () => {
  it('traces four quarter arcs inside the rectangle', () => {
    expect(record(100, 60, 10)).toEqual([
      'M 10 0',
      'L 90 0',
      'A 100 0 100 10 10',
      'L 100 50',
      'A 100 60 90 60 10',
      'L 10 60',
      'A 0 60 0 50 10',
      'L 0 10',
      'A 0 0 10 0 10',
      'Z',
    ]);
  });

  it('is a plain rectangle at radius 0 and a pill at half the height', () => {
    expect(record(100, 60, 0).filter((c) => c.startsWith('A'))).toEqual([
      'A 100 0 100 0 0',
      'A 100 60 100 60 0',
      'A 0 60 0 60 0',
      'A 0 0 0 0 0',
    ]);
    const pill = record(100, 60, 1000);
    expect(pill[0]).toBe('M 30 0');
    expect(pill[3]).toBe('L 100 30');
  });

  it('never uses a negative radius', () => {
    expect(record(10, 10, -5)[0]).toBe('M 0 0');
  });
});

describe('outputType and outputName', () => {
  it('saves PNG or WebP, never a format without transparency', () => {
    expect(outputType({ format: 'png' })).toBe('image/png');
    expect(outputType({ format: 'webp' })).toBe('image/webp');
  });

  it('names the file after the input with the new extension', () => {
    expect(outputName('Team photo.jpg', 'image/png')).toBe('Team photo-rounded.png');
    expect(outputName('日本.jpeg', 'image/webp')).toBe('日本-rounded.webp');
    expect(outputName('  ', 'image/png')).toBe('image-rounded.png');
  });
});
