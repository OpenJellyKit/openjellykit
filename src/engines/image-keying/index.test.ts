import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  chromaDistance,
  chromaKey,
  detectBackground,
  dominantChannel,
  parseHexColor,
  rampAlpha,
  removeBackground,
  rgbDistance,
  toHexColor,
  type Rgb,
} from './index';

/** A picture from rows of characters, each mapped to an RGBA colour. */
function picture(rows: string[], palette: Record<string, [number, number, number, number]>) {
  const height = rows.length;
  const width = rows[0]!.length;
  const data = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, y) =>
    [...row].forEach((char, x) => data.set(palette[char]!, (y * width + x) * 4)),
  );
  return { data, width, height };
}

/** The alpha channel as rows of '.' (0), '#' (255) and '~' (between). */
function alphaMap(data: Uint8ClampedArray, width: number): string[] {
  const rows: string[] = [];
  for (let i = 0; i < data.length / 4; i += width) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const a = data[(i + x) * 4 + 3]!;
      row += a === 0 ? '.' : a === 255 ? '#' : '~';
    }
    rows.push(row);
  }
  return rows;
}

const GREEN: Rgb = { r: 0, g: 177, b: 64 };
const BLUE: Rgb = { r: 0, g: 71, b: 187 };

describe('colours', () => {
  it('parses and prints hex colours', () => {
    expect(parseHexColor('#00B140')).toEqual(GREEN);
    expect(parseHexColor('fff')).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseHexColor('  #0a0B0c ')).toEqual({ r: 10, g: 11, b: 12 });
    expect(toHexColor(GREEN)).toBe('#00b140');
    expect(toHexColor({ r: 0, g: 0, b: 0 })).toBe('#000000');
  });

  it('refuses what is not a hex colour, by name', () => {
    for (const bad of ['', '#12345', 'green', '#gggggg', '#ffff', '１２３']) {
      expect(() => parseHexColor(bad)).toThrow(ToolError);
    }
    expect(() => parseHexColor('green')).toThrow('“green” is not a colour. Use the form #rrggbb.');
  });

  it('measures RGB distance from 0 to 1', () => {
    expect(rgbDistance({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeCloseTo(1, 10);
    expect(rgbDistance(GREEN, GREEN)).toBe(0);
    expect(rgbDistance({ r: 255, g: 0, b: 0 }, { r: 0, g: 0, b: 0 })).toBeCloseTo(1 / Math.sqrt(3));
  });

  it('measures chroma distance, ignoring brightness of a grey', () => {
    expect(chromaDistance({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 })).toBeCloseTo(0, 10);
    // Pure green in BT.601: Cb = -0.331264, Cr = -0.418688.
    expect(chromaDistance({ r: 0, g: 255, b: 0 }, { r: 128, g: 128, b: 128 })).toBeCloseTo(
      Math.hypot(0.331264, 0.418688),
      6,
    );
  });

  it('finds the dominant channel of a key', () => {
    expect(dominantChannel(GREEN)).toBe(1);
    expect(dominantChannel(BLUE)).toBe(2);
    expect(dominantChannel({ r: 200, g: 10, b: 10 })).toBe(0);
    expect(dominantChannel({ r: 50, g: 50, b: 50 })).toBe(1);
  });

  it('ramps alpha between the tolerance and the band', () => {
    expect(rampAlpha(0.1, 0.2, 0.1)).toBe(0);
    expect(rampAlpha(0.2, 0.2, 0.1)).toBe(0);
    expect(rampAlpha(0.25, 0.2, 0.1)).toBeCloseTo(0.5);
    expect(rampAlpha(0.3, 0.2, 0.1)).toBeCloseTo(1, 12);
    expect(rampAlpha(0.31, 0.2, 0.1)).toBe(1);
    expect(rampAlpha(0.2000001, 0.2, 0)).toBe(1);
  });
});

describe('chromaKey', () => {
  const palette: Record<string, [number, number, number, number]> = {
    g: [0, 177, 64, 255], // the screen
    d: [0, 90, 30, 255], // the screen in shadow: darker, same hue
    s: [220, 170, 140, 255], // skin
    w: [255, 255, 255, 255],
    k: [0, 0, 0, 255],
    t: [10, 200, 10, 0], // already transparent
    e: [120, 200, 110, 255], // a green-tinted edge
  };

  it('removes the screen and its shadow and keeps skin, white and black', () => {
    const p = picture(['gdsg', 'gwkt'], palette);
    const stats = chromaKey(p.data, p.width, p.height, {
      key: GREEN,
      tolerance: 40,
      softness: 0,
      spill: 0,
    });
    expect(alphaMap(p.data, p.width)).toEqual(['..#.', '.##.']);
    expect(stats).toEqual({ cleared: 5, softened: 0, despilled: 0, total: 8 });
    expect([...p.data.subarray(8, 12)]).toEqual([220, 170, 140, 255]);
  });

  it('at zero tolerance removes only the exact chroma', () => {
    const p = picture(['gd'], palette);
    chromaKey(p.data, p.width, p.height, { key: GREEN, tolerance: 0, softness: 0, spill: 0 });
    expect(alphaMap(p.data, p.width)).toEqual(['.#']);
  });

  it('at full tolerance removes every colour near grey too', () => {
    const p = picture(['swk'], palette);
    chromaKey(p.data, p.width, p.height, { key: GREEN, tolerance: 100, softness: 0, spill: 0 });
    expect(alphaMap(p.data, p.width)).toEqual(['...']);
  });

  it('makes the softness band partly transparent', () => {
    const edge = chromaDistance({ r: 120, g: 200, b: 110 }, GREEN);
    // Tolerance just under the edge's distance, softness wide enough that it lands mid-band.
    const tolerance = ((edge - 0.02) / 0.5) * 100;
    const p = picture(['ge'], palette);
    const stats = chromaKey(p.data, p.width, p.height, {
      key: GREEN,
      tolerance,
      softness: 16, // 0.04 band
      spill: 0,
    });
    expect(p.data[3]).toBe(0);
    // Halfway through the band: 255 * 0.5, give or take the rounding of the float arithmetic.
    expect(Math.abs(p.data[7]! - 127.5)).toBeLessThanOrEqual(1);
    expect(stats.softened).toBe(1);
  });

  it('suppresses green spill in what stays, scaled by the amount', () => {
    const full = picture(['e'], palette);
    chromaKey(full.data, 1, 1, { key: GREEN, tolerance: 0, softness: 0, spill: 100 });
    // Green is pulled down to the mean of red and blue: (120 + 110) / 2 = 115.
    expect([...full.data]).toEqual([120, 115, 110, 255]);
    const half = picture(['e'], palette);
    const stats = chromaKey(half.data, 1, 1, { key: GREEN, tolerance: 0, softness: 0, spill: 50 });
    expect([...half.data]).toEqual([120, 158, 110, 255]); // 200 - 0.5 * 85 = 157.5
    expect(stats.despilled).toBe(1);
  });

  it('holds blue down for a blue screen and leaves pixels with no spill alone', () => {
    const p = picture(['bs'], { b: [100, 120, 220, 255], s: [220, 170, 140, 255] });
    chromaKey(p.data, 2, 1, { key: BLUE, tolerance: 0, softness: 0, spill: 100 });
    expect([...p.data]).toEqual([100, 120, 110, 255, 220, 170, 140, 255]);
  });

  it('removes a blue screen', () => {
    const p = picture(['bs'], { b: [0, 71, 187, 255], s: [220, 170, 140, 255] });
    chromaKey(p.data, 2, 1, { key: BLUE, tolerance: 20, softness: 0, spill: 0 });
    expect(alphaMap(p.data, 2)).toEqual(['.#']);
  });

  it('clamps out-of-range and non-finite options', () => {
    const p = picture(['gs'], palette);
    chromaKey(p.data, 2, 1, { key: GREEN, tolerance: -5, softness: Number.NaN, spill: 900 });
    expect(alphaMap(p.data, 2)).toEqual(['.#']);
  });

  it('refuses pixel data that does not match the size', () => {
    expect(() =>
      chromaKey(new Uint8ClampedArray(12), 2, 2, {
        key: GREEN,
        tolerance: 1,
        softness: 0,
        spill: 0,
      }),
    ).toThrow('The pixel data does not match the picture size.');
    expect(() =>
      chromaKey(new Uint8ClampedArray(0), 0, 0, {
        key: GREEN,
        tolerance: 1,
        softness: 0,
        spill: 0,
      }),
    ).toThrow('The picture has no pixels to work on.');
  });
});

describe('removeBackground', () => {
  const palette: Record<string, [number, number, number, number]> = {
    w: [255, 255, 255, 255],
    o: [250, 252, 248, 255], // off-white JPEG noise
    k: [0, 0, 0, 255],
    r: [200, 30, 30, 255],
    t: [0, 0, 0, 0],
  };
  // A black ring with white inside it, on a white page.
  const ring = ['wwwwww', 'wkkkkw', 'wkwwkw', 'wkkkkw', 'owwwwo'];

  it('in edges mode keeps white enclosed by the subject', () => {
    const p = picture(ring, palette);
    const stats = removeBackground(p.data, p.width, p.height, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 5,
      softness: 0,
    });
    expect(alphaMap(p.data, p.width)).toEqual(['......', '.####.', '.####.', '.####.', '......']);
    expect(stats.cleared).toBe(18);
  });

  it('in global mode removes enclosed white too', () => {
    const p = picture(ring, palette);
    removeBackground(p.data, p.width, p.height, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'global',
      tolerance: 5,
      softness: 0,
    });
    expect(alphaMap(p.data, p.width)).toEqual(['......', '.####.', '.#..#.', '.####.', '......']);
  });

  it('keeps off-white at zero tolerance', () => {
    const p = picture(['wo'], palette);
    removeBackground(p.data, 2, 1, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'global',
      tolerance: 0,
      softness: 0,
    });
    expect(alphaMap(p.data, 2)).toEqual(['.#']);
  });

  it('feathers pixels in the softness band and lets the fill pass through them', () => {
    // Grey 191 is 64 / 255 from white: with tolerance 40 % (0.2) and softness 40 % (0.1) its alpha
    // is 255 * (64 / 255 - 0.2) / 0.1 = 130.
    const p = picture(['gwgw'], { g: [191, 191, 191, 255], w: [255, 255, 255, 255] });
    const stats = removeBackground(p.data, 4, 1, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 40,
      softness: 40,
    });
    expect([p.data[3], p.data[7], p.data[11], p.data[15]]).toEqual([130, 0, 130, 0]);
    expect(stats).toMatchObject({ cleared: 2, softened: 2 });
  });

  it('treats already transparent pixels as background the fill can cross', () => {
    const p = picture(['tttr', 'twtr', 'tttr'], palette);
    removeBackground(p.data, 4, 3, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 5,
      softness: 0,
    });
    expect(alphaMap(p.data, 4)).toEqual(['...#', '...#', '...#']);
  });

  it('handles one-pixel-wide and one-pixel-tall pictures', () => {
    const tall = picture(['w', 'k', 'w'], palette);
    removeBackground(tall.data, 1, 3, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 5,
      softness: 0,
    });
    expect(alphaMap(tall.data, 1)).toEqual(['.', '#', '.']);
    const wide = picture(['wkw'], palette);
    removeBackground(wide.data, 3, 1, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 5,
      softness: 0,
    });
    expect(alphaMap(wide.data, 3)).toEqual(['.#.']);
  });

  it('fills a large picture in linear time without recursion', () => {
    const width = 2000;
    const height = 2000;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    // A one-pixel serpentine wall makes the fill take the longest possible path.
    for (let y = 2; y < height - 2; y += 4) {
      for (let x = 0; x < width - 2; x++)
        data.set([0, 0, 0], (y * width + x + ((y / 2) % 2 ? 2 : 0)) * 4);
    }
    const started = performance.now();
    const stats = removeBackground(data, width, height, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 1,
      softness: 0,
    });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(stats.cleared).toBeGreaterThan(width * height * 0.7);
  });

  it('handles softness band boundaries identically in global and edges modes', () => {
    // White key, tolerance 40 % (inner = 0.2 -> 51 grey steps), softness 40 % (band = 0.1 -> 25.5 steps; outer = 0.3 -> 76.5 steps).
    // Distances from white [255, 255, 255]:
    // - i: [204, 204, 204] -> 51 / 255 = 0.2 (exact inner boundary -> cleared)
    // - z: [203, 203, 203] with alpha=1 -> inside band, Math.round(1 * factor) === 0 (counted as cleared, not softened)
    // - m: [191, 191, 191] -> 64 / 255 = 0.25098... (mid-band -> alpha 130)
    // - o: [178, 178, 178] -> 77 / 255 > 0.3 (just past outer edge -> untouched 255, blocks edges fill)
    // - w: [255, 255, 255] behind wall `o`
    const pal: Record<string, [number, number, number, number]> = {
      i: [204, 204, 204, 255],
      z: [203, 203, 203, 1],
      m: [191, 191, 191, 255],
      o: [178, 178, 178, 255],
      w: [255, 255, 255, 255],
    };
    const globalPic = picture(['izmow'], pal);
    const globalStats = removeBackground(globalPic.data, 5, 1, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'global',
      tolerance: 40,
      softness: 40,
    });
    expect([
      globalPic.data[3],
      globalPic.data[7],
      globalPic.data[11],
      globalPic.data[15],
      globalPic.data[19],
    ]).toEqual([0, 0, 130, 255, 0]);
    expect(globalStats).toEqual({ cleared: 3, softened: 1, despilled: 0, total: 5 });

    // In edges mode, `o` (just outside softness band) on all 4 orthogonal sides walls off the
    // center `w`, while `i`, `m`, and `z` on the corners are processed identically to global mode.
    const edgesPic = picture(['iom', 'owo', 'zoo'], pal);
    const edgesStats = removeBackground(edgesPic.data, 3, 3, {
      color: { r: 255, g: 255, b: 255 },
      mode: 'edges',
      tolerance: 40,
      softness: 40,
    });
    // Center pixel (index 4) stays untouched at 255 because `o` does not join the fill.
    expect(edgesPic.data[4 * 4 + 3]).toBe(255);
    // Corner matches: i (idx 0 -> 0), m (idx 2 -> 130), z (idx 6 -> 0).
    expect(edgesPic.data[0 * 4 + 3]).toBe(0);
    expect(edgesPic.data[2 * 4 + 3]).toBe(130);
    expect(edgesPic.data[6 * 4 + 3]).toBe(0);
    expect(edgesStats).toEqual({ cleared: 2, softened: 1, despilled: 0, total: 9 });
  });

  it('matches reference rampAlpha across chromaKey and removeBackground softness bands', () => {
    const samples: Array<[number, number, number, number]> = [
      [0, 177, 64, 255],
      [20, 180, 70, 255],
      [80, 190, 95, 255],
      [120, 200, 110, 255],
      [150, 180, 140, 255],
      [200, 170, 150, 255],
      [120, 200, 110, 1],
    ];
    const chromaData = new Uint8ClampedArray(samples.flat());
    const tolerance = 25;
    const softness = 40;
    const cStats = chromaKey(chromaData, samples.length, 1, {
      key: GREEN,
      tolerance,
      softness,
      spill: 0,
    });
    const inner = (tolerance / 100) * 0.5;
    const band = (softness / 100) * 0.25;
    let cleared = 0;
    let softened = 0;
    samples.forEach(([r, g, b, a], idx) => {
      const factor = rampAlpha(chromaDistance({ r, g, b }, GREEN), inner, band);
      const expected = Math.round(a * factor);
      expect(chromaData[idx * 4 + 3]).toBe(expected);
      if (expected === 0) cleared++;
      else if (factor < 1) softened++;
    });
    expect(cStats).toEqual({ cleared, softened, despilled: 0, total: samples.length });
  });
});

describe('detectBackground', () => {
  it('finds the most common border colour, averaged over its group', () => {
    const p = picture(['wwwwr', 'wkkkw', 'owwwk'], {
      w: [255, 255, 255, 255],
      o: [250, 250, 250, 255],
      k: [0, 0, 0, 255],
      r: [200, 30, 30, 255],
    });
    // Border: 9 white, 1 off-white (same 5-bit group), 1 red, 1 black.
    const found = detectBackground(p.data, p.width, p.height);
    expect(found).toEqual({ r: 255, g: 255, b: 255 });
    const q = picture(['oow', 'oko', 'ooo'], {
      w: [255, 255, 255, 255],
      o: [250, 250, 250, 255],
      k: [0, 0, 0, 255],
    });
    // Seven 250s and one 255 share a group: (7 * 250 + 255) / 8 = 250.6.
    expect(detectBackground(q.data, 3, 3)).toEqual({ r: 251, g: 251, b: 251 });
  });

  it('ignores transparent border pixels and refuses an all-transparent border', () => {
    const p = picture(['ttr', 'tkt'], {
      t: [255, 255, 255, 0],
      r: [200, 30, 30, 255],
      k: [0, 0, 0, 255],
    });
    // Red and black tie on one pixel each; the first found (top and bottom rows are read
    // column by column) wins.
    expect(detectBackground(p.data, 3, 2)).toEqual({ r: 0, g: 0, b: 0 });
    const empty = picture(['tt', 'tt'], { t: [1, 2, 3, 0] });
    expect(() => detectBackground(empty.data, 2, 2)).toThrow(
      'The edges of this picture are already transparent, so there is no background colour to find.',
    );
  });
});
