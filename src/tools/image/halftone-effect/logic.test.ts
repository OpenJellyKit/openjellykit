import { describe, expect, it } from 'vitest';
import {
  effectOutputName,
  halftone,
  halftoneSvg,
  MAX_SVG_DOTS,
  type Pixels,
} from '@/engines/pixel-effects';
import { halftoneOptionsOf, SUFFIX } from './logic';
import type { Options } from './options';

const base: Options = {
  cell: 10,
  angle: 45,
  ink: '#000000',
  transparent: false,
  paper: '#ffffff',
  format: 'png',
};

function fill(width: number, height: number, rgba: number[]): Pixels {
  return {
    width,
    height,
    data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => rgba[i % 4] ?? 0),
  };
}

describe('halftoneOptionsOf', () => {
  it('maps every option and drops the paper when transparent', () => {
    expect(halftoneOptionsOf(base)).toEqual({
      cell: 10,
      angle: 45,
      ink: '#000000',
      paper: '#ffffff',
      format: 'png',
    });
    expect(
      halftoneOptionsOf({ ...base, transparent: true, ink: '#ff0066', format: 'svg' }),
    ).toEqual({ cell: 10, angle: 45, ink: '#ff0066', paper: null, format: 'svg' });
  });
});

describe('the dot screen', () => {
  it('draws nothing on white and dots of the full size on black', () => {
    expect(halftone(fill(50, 50, [255, 255, 255, 255]), { cell: 10, angle: 45 }).count).toBe(0);
    const black = halftone(fill(50, 50, [0, 0, 0, 255]), { cell: 10, angle: 0 });
    // A dot of area 10² has radius 10 / √π ≈ 5.64; the one at the centre is fully inside.
    const centre = Array.from({ length: black.count }, (_, k) => k).find(
      (k) => black.dots[k * 3] === 25 && black.dots[k * 3 + 1] === 25,
    );
    expect(black.dots[(centre ?? -1) * 3 + 2]).toBeCloseTo(10 * Math.SQRT1_2, 4);
  });
  it('makes darker areas into bigger dots', () => {
    const light = halftone(fill(20, 20, [200, 200, 200, 255]), { cell: 20, angle: 0 });
    const dark = halftone(fill(20, 20, [60, 60, 60, 255]), { cell: 20, angle: 0 });
    expect(dark.dots[2]).toBeGreaterThan(light.dots[2] ?? Infinity);
    // Area matches darkness: gray 200 is 55/255 dark.
    expect((Math.PI * (light.dots[2] ?? 0) ** 2) / 400).toBeCloseTo(55 / 255, 3);
  });
  it('handles an empty picture', () => {
    expect(halftone({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, base).count).toBe(0);
  });
});

describe('SVG output', () => {
  it('writes the chosen colours and a transparent background when asked', () => {
    const screen = halftone(fill(10, 10, [0, 0, 0, 255]), { cell: 10, angle: 0 });
    const options = halftoneOptionsOf({ ...base, ink: '#ff0066', paper: '#fdf6e3' });
    const svg = halftoneSvg(screen, options);
    expect(svg).toContain('<rect width="10" height="10" fill="#fdf6e3"/>');
    expect(svg).toContain('<g fill="#ff0066"><circle cx="5" cy="5" r="7.07"/></g>');
    expect(halftoneSvg(screen, halftoneOptionsOf({ ...base, transparent: true }))).not.toContain(
      '<rect',
    );
  });
  it('refuses a screen too fine for SVG', () => {
    const many = {
      width: 1,
      height: 1,
      cell: 3,
      count: MAX_SVG_DOTS + 1,
      dots: new Float32Array(0),
    };
    expect(() => halftoneSvg(many, { ink: '#000000', paper: null })).toThrow(
      /too many for an SVG that still opens smoothly/,
    );
  });
});

describe('output name', () => {
  it('adds the suffix and keeps Unicode names', () => {
    expect(effectOutputName('Портрет 😀.jpg', SUFFIX, 'svg')).toBe('Портрет 😀-halftone.svg');
  });
});
