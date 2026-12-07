import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  applyEffect,
  bayerMatrix,
  blurPlane,
  boxWidths,
  checkColor,
  createColorIndexLookup,
  dotRadius,
  effectOutputName,
  effectOutputType,
  flatten,
  halftone,
  halftoneSvg,
  hueShift,
  invert,
  MAX_SVG_DOTS,
  medianCut,
  medianCutRgba,
  nearestColor,
  otsuThreshold,
  pixelate,
  posterize,
  rotateHue,
  sepia,
  sharpen,
  sketch,
  solarize,
  threshold,
  type Effect,
  type Pixels,
  type Rgb,
} from './index';

/** Pixels from a flat list of [r, g, b, a] per pixel. */
function px(width: number, height: number, colors: number[][]): Pixels {
  expect(colors).toHaveLength(width * height);
  return { width, height, data: Uint8ClampedArray.from(colors.flat()) };
}
const fill = (width: number, height: number, rgba: number[]) =>
  px(
    width,
    height,
    Array.from({ length: width * height }, () => rgba),
  );
const rgbaAt = (p: Pixels, x: number, y: number) => {
  const i = (y * p.width + x) * 4;
  return Array.from(p.data.slice(i, i + 4));
};
const empty: Pixels = { width: 0, height: 0, data: new Uint8ClampedArray(0) };

describe('invert', () => {
  it('flips colour and keeps alpha unless asked', () => {
    const p = px(2, 1, [
      [0, 128, 255, 200],
      [10, 20, 30, 0],
    ]);
    expect(Array.from(invert(p).data)).toEqual([255, 127, 0, 200, 245, 235, 225, 0]);
    expect(Array.from(invert(p, true).data)).toEqual([255, 127, 0, 55, 245, 235, 225, 255]);
  });
  it('is its own inverse and leaves the input alone', () => {
    const p = px(1, 1, [[1, 2, 3, 4]]);
    expect(Array.from(invert(invert(p, true), true).data)).toEqual([1, 2, 3, 4]);
    expect(Array.from(p.data)).toEqual([1, 2, 3, 4]);
  });
  it('handles an empty image', () => {
    expect(invert(empty).data).toHaveLength(0);
  });
});

describe('hue', () => {
  it('turns primaries round the wheel', () => {
    expect(rotateHue(255, 0, 0, 120).map(Math.round)).toEqual([0, 255, 0]);
    expect(rotateHue(255, 0, 0, 240).map(Math.round)).toEqual([0, 0, 255]);
    expect(rotateHue(255, 0, 0, -120).map(Math.round)).toEqual([0, 0, 255]);
    expect(rotateHue(255, 0, 0, 60).map(Math.round)).toEqual([255, 255, 0]);
    expect(rotateHue(255, 0, 0, 180).map(Math.round)).toEqual([0, 255, 255]);
  });
  it('keeps grays, and a full turn is no change', () => {
    expect(rotateHue(128, 128, 128, 90)).toEqual([128, 128, 128]);
    const p = px(1, 1, [[200, 100, 50, 77]]);
    expect(Array.from(hueShift(p, 360).data)).toEqual([200, 100, 50, 77]);
    expect(Array.from(hueShift(p, 0).data)).toEqual([200, 100, 50, 77]);
  });
  it('keeps HSL lightness and saturation (orange to a blue of the same tone)', () => {
    // #c86432 (hsl 20°, 60%, 49%) turned 180° is hsl 200°, 60%, 49% = #3296c8.
    expect(Array.from(hueShift(px(1, 1, [[200, 100, 50, 255]]), 180).data)).toEqual([
      50, 150, 200, 255,
    ]);
  });
  it('treats a nonsense angle as no turn', () => {
    expect(Array.from(hueShift(px(1, 1, [[255, 0, 0, 255]]), Number.NaN).data)).toEqual([
      255, 0, 0, 255,
    ]);
  });
});

describe('sepia', () => {
  it('matches the CSS sepia(1) matrix', () => {
    const out = sepia(
      px(2, 1, [
        [255, 255, 255, 255],
        [100, 50, 25, 128],
      ]),
      100,
    );
    // White: R and G clip, B = 0.937 × 255 = 238.9.
    expect(rgbaAt(out, 0, 0)).toEqual([255, 255, 239, 255]);
    // 0.393·100 + 0.769·50 + 0.189·25 = 82.5; 0.349·100 + 0.686·50 + 0.168·25 = 73.4; 0.272·100 + 0.534·50 + 0.131·25 = 57.2
    expect(rgbaAt(out, 1, 0)).toEqual([82, 73, 57, 128]);
  });
  it('mixes with the original by amount', () => {
    const p = px(1, 1, [[100, 50, 25, 255]]);
    expect(Array.from(sepia(p, 0).data)).toEqual([100, 50, 25, 255]);
    // Halfway: (100 + 82.475) / 2, (50 + 73.4) / 2, (25 + 57.175) / 2.
    expect(Array.from(sepia(p, 50).data)).toEqual([91, 62, 41, 255]);
  });
});

describe('posterize', () => {
  it('snaps each channel to evenly spaced levels', () => {
    const p = px(4, 1, [
      [127, 128, 0, 255],
      [42, 43, 200, 255],
      [213, 255, 1, 9],
      [85, 170, 86, 255],
    ]);
    expect(Array.from(posterize(p, 2).data.slice(0, 4))).toEqual([0, 255, 0, 255]);
    const four = posterize(p, 4);
    expect(rgbaAt(four, 1, 0)).toEqual([0, 85, 170, 255]);
    expect(rgbaAt(four, 2, 0)).toEqual([255, 255, 0, 9]);
    expect(rgbaAt(four, 3, 0)).toEqual([85, 170, 85, 255]);
  });
  it('clamps the number of levels', () => {
    const p = px(1, 1, [[100, 100, 100, 255]]);
    expect(Array.from(posterize(p, 1).data)).toEqual(Array.from(posterize(p, 2).data));
    expect(Array.from(posterize(p, 1000).data)).toEqual(Array.from(posterize(p, 64).data));
  });
});

describe('solarize', () => {
  it('inverts only values above the threshold', () => {
    const p = px(1, 1, [[200, 100, 128, 50]]);
    expect(Array.from(solarize(p, 128).data)).toEqual([55, 100, 128, 50]);
    expect(Array.from(solarize(p, 255).data)).toEqual([200, 100, 128, 50]);
    expect(Array.from(solarize(p, 0).data)).toEqual([55, 155, 127, 50]);
  });
});

describe('threshold', () => {
  const gradient = px(
    256,
    1,
    Array.from({ length: 256 }, (_, v) => [v, v, v, 255]),
  );
  it('splits at the cutoff: at or above is white', () => {
    const { pixels, level } = threshold(gradient, { cutoff: 100, auto: false, dither: 'none' });
    expect(level).toBe(100);
    expect(rgbaAt(pixels, 99, 0)).toEqual([0, 0, 0, 255]);
    expect(rgbaAt(pixels, 100, 0)).toEqual([255, 255, 255, 255]);
  });
  it('uses Rec. 601 brightness, so pure blue is dark and pure green light', () => {
    const p = px(2, 1, [
      [0, 0, 255, 255],
      [0, 255, 0, 255],
    ]);
    const out = threshold(p, { cutoff: 128, auto: false, dither: 'none' }).pixels;
    expect(rgbaAt(out, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(rgbaAt(out, 1, 0)).toEqual([255, 255, 255, 255]);
  });
  it('finds a separating cutoff with Otsu', () => {
    const histogram = new Array<number>(256).fill(0);
    histogram[50] = 100;
    histogram[200] = 300;
    const t = otsuThreshold(histogram);
    expect(t).toBeGreaterThan(50);
    expect(t).toBeLessThanOrEqual(200);
    // Two equal clusters at 20 and 220: the best split is anywhere between, the lowest is 21.
    const even = new Array<number>(256).fill(0);
    even[20] = 10;
    even[220] = 10;
    expect(otsuThreshold(even)).toBe(21);
    expect(otsuThreshold(new Array<number>(256).fill(0))).toBe(128);
  });
  it('ignores transparent pixels for Otsu', () => {
    const p = px(4, 1, [
      [40, 40, 40, 255],
      [60, 60, 60, 255],
      [255, 255, 255, 0],
      [255, 255, 255, 0],
    ]);
    const { level } = threshold(p, { cutoff: 0, auto: true, dither: 'none' });
    expect(level).toBeGreaterThan(40);
    expect(level).toBeLessThanOrEqual(60);
  });
  it('dithers mid-gray to about half white, both ways', () => {
    const gray = fill(64, 64, [128, 128, 128, 255]);
    for (const dither of ['diffusion', 'ordered'] as const) {
      const out = threshold(gray, { cutoff: 128, auto: false, dither }).pixels;
      let white = 0;
      for (let i = 0; i < out.data.length; i += 4) if (out.data[i] === 255) white++;
      expect(white / (64 * 64)).toBeGreaterThan(0.45);
      expect(white / (64 * 64)).toBeLessThan(0.55);
    }
    const ordered = threshold(fill(8, 8, [128, 128, 128, 255]), {
      cutoff: 128,
      auto: false,
      dither: 'ordered',
    }).pixels;
    let white = 0;
    for (let i = 0; i < ordered.data.length; i += 4) if (ordered.data[i] === 255) white++;
    expect(white).toBe(32);
  });
  it('builds the standard Bayer matrix', () => {
    expect(bayerMatrix(2)).toEqual([
      [0, 2],
      [3, 1],
    ]);
    const m = bayerMatrix(8);
    expect(m.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });
  it('reports progress', () => {
    const seen: number[] = [];
    threshold(fill(4, 300, [0, 0, 0, 255]), { cutoff: 1, auto: false, dither: 'diffusion' }, (f) =>
      seen.push(f),
    );
    expect(seen.length).toBeGreaterThan(50);
    expect(Math.max(...seen)).toBeLessThan(1);
  });
});

describe('blur', () => {
  it('chooses box widths for a Gaussian', () => {
    expect(boxWidths(0)).toEqual([1, 1, 1]);
    // σ = 2: ideal width √17 ≈ 4.1, so boxes of 3 and 5: [3, 3, 5] has variance 40 / 12.
    expect(boxWidths(2)).toEqual([3, 3, 5]);
    for (const sigma of [1, 2.5, 6, 20]) {
      const widths = boxWidths(sigma);
      expect(widths.every((w) => w % 2 === 1)).toBe(true);
      const variance = widths.reduce((sum, w) => sum + (w * w - 1) / 12, 0);
      expect(Math.abs(Math.sqrt(variance) - sigma) / sigma).toBeLessThan(0.2);
    }
  });
  it('keeps a flat plane flat and spreads a spike symmetrically', () => {
    expect(Array.from(blurPlane(new Uint8ClampedArray(25).fill(77), 5, 5, 3))).toEqual(
      new Array<number>(25).fill(77),
    );
    const spike = new Uint8ClampedArray(81);
    spike[40] = 255;
    const out = blurPlane(spike, 9, 9, 1.5);
    expect(out[40]).toBeLessThan(255);
    expect(out[40]).toBeGreaterThan(0);
    expect(out[39]).toBe(out[41]);
    expect(out[31]).toBe(out[49]);
  });
});

describe('sharpen', () => {
  const edge = px(
    10,
    1,
    Array.from({ length: 10 }, (_, x) => (x < 5 ? [100, 100, 100, 255] : [150, 150, 150, 200])),
  );
  it('overshoots both sides of an edge and leaves flat areas alone', () => {
    const out = sharpen(edge, { amount: 100, radius: 1, threshold: 0 });
    expect(out.data[4 * 4]).toBeLessThan(100);
    expect(out.data[5 * 4]).toBeGreaterThan(150);
    expect(out.data[0]).toBe(100);
    expect(out.data[9 * 4]).toBe(150);
    expect(out.data[5 * 4 + 3]).toBe(200);
  });
  it('does nothing at amount 0 or a threshold above every difference', () => {
    expect(Array.from(sharpen(edge, { amount: 0, radius: 2, threshold: 0 }).data)).toEqual(
      Array.from(edge.data),
    );
    expect(Array.from(sharpen(edge, { amount: 300, radius: 2, threshold: 60 }).data)).toEqual(
      Array.from(edge.data),
    );
  });
  it('handles a one-pixel image', () => {
    expect(
      Array.from(sharpen(px(1, 1, [[9, 8, 7, 6]]), { amount: 500, radius: 50, threshold: 0 }).data),
    ).toEqual([9, 8, 7, 6]);
  });
  it('produces zero halo along a sharp opaque-to-transparent edge', () => {
    const cutout = px(
      12,
      1,
      Array.from({ length: 12 }, (_, x) => (x < 6 ? [200, 100, 50, 255] : [0, 0, 0, 0])),
    );
    const out = sharpen(cutout, { amount: 200, radius: 2, threshold: 0 });
    for (let x = 0; x < 6; x++) {
      expect(rgbaAt(out, x, 0)).toEqual([200, 100, 50, 255]);
    }
    for (let x = 6; x < 12; x++) {
      expect(rgbaAt(out, x, 0)).toEqual([0, 0, 0, 0]);
    }
  });
});

describe('sketch', () => {
  it('turns flat areas white and draws a dark line at an edge', () => {
    expect(Array.from(sketch(fill(3, 3, [90, 40, 10, 255]), { radius: 2 }).data)).toEqual(
      Array.from(fill(3, 3, [255, 255, 255, 255]).data),
    );
    const edge = px(
      12,
      1,
      Array.from({ length: 12 }, (_, x) => (x < 6 ? [40, 40, 40, 255] : [220, 220, 220, 255])),
    );
    const out = sketch(edge, { radius: 2 });
    expect(out.data[5 * 4]).toBeLessThan(200);
    expect(out.data[0]).toBe(255);
    expect(out.data[11 * 4]).toBe(255);
    expect(out.data[1]).toBe(out.data[0]);
  });
});

describe('pixelate', () => {
  const quads = px(4, 4, [
    ...[0, 1, 2, 3].flatMap((y) =>
      [0, 1, 2, 3].map((x) =>
        y < 2
          ? x < 2
            ? [255, 0, 0, 255]
            : [0, 255, 0, 255]
          : x < 2
            ? [0, 0, 255, 255]
            : [0, 0, 0, 255],
      ),
    ),
  ]);
  it('keeps aligned blocks and averages a bigger one', () => {
    expect(Array.from(pixelate(quads, { block: 2, colors: 0 }).data)).toEqual(
      Array.from(quads.data),
    );
    const one = pixelate(quads, { block: 4, colors: 0 });
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) expect(rgbaAt(one, x, y)).toEqual([64, 64, 64, 255]);
  });
  it('averages a partial block at the edge on its own', () => {
    const row = px(3, 1, [
      [10, 10, 10, 255],
      [30, 30, 30, 255],
      [200, 0, 0, 255],
    ]);
    expect(Array.from(pixelate(row, { block: 2, colors: 0 }).data)).toEqual([
      20, 20, 20, 255, 20, 20, 20, 255, 200, 0, 0, 255,
    ]);
  });
  it('weights colour by alpha so transparency does not darken', () => {
    const p = px(2, 1, [
      [200, 100, 0, 255],
      [0, 0, 0, 0],
    ]);
    expect(rgbaAt(pixelate(p, { block: 2, colors: 0 }), 0, 0)).toEqual([200, 100, 0, 128]);
  });
  it('reduces the palette', () => {
    const out = pixelate(quads, { block: 1, colors: 2 });
    const distinct = new Set<string>();
    for (let i = 0; i < out.data.length; i += 4)
      distinct.add(String(Array.from(out.data.slice(i, i + 3))));
    expect(distinct.size).toBe(2);
  });
  it('chooses a palette from hundreds of thousands of blocks in seconds, not minutes', () => {
    const w = 800;
    const data = new Uint8ClampedArray(w * w * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 2654435761) >>> 24;
    const started = Date.now();
    const out = pixelate({ data, width: w, height: w }, { block: 1, colors: 64 });
    expect(Date.now() - started).toBeLessThan(8000);
    const distinct = new Set<number>();
    for (let i = 0; i < out.data.length; i += 4)
      distinct.add(
        ((out.data[i] ?? 0) << 16) | ((out.data[i + 1] ?? 0) << 8) | (out.data[i + 2] ?? 0),
      );
    expect(distinct.size).toBeLessThanOrEqual(64);
    expect(distinct.size).toBeGreaterThan(32);
  }, 60_000);
});

describe('median cut', () => {
  it('finds exact colours when there are few enough', () => {
    const palette = medianCut(
      [
        [255, 0, 0],
        [255, 0, 0],
        [0, 0, 255],
      ],
      4,
    );
    expect(palette).toHaveLength(2);
    expect(palette).toContainEqual([255, 0, 0]);
    expect(palette).toContainEqual([0, 0, 255]);
    expect(medianCut([], 8)).toEqual([]);
  });
  it('maps to the nearest entry', () => {
    expect(
      nearestColor(
        [
          [0, 0, 0],
          [250, 250, 250],
        ],
        200,
        190,
        180,
      ),
    ).toEqual([250, 250, 250]);
    expect(nearestColor([], 1, 2, 3)).toEqual([1, 2, 3]);
  });
});

describe('halftone', () => {
  it('draws no dots on white and full dots on black', () => {
    expect(halftone(fill(40, 40, [255, 255, 255, 255]), { cell: 8, angle: 0 }).count).toBe(0);
    const black = halftone(fill(40, 40, [0, 0, 0, 255]), { cell: 8, angle: 0 });
    // Axis-aligned grid centred on the image: centres at 4, 12, …, 36 plus the ones on the edges.
    expect(black.count).toBeGreaterThanOrEqual(25);
    for (let k = 0; k < black.count; k++) {
      const x = black.dots[k * 3] ?? 0;
      const y = black.dots[k * 3 + 1] ?? 0;
      if (x > 0 && x < 40 && y > 0 && y < 40) {
        // Reaching the cell corners, so solid black has no paper showing between dots.
        expect(black.dots[k * 3 + 2]).toBeCloseTo(8 * Math.SQRT1_2, 4);
      }
    }
  });
  it('gives dots with area proportional to darkness', () => {
    const half = halftone(fill(16, 16, [127.5, 127.5, 127.5, 255]), { cell: 16, angle: 0 });
    const centre = Array.from({ length: half.count }, (_, k) => k).find(
      (k) => half.dots[k * 3] === 8 && half.dots[k * 3 + 1] === 8,
    );
    expect(centre).toBeDefined();
    // Gray 128 is darkness 127/255; area π r² should equal that share of 16².
    const r = half.dots[(centre ?? 0) * 3 + 2] ?? 0;
    expect((Math.PI * r * r) / 256).toBeCloseTo(127 / 255, 3);
  });
  it('sizes overlapping dots by the ink they really leave', () => {
    expect(dotRadius(0)).toBe(0);
    expect(dotRadius(Math.PI / 4)).toBeCloseTo(0.5, 9);
    expect(dotRadius(1)).toBeCloseTo(Math.SQRT1_2, 9);
    // Monte Carlo over one cell of a grid of dots of radius r: share of points inside any dot.
    const inked = (r: number) => {
      let hits = 0;
      const n = 400;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const x = (i + 0.5) / n;
          const y = (j + 0.5) / n;
          const d = Math.min(
            Math.hypot(x, y),
            Math.hypot(1 - x, y),
            Math.hypot(x, 1 - y),
            Math.hypot(1 - x, 1 - y),
          );
          if (d <= r) hits++;
        }
      }
      return hits / (n * n);
    };
    for (const darkness of [0.3, 0.8, 0.9, 0.97]) {
      expect(inked(dotRadius(darkness))).toBeCloseTo(darkness, 2);
    }
  });
  it('treats transparent pixels as paper', () => {
    expect(halftone(fill(20, 20, [0, 0, 0, 0]), { cell: 5, angle: 30 }).count).toBe(0);
  });
  it('rotates the screen', () => {
    const tilted = halftone(fill(64, 64, [0, 0, 0, 255]), { cell: 8, angle: 45 });
    const near = (k: number) => [tilted.dots[k * 3] ?? 0, tilted.dots[k * 3 + 1] ?? 0] as const;
    // The dot at the centre and its grid neighbour lie 8 px apart along the 45° diagonal.
    const indexes = Array.from({ length: tilted.count }, (_, k) => k);
    const centre = indexes.find((k) => Math.hypot(near(k)[0] - 32, near(k)[1] - 32) < 1e-3);
    expect(centre).toBeDefined();
    const neighbour = indexes.find((k) => {
      const [x, y] = near(k);
      return (
        Math.abs(x - (32 + 8 * Math.SQRT1_2)) < 1e-3 && Math.abs(y - (32 + 8 * Math.SQRT1_2)) < 1e-3
      );
    });
    expect(neighbour).toBeDefined();
  });
  it('refuses a screen with far too many dots', () => {
    const big: Pixels = { width: 8000, height: 5000, data: new Uint8ClampedArray(4) };
    expect(() => halftone(big, { cell: 2, angle: 0 })).toThrow(ToolError);
    expect(() => halftone(big, { cell: 2, angle: 0 })).toThrow(/Choose a larger dot size/);
  });
  it('writes SVG with only safe colours', () => {
    const result = halftone(fill(8, 8, [0, 0, 0, 255]), { cell: 8, angle: 0 });
    const svg = halftoneSvg(result, { ink: '#112233', paper: '#FFFFFF' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"')).toBe(
      true,
    );
    expect(svg).toContain('<rect width="8" height="8" fill="#ffffff"/>');
    expect(svg).toContain('<g fill="#112233"><circle cx="4" cy="4" r="5.66"/>');
    expect(halftoneSvg(result, { ink: '#000000', paper: null })).not.toContain('<rect');
    expect(() => halftoneSvg(result, { ink: '"/><script>', paper: null })).toThrow(
      '“"/><script>” is not a colour this tool understands. Use #rrggbb.',
    );
    expect(checkColor('#ABCDEF')).toBe('#abcdef');
  });
  it('refuses an SVG with too many dots', () => {
    const many = {
      width: 1,
      height: 1,
      cell: 2,
      count: MAX_SVG_DOTS + 1,
      dots: new Float32Array(0),
    };
    expect(() => halftoneSvg(many, { ink: '#000000', paper: null })).toThrow(/save as PNG/);
  });
});

describe('applyEffect and helpers', () => {
  it('dispatches every kind without changing the input', () => {
    const p = px(3, 2, [
      [10, 20, 30, 255],
      [200, 100, 50, 255],
      [0, 0, 0, 0],
      [255, 255, 255, 255],
      [128, 64, 32, 128],
      [5, 250, 5, 255],
    ]);
    const before = Array.from(p.data);
    const effects = [
      { kind: 'invert', alpha: false },
      { kind: 'hue', degrees: 90 },
      { kind: 'sepia', amount: 80 },
      { kind: 'posterize', levels: 3 },
      { kind: 'solarize', threshold: 100 },
      { kind: 'threshold', cutoff: 128, auto: true, dither: 'diffusion' },
      { kind: 'sharpen', amount: 150, radius: 1, threshold: 2 },
      { kind: 'sketch', radius: 3 },
      { kind: 'pixelate', block: 2, colors: 4 },
    ] as const;
    for (const effect of effects) {
      const out = applyEffect(p, effect);
      expect(out.data).toHaveLength(p.data.length);
      expect(out.width).toBe(3);
    }
    expect(Array.from(p.data)).toEqual(before);
  });
  it('handles an empty image for every kind', () => {
    expect(applyEffect(empty, { kind: 'sketch', radius: 4 }).data).toHaveLength(0);
    expect(applyEffect(empty, { kind: 'pixelate', block: 4, colors: 8 }).data).toHaveLength(0);
    expect(
      applyEffect(empty, { kind: 'threshold', cutoff: 1, auto: true, dither: 'ordered' }).data,
    ).toHaveLength(0);
  });
  it('flattens onto a colour', () => {
    expect(Array.from(flatten(px(1, 1, [[0, 0, 0, 51]]), [255, 255, 255]).data)).toEqual([
      204, 204, 204, 255,
    ]);
  });
  it('names and types the output', () => {
    expect(effectOutputName(' Beach.JPG ', 'sepia', 'jpg')).toBe('Beach-sepia.jpg');
    expect(effectOutputName('', 'sepia', 'png')).toBe('image-sepia.png');
    expect(effectOutputName('写真 🌅.webp', 'inverted', 'webp')).toBe('写真 🌅-inverted.webp');
    expect(effectOutputType('jpeg', ['image/jpeg', 'image/png'], true)).toBe('image/jpeg');
    expect(effectOutputType('jpeg', ['image/jpeg', 'image/png'], false)).toBe('image/png');
    expect(effectOutputType('webp', ['image/jpeg', 'image/png'], true)).toBe('image/png');
    expect(effectOutputType('gif', ['image/jpeg', 'image/png'], true)).toBe('image/png');
    expect(effectOutputType(null, ['image/png'], true)).toBe('image/png');
  });
  it('copes with a large image quickly', () => {
    const big = fill(2000, 1000, [120, 130, 140, 255]);
    const started = Date.now();
    const out = applyEffect(big, { kind: 'sharpen', amount: 100, radius: 10, threshold: 0 });
    expect(Date.now() - started).toBeLessThan(8000);
    expect(rgbaAt(out, 1999, 999)).toEqual([120, 130, 140, 255]);
  });
});

describe('hostile settings and tiny pictures', () => {
  const one = fill(1, 1, [10, 200, 90, 77]);
  const effects: Effect[] = [
    { kind: 'invert', alpha: true },
    { kind: 'hue', degrees: Number.NaN },
    { kind: 'sepia', amount: Number.POSITIVE_INFINITY },
    { kind: 'posterize', levels: 1e9 },
    { kind: 'solarize', threshold: -5 },
    { kind: 'threshold', cutoff: Number.NaN, auto: true, dither: 'diffusion' },
    { kind: 'sharpen', amount: 1e6, radius: 1e6, threshold: Number.NaN },
    { kind: 'sketch', radius: -1 },
    { kind: 'pixelate', block: 0, colors: 1e6 },
  ];
  it.each(effects)('$kind keeps the size and alpha of a 1 × 1 picture', (effect) => {
    const out = applyEffect(one, effect);
    expect(out.width).toBe(1);
    expect(out.data).toHaveLength(4);
    expect(out.data[3]).toBe(effect.kind === 'invert' ? 178 : 77);
  });
  it('turns hue a full circle back to the start', () => {
    const [r, g, b] = rotateHue(200, 40, 90, 360);
    expect([Math.round(r), Math.round(g), Math.round(b)]).toEqual([200, 40, 90]);
  });
  it('makes a halftone of a picture one pixel tall', () => {
    const screen = halftone(fill(50, 1, [0, 0, 0, 255]), { cell: 4, angle: 15 });
    expect(screen.count).toBeGreaterThan(0);
    for (const v of screen.dots) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('histogram median cut and LUT lookup', () => {
  it('handles edge cases: zero count, single color, fewer unique colors than K, and transparent pixels', () => {
    expect(medianCut([[10, 20, 30]], 0)).toEqual([]);
    expect(medianCut([[10, 20, 30]], -5)).toEqual([]);
    expect(
      medianCut(
        Array.from({ length: 100 }, () => [42, 99, 200] as Rgb),
        16,
      ),
    ).toEqual([[42, 99, 200]]);
    const three = medianCut(
      [
        [10, 20, 30],
        [200, 10, 20],
        [10, 200, 20],
      ],
      8,
    );
    expect(three).toHaveLength(3);
    expect(three).toContainEqual([10, 20, 30]);
    expect(three).toContainEqual([200, 10, 20]);
    expect(three).toContainEqual([10, 200, 20]);

    // Transparent pixels are ignored completely by medianCutRgba.
    const allClear = new Uint8ClampedArray([255, 0, 0, 0, 0, 255, 0, 0]);
    expect(medianCutRgba(allClear, 4)).toEqual([]);
    const mixed = new Uint8ClampedArray([255, 0, 0, 0, 0, 0, 255, 255, 0, 255, 0, 128]);
    const visiblePalette = medianCutRgba(mixed, 4);
    expect(visiblePalette).toHaveLength(2);
    expect(visiblePalette).toContainEqual([0, 0, 255]);
    expect(visiblePalette).toContainEqual([0, 255, 0]);
  });

  it('produces identical palettes regardless of input color order', () => {
    const colors: Rgb[] = [];
    for (let i = 0; i < 4096; i++) {
      colors.push([(i * 37) & 255, (i * 73 + 19) & 255, (i * 151 + 91) & 255]);
    }
    const forward = medianCut(colors, 16);
    const reversed = medianCut(colors.slice().reverse(), 16);
    expect(reversed).toEqual(forward);
    expect(forward).toHaveLength(16);
  });

  it('matches nearestColor across small and LUT-backed palettes consistently', () => {
    const palette: Rgb[] = [
      [0, 0, 0],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [0, 255, 255],
      [255, 0, 255],
      [255, 255, 255],
    ];
    const lookup = createColorIndexLookup(palette);
    const probes: [Rgb, Rgb][] = [
      [
        [10, 5, 8],
        [0, 0, 0],
      ],
      [
        [240, 20, 15],
        [255, 0, 0],
      ],
      [
        [12, 235, 30],
        [0, 255, 0],
      ],
      [
        [10, 15, 240],
        [0, 0, 255],
      ],
      [
        [245, 240, 250],
        [255, 255, 255],
      ],
    ];
    for (const [probe, expected] of probes) {
      expect(nearestColor(palette, probe[0], probe[1], probe[2])).toEqual(expected);
      expect(palette[lookup.findIndex(probe[0], probe[1], probe[2])]).toEqual(expected);
    }
    // Out-of-range inputs fall back cleanly without polluting the 6-bit LUT.
    expect(nearestColor(palette, 300, -10, -20)).toEqual([255, 0, 0]);
  });

  it('quantizes 200,000 pixels via histogram median cut in under a second', () => {
    const colors: Rgb[] = new Array<Rgb>(200_000);
    for (let i = 0; i < colors.length; i++) {
      const x = (i * 2654435761) >>> 0;
      colors[i] = [x & 255, (x >>> 8) & 255, (x >>> 16) & 255];
    }
    const started = Date.now();
    const palette = medianCut(colors, 32);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(palette).toHaveLength(32);
    for (const [r, g, b] of palette) {
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThanOrEqual(255);
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(255);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(255);
    }
  });
});

describe('hot-loop equivalence and performance', () => {
  it('matches rotateHue pixel-for-pixel in inline hueShift across angles and colors', () => {
    const samples: number[][] = [];
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          samples.push([r, g, b, (r + g) & 255]);
        }
      }
    }
    const img = px(samples.length, 1, samples);
    for (const deg of [-135, -60, 0, 37, 120, 180, 275, 360]) {
      const shifted = hueShift(img, deg);
      const expected = new Uint8ClampedArray(img.data.length);
      for (let i = 0; i < img.data.length; i += 4) {
        const [r, g, b] = rotateHue(
          img.data[i] ?? 0,
          img.data[i + 1] ?? 0,
          img.data[i + 2] ?? 0,
          deg,
        );
        expected[i] = r;
        expected[i + 1] = g;
        expected[i + 2] = b;
        expected[i + 3] = img.data[i + 3] ?? 0;
      }
      expect(Array.from(shifted.data)).toEqual(Array.from(expected));
    }
  });

  it('produces accurate dot radii across the full darkness range quickly on a large image', () => {
    const w = 512;
    const h = 512;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = Math.round((y / (h - 1)) * 255);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    const started = Date.now();
    const screen = halftone({ width: w, height: h, data }, { cell: 4, angle: 0 });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(screen.count).toBeGreaterThan(10_000);
    // Spot-check interior dots in the overlapping dark regime (y near 0 -> darkness near 1).
    let checked = 0;
    for (let k = 0; k < screen.count; k++) {
      const x = screen.dots[k * 3] ?? 0;
      const y = screen.dots[k * 3 + 1] ?? 0;
      const r = screen.dots[k * 3 + 2] ?? 0;
      if (x > 16 && x < w - 16 && y > 16 && y < 64) {
        const expectedDark = 1 - Math.round((y / (h - 1)) * 255) / 255;
        expect(Math.abs(r - 4 * dotRadius(expectedDark))).toBeLessThan(0.02);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('matches reference full-frame Floyd-Steinberg in rolling threshold diffusion', () => {
    const w = 37;
    const h = 29;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) {
      const v = (p * 53 + 17) & 255;
      data[p * 4] = v;
      data[p * 4 + 1] = v;
      data[p * 4 + 2] = v;
      data[p * 4 + 3] = 255;
    }
    const out = threshold(
      { width: w, height: h, data },
      { cutoff: 120, auto: false, dither: 'diffusion' },
    ).pixels;
    // Reference full-frame Floyd-Steinberg on grayscale plane.
    const buf = new Float32Array(w * h);
    for (let p = 0; p < w * h; p++) buf[p] = data[p * 4] ?? 0;
    const expected = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        const old = buf[p] ?? 0;
        const white = old >= 120;
        expected[p] = white ? 255 : 0;
        const err = old - (white ? 255 : 0);
        if (x + 1 < w) buf[p + 1] = (buf[p + 1] ?? 0) + (err * 7) / 16;
        if (y + 1 < h) {
          if (x > 0) buf[p + w - 1] = (buf[p + w - 1] ?? 0) + (err * 3) / 16;
          buf[p + w] = (buf[p + w] ?? 0) + (err * 5) / 16;
          if (x + 1 < w) buf[p + w + 1] = (buf[p + w + 1] ?? 0) + err / 16;
        }
      }
    }
    for (let p = 0; p < w * h; p++) {
      expect(out.data[p * 4]).toBe(expected[p]);
    }
  });
});
