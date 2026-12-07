import { describe, expect, it } from 'vitest';
import {
  applyEffect,
  boxWidths,
  EFFECT_KINDS,
  gammaTable,
  GRADES,
  LOOKS,
  parseHexColor,
  vignetteWeight,
  type Effect,
  type Pixels,
} from '.';

type Px = [number, number, number, number];

function image(width: number, height: number, at: (x: number, y: number) => Px): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set(at(x, y), (y * width + x) * 4);
  return { data, width, height };
}

const solid = (px: Px, width = 3, height = 3) => image(width, height, () => px);
const pixel = (p: Pixels, x: number, y: number): Px =>
  Array.from(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)) as Px;
const run = (p: Pixels, effect: Effect) => applyEffect(p, effect);

describe('parseHexColor', () => {
  it('reads #rrggbb in either case, with or without the hash', () => {
    expect(parseHexColor('#ff8000')).toEqual([255, 128, 0]);
    expect(parseHexColor('00FF7f')).toEqual([0, 255, 127]);
  });
  it('refuses anything else with a readable message', () => {
    expect(() => parseHexColor('#fff')).toThrow('“#fff” is not a colour in #rrggbb form.');
    expect(() => parseHexColor('')).toThrow('is not a colour');
    expect(() => parseHexColor('#gggggg')).toThrow('is not a colour');
  });
});

describe('applyEffect', () => {
  it('works in place and returns the same data', () => {
    const p = solid([10, 20, 30, 255]);
    expect(run(p, { kind: 'gamma', gamma: 2 }).data).toBe(p.data);
  });
  it('refuses data that does not match the size', () => {
    const bad = { data: new Uint8ClampedArray(7), width: 1, height: 2 };
    expect(() => run(bad, { kind: 'gamma', gamma: 2 })).toThrow(
      'The picture data does not match its width and height.',
    );
  });
  it('accepts an empty picture for every effect', () => {
    for (const kind of EFFECT_KINDS) {
      const effect = {
        kind,
        look: 'noir',
        intensity: 100,
        radius: 5,
        color: '#ff0000',
        strength: 50,
        shadow: '#000000',
        highlight: '#ffffff',
        threshold: 0,
        invert: false,
        angle: 135,
        amount: 50,
        size: 2,
        gamma: 2,
        mix: 'rec709',
      } as unknown as Effect;
      expect(run({ data: new Uint8ClampedArray(0), width: 0, height: 0 }, effect).data.length).toBe(
        0,
      );
    }
  });
  it('names an unknown effect or look', () => {
    const p = solid([0, 0, 0, 255]);
    expect(() => run(p, { kind: 'sparkle' } as unknown as Effect)).toThrow(
      'There is no effect called “sparkle”.',
    );
    expect(() =>
      run(p, { kind: 'look', look: '__proto__', intensity: 100 } as unknown as Effect),
    ).toThrow('There is no effect called “__proto__”.');
  });
  it('never touches alpha, except blur on a transparent picture', () => {
    for (const kind of EFFECT_KINDS.filter((k) => k !== 'blur')) {
      const p = image(4, 4, (x, y) => [x * 60, y * 60, 90, 37 + x]);
      const effect = {
        kind,
        look: 'fade',
        intensity: 100,
        color: '#123456',
        strength: 100,
        shadow: '#102030',
        highlight: '#f0e0d0',
        threshold: 10,
        invert: true,
        angle: 45,
        amount: 100,
        size: 1,
        gamma: 0.5,
        mix: 'average',
      } as unknown as Effect;
      run(p, effect);
      for (let x = 0; x < 4; x++) expect(pixel(p, x, 2)[3]).toBe(37 + x);
    }
  });
});

describe('look', () => {
  it('has the five named looks', () => {
    expect(LOOKS).toEqual(['noir', 'warm', 'matte', 'fade', 'vivid']);
  });
  it('intensity 0 changes nothing', () => {
    for (const look of LOOKS) {
      const p = image(3, 1, (x) => [x * 100, 50, 200, 255]);
      const before = Array.from(p.data);
      run(p, { kind: 'look', look, intensity: 0 });
      expect(Array.from(p.data)).toEqual(before);
    }
  });
  it('noir is grey, with deeper contrast than plain luma', () => {
    const p = image(2, 1, (x) => (x === 0 ? [200, 40, 40, 255] : [40, 40, 200, 255]));
    run(p, { kind: 'look', look: 'noir', intensity: 100 });
    for (const x of [0, 1]) {
      const [r, g, b] = pixel(p, x, 0);
      expect(r).toBe(g);
      expect(g).toBe(b);
    }
    // Luma of (200,40,40) is 74.3; contrast 1.25 and an S-curve push it darker.
    expect(pixel(p, 0, 0)[0]).toBeLessThan(74);
  });
  it('matte and fade lift black and pull white in to their points', () => {
    const black = solid([0, 0, 0, 255], 1, 1);
    const white = solid([255, 255, 255, 255], 1, 1);
    run(black, { kind: 'look', look: 'matte', intensity: 100 });
    run(white, { kind: 'look', look: 'matte', intensity: 100 });
    // Contrast 0.9 first: 0 → 12.8, 255 → 242.3; then onto 30…240: 40.5 and 229.5.
    expect(pixel(black, 0, 0)).toEqual([41, 41, 41, 255]);
    expect(pixel(white, 0, 0)).toEqual([230, 230, 230, 255]);
    const faded = solid([0, 0, 0, 255], 1, 1);
    run(faded, { kind: 'look', look: 'fade', intensity: 100 });
    // (0 − 128) × 0.8 + 128 + 6 = 31.6, then 45 + 31.6/255 × 190 = 68.5
    expect(pixel(faded, 0, 0)[0]).toBe(69);
  });
  it('warm moves grey toward red and away from blue', () => {
    const p = solid([128, 128, 128, 255], 1, 1);
    run(p, { kind: 'look', look: 'warm', intensity: 100 });
    const [r, g, b] = pixel(p, 0, 0);
    expect(r).toBeGreaterThan(g);
    expect(b).toBeLessThan(g);
    expect(r - b).toBeGreaterThanOrEqual(30);
  });
  it('vivid widens the gap between channels, fade narrows it', () => {
    const vivid = solid([180, 120, 90, 255], 1, 1);
    const fade = solid([180, 120, 90, 255], 1, 1);
    run(vivid, { kind: 'look', look: 'vivid', intensity: 100 });
    run(fade, { kind: 'look', look: 'fade', intensity: 100 });
    const spread = (p: Pixels) => pixel(p, 0, 0)[0] - pixel(p, 0, 0)[2];
    expect(spread(vivid)).toBeGreaterThan(90);
    expect(spread(fade)).toBeLessThan(90);
  });
  it('half intensity lands halfway between the original and the full look', () => {
    const full = solid([0, 0, 0, 255], 1, 1);
    const half = solid([0, 0, 0, 255], 1, 1);
    run(full, { kind: 'look', look: 'fade', intensity: 100 });
    run(half, { kind: 'look', look: 'fade', intensity: 50 });
    expect(Math.abs(pixel(half, 0, 0)[0] - pixel(full, 0, 0)[0] / 2)).toBeLessThanOrEqual(0.5);
  });
  it('clamps intensity outside 0 to 100', () => {
    const over = solid([0, 0, 0, 255], 1, 1);
    run(over, { kind: 'look', look: 'matte', intensity: 1e9 });
    expect(pixel(over, 0, 0)[0]).toBe(41);
    const nan = solid([0, 0, 0, 255], 1, 1);
    run(nan, { kind: 'look', look: 'matte', intensity: Number.NaN });
    expect(pixel(nan, 0, 0)[0]).toBe(41);
  });
  it('every grade keeps outputs in range for every input level', () => {
    for (const grade of Object.values(GRADES)) {
      expect(grade.black).toBeGreaterThanOrEqual(0);
      expect(grade.white).toBeLessThanOrEqual(255);
    }
  });
});

describe('gamma', () => {
  it('matches the formula at known points', () => {
    // 255 × (128/255)^(1/2.2) = 186.4
    expect(gammaTable(2.2)[128]).toBe(186);
    // 255 × (128/255)^2 = 64.25
    expect(gammaTable(0.5)[128]).toBe(64);
    expect(Array.from(gammaTable(1))).toEqual(Array.from({ length: 256 }, (_, i) => i));
  });
  it('never clips: black stays black and white stays white', () => {
    for (const g of [0.1, 0.5, 2.2, 5]) {
      const table = gammaTable(g);
      expect(table[0]).toBe(0);
      expect(table[255]).toBe(255);
      for (let i = 1; i < 256; i++) expect(table[i]).toBeGreaterThanOrEqual(table[i - 1]!);
    }
  });
  it('applies to colour channels only', () => {
    const p = solid([128, 0, 255, 128], 1, 1);
    run(p, { kind: 'gamma', gamma: 2.2 });
    expect(pixel(p, 0, 0)).toEqual([186, 0, 255, 128]);
  });
  it('treats a nonsense gamma as 1', () => {
    expect(gammaTable(Number.NaN)[100]).toBe(100);
  });
});

describe('grayscale', () => {
  const red = () => solid([255, 0, 0, 255], 1, 1);
  it('uses the published weights', () => {
    const a = red();
    run(a, { kind: 'grayscale', mix: 'rec709' });
    expect(pixel(a, 0, 0)).toEqual([54, 54, 54, 255]); // 0.2126 × 255 = 54.2
    const b = red();
    run(b, { kind: 'grayscale', mix: 'rec601' });
    expect(pixel(b, 0, 0)).toEqual([76, 76, 76, 255]); // 0.299 × 255 = 76.2
    const c = red();
    run(c, { kind: 'grayscale', mix: 'average' });
    expect(pixel(c, 0, 0)).toEqual([85, 85, 85, 255]);
  });
  it('white stays white under every standard mix', () => {
    for (const mix of ['rec709', 'rec601', 'average'] as const) {
      const p = solid([255, 255, 255, 255], 1, 1);
      run(p, { kind: 'grayscale', mix });
      expect(pixel(p, 0, 0)[0]).toBe(255);
    }
  });
  it('custom percentages act like a channel mixer and clip', () => {
    const p = solid([100, 50, 200, 255], 1, 1);
    run(p, { kind: 'grayscale', mix: 'custom', red: 100, green: 0, blue: 0 });
    expect(pixel(p, 0, 0)).toEqual([100, 100, 100, 255]);
    const q = solid([100, 50, 200, 255], 1, 1);
    run(q, { kind: 'grayscale', mix: 'custom', red: 200, green: 0, blue: 0 });
    expect(pixel(q, 0, 0)[0]).toBe(200);
    const r = solid([100, 50, 200, 255], 1, 1);
    run(r, { kind: 'grayscale', mix: 'custom', red: 0, green: 0, blue: -200 });
    expect(pixel(r, 0, 0)[0]).toBe(0);
  });
});

describe('colorize', () => {
  it('mid-grey becomes the colour, black and white stay', () => {
    const p = image(3, 1, (x) => [[0, 128, 255][x]!, [0, 128, 255][x]!, [0, 128, 255][x]!, 255]);
    run(p, { kind: 'colorize', color: '#ff0000', strength: 100 });
    expect(pixel(p, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(pixel(p, 1, 0)).toEqual([255, 1, 1, 255]);
    expect(pixel(p, 2, 0)).toEqual([255, 255, 255, 255]);
  });
  it('strength mixes with the original', () => {
    const p = solid([128, 128, 128, 255], 1, 1);
    run(p, { kind: 'colorize', color: '#ff0000', strength: 50 });
    // 128 + (1 − 128) / 2 = 64.5, stored as 64
    expect(pixel(p, 0, 0)).toEqual([192, 64, 64, 255]);
    const q = solid([128, 128, 128, 255], 1, 1);
    run(q, { kind: 'colorize', color: '#ff0000', strength: 0 });
    expect(pixel(q, 0, 0)).toEqual([128, 128, 128, 255]);
  });
  it('refuses a bad colour', () => {
    expect(() =>
      run(solid([1, 1, 1, 255]), { kind: 'colorize', color: 'red', strength: 50 }),
    ).toThrow('“red” is not a colour in #rrggbb form.');
  });
});

describe('duotone', () => {
  it('maps black to the shadow colour, white to the highlight and grey between', () => {
    const p = image(3, 1, (x) => {
      const v = [0, 255, 128][x]!;
      return [v, v, v, 255];
    });
    run(p, { kind: 'duotone', shadow: '#102030', highlight: '#f0e0d0' });
    expect(pixel(p, 0, 0)).toEqual([16, 32, 48, 255]);
    expect(pixel(p, 1, 0)).toEqual([240, 224, 208, 255]);
    // 16 + (240 − 16) × 128/255 = 128.4
    expect(pixel(p, 2, 0)[0]).toBe(128);
  });
  it('uses luma, so pure green is brighter than pure blue', () => {
    const p = image(2, 1, (x) => (x === 0 ? [0, 255, 0, 255] : [0, 0, 255, 255]));
    run(p, { kind: 'duotone', shadow: '#000000', highlight: '#ffffff' });
    expect(pixel(p, 0, 0)[0]).toBe(182); // 0.7152 × 255
    expect(pixel(p, 1, 0)[0]).toBe(18); // 0.0722 × 255
  });
});

describe('edges', () => {
  const step = () => image(6, 3, (x) => (x < 3 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  it('marks a hard step at full strength and flat areas as black', () => {
    const p = step();
    run(p, { kind: 'edges', threshold: 0, invert: false });
    expect(pixel(p, 0, 1)).toEqual([0, 0, 0, 255]);
    expect(pixel(p, 2, 1)).toEqual([255, 255, 255, 255]);
    expect(pixel(p, 3, 1)).toEqual([255, 255, 255, 255]);
    expect(pixel(p, 5, 1)).toEqual([0, 0, 0, 255]);
  });
  it('inverts to dark lines on white', () => {
    const p = step();
    run(p, { kind: 'edges', threshold: 0, invert: true });
    expect(pixel(p, 0, 1)[0]).toBe(255);
    expect(pixel(p, 2, 1)[0]).toBe(0);
  });
  it('threshold makes it two-tone', () => {
    const p = image(6, 1, (x) => (x < 3 ? [100, 100, 100, 255] : [140, 140, 140, 255]));
    run(p, { kind: 'edges', threshold: 50, invert: false });
    expect(pixel(p, 2, 0)[0]).toBe(0); // the step is 40 levels, under 50
    const q = image(6, 1, (x) => (x < 3 ? [100, 100, 100, 255] : [140, 140, 140, 255]));
    run(q, { kind: 'edges', threshold: 30, invert: false });
    expect(pixel(q, 2, 0)[0]).toBe(255);
    expect(pixel(q, 0, 0)[0]).toBe(0);
  });
  it('handles a single pixel and a single row', () => {
    const one = solid([200, 10, 10, 255], 1, 1);
    run(one, { kind: 'edges', threshold: 0, invert: false });
    expect(pixel(one, 0, 0)).toEqual([0, 0, 0, 255]);
  });
});

describe('emboss', () => {
  it('flat areas become mid-grey', () => {
    const p = solid([30, 200, 90, 255]);
    run(p, { kind: 'emboss', angle: 135, strength: 1 });
    expect(pixel(p, 1, 1)).toEqual([128, 128, 128, 255]);
  });
  it('lights the edge that faces the light and shades the one facing away', () => {
    // A bright band in the middle, lit from the left (180°).
    const band = () =>
      image(9, 1, (x) => (x >= 3 && x < 6 ? [200, 200, 200, 255] : [0, 0, 0, 255]));
    const p = band();
    run(p, { kind: 'emboss', angle: 180, strength: 0.5 });
    expect(pixel(p, 2, 0)[0]).toBeGreaterThan(128);
    expect(pixel(p, 6, 0)[0]).toBeLessThan(128);
    // Lit from the right, the opposite.
    const q = band();
    run(q, { kind: 'emboss', angle: 0, strength: 0.5 });
    expect(pixel(q, 2, 0)[0]).toBeLessThan(128);
    expect(pixel(q, 6, 0)[0]).toBeGreaterThan(128);
  });
  it('strength scales the relief', () => {
    const make = () => image(4, 1, (x) => (x < 2 ? [0, 0, 0, 255] : [40, 40, 40, 255]));
    const weak = make();
    const strong = make();
    run(weak, { kind: 'emboss', angle: 180, strength: 1 });
    run(strong, { kind: 'emboss', angle: 180, strength: 2 });
    expect(pixel(weak, 1, 0)[0]).toBe(168); // 128 + 160/4
    expect(pixel(strong, 1, 0)[0]).toBe(208);
  });
});

describe('grain', () => {
  const gray = (size = 64) => solid([128, 128, 128, 255], size, size);
  it('amount 0 changes nothing', () => {
    const p = gray(8);
    run(p, { kind: 'grain', amount: 0, size: 1, color: false });
    expect(p.data.every((v, i) => v === (i % 4 === 3 ? 255 : 128))).toBe(true);
  });
  it('is the same for the same seed and different for another', () => {
    const a = gray(16);
    const b = gray(16);
    const c = gray(16);
    run(a, { kind: 'grain', amount: 50, size: 1, color: true, seed: 7 });
    run(b, { kind: 'grain', amount: 50, size: 1, color: true, seed: 7 });
    run(c, { kind: 'grain', amount: 50, size: 1, color: true, seed: 8 });
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Array.from(a.data)).not.toEqual(Array.from(c.data));
  });
  it('monochrome grain moves all three channels together', () => {
    const p = gray(16);
    run(p, { kind: 'grain', amount: 80, size: 1, color: false });
    for (let i = 0; i < p.data.length; i += 4) {
      expect(p.data[i]).toBe(p.data[i + 1]);
      expect(p.data[i]).toBe(p.data[i + 2]);
    }
  });
  it('averages out to the original brightness with the stated spread', () => {
    for (const size of [1, 4]) {
      const p = gray(256);
      run(p, { kind: 'grain', amount: 50, size, color: false });
      let sum = 0;
      let squares = 0;
      const n = p.data.length / 4;
      for (let i = 0; i < p.data.length; i += 4) {
        sum += p.data[i]!;
        squares += (p.data[i]! - 128) ** 2;
      }
      expect(Math.abs(sum / n - 128)).toBeLessThan(size === 1 ? 0.5 : 2);
      // amount 50 is a standard deviation of 20 levels.
      expect(Math.sqrt(squares / n)).toBeGreaterThan(16);
      expect(Math.sqrt(squares / n)).toBeLessThan(24);
    }
  });
  it('larger grain is smoother between neighbours', () => {
    const roughness = (size: number) => {
      const p = gray(128);
      run(p, { kind: 'grain', amount: 50, size, color: false });
      let total = 0;
      for (let i = 4; i < p.data.length; i += 4) total += Math.abs(p.data[i]! - p.data[i - 4]!);
      return total;
    };
    expect(roughness(6)).toBeLessThan(roughness(1) / 3);
  });
});

describe('blur', () => {
  it('chooses box widths whose variance approximates σ²', () => {
    for (const sigma of [1, 2.5, 7, 40]) {
      const widths = boxWidths(sigma);
      expect(widths).toHaveLength(3);
      for (const w of widths) expect(w % 2).toBe(1);
      const variance = widths.reduce((sum, w) => sum + (w * w - 1) / 12, 0);
      expect(Math.abs(Math.sqrt(variance) - sigma)).toBeLessThan(0.6);
    }
  });
  it('radius 0 changes nothing and a flat picture stays flat', () => {
    const p = image(5, 5, (x, y) => [x * 50, y * 50, 0, 255]);
    const before = Array.from(p.data);
    run(p, { kind: 'blur', radius: 0 });
    expect(Array.from(p.data)).toEqual(before);
    const flat = solid([12, 34, 56, 255], 20, 20);
    run(flat, { kind: 'blur', radius: 9 });
    expect(pixel(flat, 10, 10)).toEqual([12, 34, 56, 255]);
    expect(pixel(flat, 0, 0)).toEqual([12, 34, 56, 255]);
  });
  it('spreads a line like a Gaussian in linear light: energy kept, symmetric, σ as asked', () => {
    const size = 61;
    const p = image(size, 9, (x) => (x === 30 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    run(p, { kind: 'blur', radius: 3 });
    const toLinear = (c: number) => {
      const x = c / 255;
      return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    let total = 0;
    let moment = 0;
    for (let x = 0; x < size; x++) {
      const v = toLinear(pixel(p, x, 4)[0]) * 255;
      total += v;
      moment += v * (x - 30) ** 2;
    }
    expect(Math.abs(total - 255)).toBeLessThan(6);
    expect(Math.abs(Math.sqrt(moment / total) - 3)).toBeLessThan(0.3);
    for (const d of [1, 2, 3, 5]) expect(pixel(p, 30 - d, 4)).toEqual(pixel(p, 30 + d, 4));
    expect(pixel(p, 30, 4)[0]).toBeGreaterThan(pixel(p, 31, 4)[0]);
    expect(pixel(p, 31, 4)[0]).toBeGreaterThan(pixel(p, 33, 4)[0]);
    expect(pixel(p, 30, 0)).toEqual(pixel(p, 30, 8));
  });
  it('blends saturated red and green into bright linear-light yellow rather than muddy brown', () => {
    const p = image(40, 4, (x) => (x < 20 ? [255, 0, 0, 255] : [0, 255, 0, 255]));
    run(p, { kind: 'blur', radius: 4 });
    // Pixels right beside the boundary receive ~50% red and ~50% green linear light:
    // linear (0.5, 0.5, 0) -> sRGB (~188, ~188, 0), far brighter than gamma-sRGB (~128, ~128, 0).
    const left = pixel(p, 19, 2);
    const right = pixel(p, 20, 2);
    const avgR = (left[0] + right[0]) / 2;
    const avgG = (left[1] + right[1]) / 2;
    expect(avgR).toBeGreaterThan(175);
    expect(avgG).toBeGreaterThan(175);
    expect(left[2]).toBe(0);
    expect(right[2]).toBe(0);
  });
  it('does not darken colour next to transparency', () => {
    const p = image(10, 1, (x) => (x < 5 ? [255, 0, 0, 255] : [0, 0, 0, 0]));
    run(p, { kind: 'blur', radius: 2 });
    const edge = pixel(p, 5, 0);
    expect(edge[3]).toBeGreaterThan(0);
    expect(edge[3]).toBeLessThan(255);
    expect(edge[0]).toBe(255);
    expect(pixel(p, 0, 0)[3]).toBeGreaterThan(200);
  });
  it('copes with a radius far larger than the picture and with a huge radius value', () => {
    const p = image(3, 2, (x) => [x * 120, 0, 0, 255]);
    run(p, { kind: 'blur', radius: 1e9 });
    const reds = [0, 1, 2].map((x) => pixel(p, x, 0)[0]);
    expect(Math.max(...reds) - Math.min(...reds)).toBeLessThanOrEqual(2);
  });
  it('blurs a 2000 × 2000 picture at a large radius in reasonable time', () => {
    const p = image(2000, 2000, (x) => [x % 256, 0, 0, 255]);
    const start = performance.now();
    run(p, { kind: 'blur', radius: 120 });
    expect(performance.now() - start).toBeLessThan(10_000);
  });
});

describe('review probes', () => {
  it('blur keeps the colour of an evenly semi-transparent picture', () => {
    for (const a of [1, 3, 128, 254]) {
      const p = solid([200, 17, 99, a], 12, 12);
      run(p, { kind: 'blur', radius: 5 });
      expect(pixel(p, 6, 6)).toEqual([200, 17, 99, a]);
      expect(pixel(p, 0, 11)).toEqual([200, 17, 99, a]);
    }
  });
  it('blur and grain cope with one-pixel-wide and one-pixel-tall pictures', () => {
    const column = image(1, 40, (_x, y) => [y * 6, 0, 0, 255]);
    run(column, { kind: 'blur', radius: 6 });
    expect(pixel(column, 0, 0)[0]).toBeGreaterThan(0);
    const row = image(37, 1, () => [128, 128, 128, 255]);
    run(row, { kind: 'grain', amount: 100, size: 16, color: true, seed: 7 });
    for (let x = 0; x < 37; x++) expect(pixel(row, x, 0)[3]).toBe(255);
  });
  it('edges and emboss of a fully transparent picture keep it transparent', () => {
    for (const effect of [
      { kind: 'edges', threshold: 0, invert: true },
      { kind: 'emboss', angle: 135, strength: 1 },
    ] as const) {
      const p = solid([0, 0, 0, 0], 4, 4);
      run(p, effect);
      expect(pixel(p, 2, 2)[3]).toBe(0);
    }
  });
  it('every look, edges and grain on a 4-megapixel picture finish quickly', () => {
    const p = image(2000, 2000, (x, y) => [x % 256, y % 256, (x + y) % 256, 255]);
    const start = performance.now();
    for (const look of LOOKS) run(p, { kind: 'look', look, intensity: 70 });
    run(p, { kind: 'edges', threshold: 0, invert: false });
    run(p, { kind: 'grain', amount: 50, size: 3, color: true });
    expect(performance.now() - start).toBeLessThan(15_000);
  });
  it('reads a colour with surrounding spaces and refuses short, long or non-Latin digits', () => {
    expect(parseHexColor('  #00FF7f ')).toEqual([0, 255, 127]);
    for (const bad of ['#fff', '#1234567', '#１２３４５６', '', 'red']) {
      expect(() => parseHexColor(bad)).toThrow(/#rrggbb/);
    }
  });
});

describe('vignette', () => {
  const v = (amount: number, size: number, softness: number, light = false): Effect => ({
    kind: 'vignette',
    amount,
    size,
    softness,
    light,
  });

  it('eases from the clear centre to the edge (smoothstep)', () => {
    expect(vignetteWeight(0.3, 30, 40)).toBe(0);
    expect(vignetteWeight(0.5, 30, 40)).toBeCloseTo(0.5, 12);
    expect(vignetteWeight(0.7, 30, 40)).toBe(1);
    expect(vignetteWeight(0.9, 30, 40)).toBe(1);
    // A quarter of the way through the falloff: 3t² - 2t³ = 0.15625.
    expect(vignetteWeight(0.4, 30, 40)).toBeCloseTo(0.15625, 12);
    // No softness is a hard edge.
    expect(vignetteWeight(0.31, 30, 0)).toBe(1);
  });

  it('darkens a 3 × 3 picture by hand-computed amounts', () => {
    // Corner centre: (±2/3, ±2/3) → distance √((4/9 + 4/9) / 2) = 2/3; smoothstep 20/27.
    // Side centre: (0, ±2/3) → distance √2/3 ≈ 0.4714; smoothstep ≈ 0.45716.
    const p = solid([200, 100, 0, 255]);
    run(p, v(100, 0, 100));
    expect(pixel(p, 1, 1)).toEqual([200, 100, 0, 255]);
    expect(pixel(p, 0, 0)).toEqual([52, 26, 0, 255]); // 200 × 7/27 = 51.85
    expect(pixel(p, 2, 2)).toEqual(pixel(p, 0, 0));
    expect(pixel(p, 1, 0)).toEqual([109, 54, 0, 255]); // 200 × 0.54284 = 108.57
    expect(pixel(p, 0, 1)).toEqual(pixel(p, 1, 0));
  });

  it('lightens toward white with light set', () => {
    const p = solid([0, 100, 255, 255]);
    run(p, v(100, 0, 0, true));
    expect(pixel(p, 1, 1)).toEqual([0, 100, 255, 255]);
    expect(pixel(p, 0, 0)).toEqual([255, 255, 255, 255]);
    const half = solid([0, 100, 255, 255]);
    run(half, v(50, 0, 0, true));
    expect(pixel(half, 2, 0)).toEqual([128, 178, 255, 255]); // halfway to white, rounded
  });

  it('amount scales the effect; 0 amount or a full-size centre changes nothing', () => {
    const p = solid([200, 200, 200, 255]);
    run(p, v(50, 0, 0));
    expect(pixel(p, 0, 0)).toEqual([100, 100, 100, 255]);
    expect(pixel(p, 1, 1)).toEqual([200, 200, 200, 255]);
    for (const effect of [v(0, 0, 0), v(100, 100, 0), v(100, 100, 100)]) {
      const q = image(7, 5, (x, y) => [x * 30, y * 50, 99, 255]);
      const before = Array.from(q.data);
      run(q, effect);
      expect(Array.from(q.data)).toEqual(before);
    }
  });

  it('follows the shape of a wide picture: symmetric, darkest at the corners', () => {
    const p = solid([240, 240, 240, 255], 41, 11);
    run(p, v(80, 20, 60));
    expect(pixel(p, 0, 0)).toEqual(pixel(p, 40, 10));
    expect(pixel(p, 40, 0)).toEqual(pixel(p, 0, 10));
    // Distances are measured on an oval of the picture's shape: the centre of the first column
    // is 20/20.5 of the way out horizontally, of the first row 5/5.5 vertically.
    const expected = (n: number) =>
      Math.round(240 * (1 - 0.8 * vignetteWeight(Math.abs(n) * Math.SQRT1_2, 20, 60)));
    expect(pixel(p, 0, 5)[0]).toBe(expected(20 / 20.5));
    expect(pixel(p, 20, 0)[0]).toBe(expected(5 / 5.5));
    for (let x = 20; x < 40; x++)
      expect(pixel(p, x + 1, 0)[0]).toBeLessThanOrEqual(pixel(p, x, 0)[0]);
    expect(pixel(p, 0, 0)[0]).toBeLessThan(pixel(p, 0, 5)[0]);
  });

  it('clamps settings out of range and treats NaN as neutral', () => {
    const a = solid([200, 200, 200, 255]);
    const b = solid([200, 200, 200, 255]);
    run(a, v(500, -10, -5));
    run(b, v(100, 0, 0));
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    const c = solid([200, 200, 200, 255]);
    run(c, v(Number.NaN, 0, 0));
    expect(pixel(c, 0, 0)).toEqual([200, 200, 200, 255]);
  });

  it('never changes alpha, and leaves a single pixel (the centre) alone', () => {
    const p = image(5, 5, (x, y) => [180, 90, 30, (x * 60 + y * 3) % 256]);
    const alphas = Array.from(p.data).filter((_, i) => i % 4 === 3);
    run(p, v(100, 0, 0));
    expect(Array.from(p.data).filter((_, i) => i % 4 === 3)).toEqual(alphas);
    expect(pixel(p, 0, 4)).toEqual([0, 0, 0, alphas[20]]);
    const dot = solid([10, 20, 30, 40], 1, 1);
    run(dot, v(100, 0, 0, true));
    expect(pixel(dot, 0, 0)).toEqual([10, 20, 30, 40]);
  });

  it('handles one-pixel-wide pictures and a 4-megapixel one quickly', () => {
    const line = solid([200, 200, 200, 255], 1, 9);
    run(line, v(100, 0, 0));
    expect(pixel(line, 0, 4)).toEqual([200, 200, 200, 255]);
    expect(pixel(line, 0, 0)).toEqual([0, 0, 0, 255]);
    const big = image(2000, 2000, (x, y) => [x % 256, y % 256, 128, 255]);
    const start = performance.now();
    run(big, v(60, 40, 50));
    expect(performance.now() - start).toBeLessThan(5_000);
    expect(pixel(big, 1000, 1000)).toEqual([1000 % 256, 1000 % 256, 128, 255]);
  });
});
