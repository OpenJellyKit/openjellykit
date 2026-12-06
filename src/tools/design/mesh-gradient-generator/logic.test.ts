import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildCss,
  channels,
  describeMesh,
  gradientValue,
  points,
  rgba,
  sizeOf,
  STOPS,
} from './logic';
import { fields, type Options } from './options';

const base = defaultValues(fields) as Options;

describe('points', () => {
  it('uses as many points as the count, bottom layer first', () => {
    expect(points(base).map((point) => point.color)).toEqual([
      '#ff8a7a',
      '#7f5af0',
      '#2cb1bc',
      '#ffd166',
    ]);
    expect(points({ ...base, count: '2' })).toHaveLength(2);
    expect(points({ ...base, count: '5' })[4]).toEqual({ color: '#ef476f', x: 50, y: 50 });
  });

  it('clamps positions from an edited link into the canvas', () => {
    const [first] = points({ ...base, x1: -20, y1: Number.NaN });
    expect(first).toMatchObject({ x: 0, y: 0 });
    expect(points({ ...base, x2: 500 })[1]!.x).toBe(100);
  });
});

describe('STOPS', () => {
  it('falls from opaque to transparent along a smoothstep curve', () => {
    expect(STOPS).toEqual([
      { at: 0, alpha: 1 },
      { at: 0.25, alpha: 0.844 },
      { at: 0.5, alpha: 0.5 },
      { at: 0.75, alpha: 0.156 },
      { at: 1, alpha: 0 },
    ]);
  });
});

describe('colors', () => {
  it('reads channels and writes modern rgb()', () => {
    expect(channels('#7f5af0')).toEqual([127, 90, 240]);
    expect(rgba('#ffffff', 0.5)).toBe('rgb(255 255 255 / 0.5)');
    expect(rgba('#000', 0)).toBe('rgb(0 0 0 / 0)');
  });
});

describe('CSS', () => {
  it('lists the top layer first and keeps every stop', () => {
    const value = gradientValue({ ...base, count: '2', spread: 60 });
    const layers = value.split(',\n    ');
    expect(layers).toHaveLength(2);
    expect(layers[0]).toBe(
      'radial-gradient(ellipse 60% 60% at 88% 12%, rgb(127 90 240 / 1) 0%, rgb(127 90 240 / 0.844) 25%, rgb(127 90 240 / 0.5) 50%, rgb(127 90 240 / 0.156) 75%, rgb(127 90 240 / 0) 100%)',
    );
    expect(layers[1]).toContain('at 12% 18%');
  });

  it('writes a complete rule with the background color', () => {
    const css = buildCss(base);
    expect(css.startsWith('.mesh-gradient {\n  background-color: rgb(253 246 236);\n')).toBe(true);
    expect(css.match(/radial-gradient/g)).toHaveLength(4);
    expect(css.endsWith(';\n}\n')).toBe(true);
  });
});

describe('size and description', () => {
  it('maps every size choice, falling back to 1920 × 1080', () => {
    expect(sizeOf(base)).toEqual({ width: 1920, height: 1080 });
    expect(sizeOf({ ...base, size: 'portrait' })).toEqual({ width: 1080, height: 1920 });
    expect(
      sizeOf({ ...base, size: 'uhd' }).width * sizeOf({ ...base, size: 'uhd' }).height,
    ).toBeLessThan(16_777_216);
    expect(sizeOf({ ...base, size: 'bogus' as Options['size'] })).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  it('describes the artwork for screen readers', () => {
    expect(describeMesh({ ...base, count: '2' })).toBe(
      'Mesh gradient of 2 soft color points (#ff8a7a at 12% across, 18% down; #7f5af0 at 88% across, 12% down) over #fdf6ec.',
    );
  });
});
