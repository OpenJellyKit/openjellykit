import { describe, expect, it } from 'vitest';
import type { Pixels, Rgb } from '@/engines/pixel-effects';
import { defaultValues } from '@/lib/fields';
import {
  dither,
  ditherImage,
  enlarge,
  orderedSpread,
  PALETTES,
  parsePalette,
  resolvePalette,
  shrink,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const base: Options = defaultValues(fields);

function flat(width: number, height: number, rgba: [number, number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i);
  return { width, height, data };
}

function colorsOf(p: Pixels): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < p.data.length; i += 4)
    if (p.data[i + 3]) set.add(`${p.data[i]},${p.data[i + 1]},${p.data[i + 2]}`);
  return set;
}

function whiteShare(p: Pixels): number {
  let white = 0;
  for (let i = 0; i < p.data.length; i += 4) if (p.data[i] === 255) white++;
  return white / (p.data.length / 4);
}

describe('parsePalette', () => {
  it('reads long and short hex codes in any separator', () => {
    expect(parsePalette('#fff, 000;#1A2b3C\n0f0f0f')).toEqual([
      [255, 255, 255],
      [0, 0, 0],
      [26, 43, 60],
      [15, 15, 15],
    ]);
  });
  it('drops repeats', () => {
    expect(parsePalette('#000 #000000 #fff')).toHaveLength(2);
  });
  it('names the word that is not a colour, Unicode included', () => {
    expect(() => parsePalette('#000 red')).toThrow(s.notAColor('red'));
    expect(() => parsePalette('#000 🎨')).toThrow(s.notAColor('🎨'));
    expect(() => parsePalette('#12345')).toThrow(s.notAColor('#12345'));
  });
  it('needs 2 to 32 colours', () => {
    expect(() => parsePalette('')).toThrow(s.tooFewColors);
    expect(() => parsePalette('   ')).toThrow(s.tooFewColors);
    expect(() => parsePalette('#abc #abc')).toThrow(s.tooFewColors);
    const many = Array.from({ length: 33 }, (_, i) => `#${(i * 7).toString(16).padStart(6, '0')}`);
    expect(() => parsePalette(many.join(' '))).toThrow(s.tooManyColors(32));
    expect(parsePalette(many.slice(0, 32).join(' '))).toHaveLength(32);
  });
});

describe('orderedSpread', () => {
  it('is the full range for black and white and the step for even greys', () => {
    expect(orderedSpread(PALETTES.mono)).toBeCloseTo(255, 6);
    expect(orderedSpread(PALETTES.gray4)).toBeCloseTo(85, 6);
    expect(orderedSpread([[0, 0, 0]])).toBe(0);
  });
});

describe('dither', () => {
  it('ordered: mid-grey lights exactly half of every 8 × 8 tile', () => {
    const out = dither(flat(16, 16, [128, 128, 128, 255]), PALETTES.mono, 'ordered');
    expect(whiteShare(out)).toBe(0.5);
    // The 8 × 8 Bayer pattern repeats.
    expect(Array.from(out.data.subarray(0, 32))).toEqual(
      Array.from(out.data.subarray(8 * 4 * 16, 8 * 4 * 16 + 32)),
    );
  });

  it('keeps a picture already in the palette unchanged, for every method', () => {
    const pixels = flat(10, 10, [85, 85, 85, 255]);
    for (const method of ['floyd-steinberg', 'atkinson', 'ordered'] as const) {
      expect(dither(pixels, PALETTES.gray4, method).data).toEqual(pixels.data);
    }
  });

  it('Floyd–Steinberg keeps the average brightness of a grey', () => {
    for (const level of [32, 128, 200]) {
      const out = dither(
        flat(200, 200, [level, level, level, 255]),
        PALETTES.mono,
        'floyd-steinberg',
      );
      expect(whiteShare(out)).toBeCloseTo(level / 255, 2);
    }
  });

  it('Atkinson drops some error, so it leans to more contrast but stays near', () => {
    const out = dither(flat(200, 200, [64, 64, 64, 255]), PALETTES.mono, 'atkinson');
    const share = whiteShare(out);
    expect(share).toBeGreaterThan(0.1);
    expect(share).toBeLessThan(64 / 255);
  });

  it('uses only palette colours', () => {
    const gradient: Pixels = { width: 256, height: 4, data: new Uint8ClampedArray(256 * 16) };
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 256; x++)
        gradient.data.set([x, 255 - x, (x * 3) & 255, 255], (y * 256 + x) * 4);
    for (const method of ['floyd-steinberg', 'atkinson', 'ordered'] as const) {
      const out = dither(gradient, PALETTES.rgb8, method);
      const allowed = new Set(PALETTES.rgb8.map((c) => c.join()));
      for (const c of colorsOf(out)) expect(allowed.has(c)).toBe(true);
    }
  });

  it('keeps alpha and passes nothing through invisible pixels', () => {
    const pixels = flat(4, 1, [200, 10, 10, 0]);
    pixels.data.set([128, 128, 128, 77], 4);
    const out = dither(pixels, PALETTES.mono, 'floyd-steinberg');
    expect(Array.from(out.data.subarray(0, 4))).toEqual([0, 0, 0, 0]);
    expect(out.data[7]).toBe(77);
  });

  it('handles empty pictures and single pixels', () => {
    expect(
      dither({ width: 0, height: 0, data: new Uint8ClampedArray(0) }, PALETTES.mono, 'atkinson')
        .data,
    ).toHaveLength(0);
    expect(
      Array.from(dither(flat(1, 1, [250, 250, 250, 255]), PALETTES.mono, 'atkinson').data),
    ).toEqual([255, 255, 255, 255]);
  });

  it('reports progress and finishes a megapixel promptly', () => {
    const seen: number[] = [];
    const out = dither(
      flat(1000, 1000, [90, 140, 200, 255]),
      PALETTES.green4,
      'floyd-steinberg',
      (f) => seen.push(f),
    );
    expect(out.data).toHaveLength(4_000_000);
    expect(seen.length).toBeGreaterThan(10);
    expect(Math.max(...seen)).toBeLessThan(1);
  });
});

describe('shrink and enlarge', () => {
  it('averages blocks, weighting by alpha, and partial edge blocks', () => {
    const p: Pixels = {
      width: 3,
      height: 1,
      data: Uint8ClampedArray.from([0, 0, 0, 255, 100, 100, 100, 255, 50, 0, 0, 255]),
    };
    const small = shrink(p, 2);
    expect(small.width).toBe(2);
    expect(Array.from(small.data)).toEqual([50, 50, 50, 255, 50, 0, 0, 255]);
    const ghost: Pixels = {
      width: 2,
      height: 1,
      data: Uint8ClampedArray.from([255, 0, 0, 0, 0, 0, 255, 255]),
    };
    expect(Array.from(shrink(ghost, 2).data)).toEqual([0, 0, 255, 128]);
  });
  it('enlarges back to the exact size', () => {
    const small: Pixels = {
      width: 2,
      height: 1,
      data: Uint8ClampedArray.from([1, 2, 3, 4, 5, 6, 7, 8]),
    };
    const big = enlarge(small, 2, 3, 2);
    expect(big.width).toBe(3);
    expect(Array.from(big.data.subarray(0, 12))).toEqual([1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(Array.from(big.data.subarray(12))).toEqual([1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
});

describe('ditherImage', () => {
  it('uses the chosen fixed palette', () => {
    const out = ditherImage(flat(20, 20, [120, 200, 90, 255]), { ...base, palette: 'green4' });
    const allowed = new Set(PALETTES.green4.map((c) => c.join()));
    for (const c of colorsOf(out)) expect(allowed.has(c)).toBe(true);
  });

  it('picks an adaptive palette from the picture', () => {
    const p = flat(10, 10, [220, 30, 30, 255]);
    for (let i = 0; i < 200; i += 4) p.data.set([20, 40, 230, 255], i);
    const palette = resolvePalette({ ...base, palette: 'adaptive', colors: 4 }, p);
    const keys = palette.map((c: Rgb) => c.join());
    expect(keys).toContain('220,30,30');
    expect(keys).toContain('20,40,230');
    expect(ditherImage(p, { ...base, palette: 'adaptive', colors: 4 }).data).toEqual(p.data);
  });

  it('gives a one-colour picture a second colour to dither against', () => {
    const palette = resolvePalette({ ...base, palette: 'adaptive' }, flat(4, 4, [0, 0, 0, 255]));
    expect(palette).toEqual([
      [0, 0, 0],
      [255, 255, 255],
    ]);
  });

  it('uses a custom palette and reports a bad one', () => {
    const out = ditherImage(flat(8, 8, [128, 0, 0, 255]), {
      ...base,
      palette: 'custom',
      custom: '#000 #f00',
    });
    expect(colorsOf(out)).toEqual(new Set(['0,0,0', '255,0,0']));
    expect(() =>
      ditherImage(flat(2, 2, [0, 0, 0, 255]), { ...base, palette: 'custom', custom: 'nope' }),
    ).toThrow(s.notAColor('nope'));
  });

  it('dithers in blocks when the pixel size is above 1', () => {
    const out = ditherImage(flat(9, 9, [128, 128, 128, 255]), {
      ...base,
      pixelSize: 3,
      method: 'ordered',
    });
    expect(out.width).toBe(9);
    // Every 3 × 3 block is one colour.
    for (let by = 0; by < 3; by++)
      for (let bx = 0; bx < 3; bx++) {
        const first = out.data[(by * 3 * 9 + bx * 3) * 4];
        for (let y = 0; y < 3; y++)
          for (let x = 0; x < 3; x++)
            expect(out.data[((by * 3 + y) * 9 + bx * 3 + x) * 4]).toBe(first);
      }
  });
});
