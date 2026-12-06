import { describe, expect, it } from 'vitest';
import type { Pixels } from '@/engines/pixel-effects';
import { ToolError } from '@/lib/errors';
import {
  applyLut,
  buildLut,
  channelTables,
  describeLut,
  isCubeFile,
  LOOK_SIZE,
  LOOKS,
  lookLut,
  parseCube,
  sortInputs,
  type Triple,
} from './logic';

/** A .cube body for a size-n 3D LUT of `grade`, red fastest, as the format orders it. */
function cubeText(
  n: number,
  grade: (r: number, g: number, b: number) => Triple,
  head = '',
): string {
  const rows: string[] = [];
  for (let b = 0; b < n; b++) {
    for (let g = 0; g < n; g++) {
      for (let r = 0; r < n; r++) {
        rows.push(
          grade(r / (n - 1), g / (n - 1), b / (n - 1))
            .map((v) => v.toFixed(6))
            .join(' '),
        );
      }
    }
  }
  return `${head}LUT_3D_SIZE ${n}\n${rows.join('\n')}\n`;
}

function image(...rgba: number[][]): Pixels {
  return { data: new Uint8ClampedArray(rgba.flat()), width: rgba.length, height: 1 };
}

function px(pixels: Pixels, index: number): number[] {
  return Array.from(pixels.data.subarray(index * 4, index * 4 + 4));
}

const identity = (r: number, g: number, b: number): Triple => [r, g, b];

describe('parseCube', () => {
  it('reads a title, comments, blank lines and CRLF endings', () => {
    const text = `# made by hand\r\nTITLE "Test look"\r\n\r\n${cubeText(2, identity).replace(/\n/g, '\r\n')}`;
    const lut = parseCube(text);
    expect(lut.title).toBe('Test look');
    expect(lut.size3d).toBe(2);
    expect(lut.table3d).toHaveLength(24);
    expect(lut.table1d).toBeNull();
  });

  it('orders the rows with red changing fastest', () => {
    const lut = parseCube(cubeText(2, identity));
    // Second row is (1, 0, 0), fifth is (0, 0, 1).
    expect(Array.from(lut.table3d?.subarray(3, 6) ?? [])).toEqual([1, 0, 0]);
    expect(Array.from(lut.table3d?.subarray(12, 15) ?? [])).toEqual([0, 0, 1]);
  });

  it('reads DOMAIN_MIN and DOMAIN_MAX, and Resolve input ranges', () => {
    const adobe = parseCube(cubeText(2, identity, 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n'));
    expect(adobe.domain3d).toEqual({ min: [0, 0, 0], max: [2, 2, 2] });
    const resolve = parseCube(cubeText(2, identity, 'LUT_3D_INPUT_RANGE -0.5 1.5\n'));
    expect(resolve.domain3d).toEqual({ min: [-0.5, -0.5, -0.5], max: [1.5, 1.5, 1.5] });
  });

  it('reads a 1D LUT, and a 1D shaper ahead of a 3D table', () => {
    const oneD = parseCube('LUT_1D_SIZE 3\n0 0 0\n0.25 0.5 0.75\n1 1 1\n');
    expect(oneD.size1d).toBe(3);
    expect(oneD.table3d).toBeNull();
    const both = parseCube(`LUT_1D_SIZE 2\n0 0 0\n1 1 1\n${cubeText(2, identity)}`);
    expect(both.table1d).toHaveLength(6);
    expect(both.table3d).toHaveLength(24);
  });

  it('skips keywords other programs add, and accepts exponents and signs', () => {
    const lut = parseCube(
      `LUT_IN_VIDEO_RANGE\nLUT_3D_SIZE 2\n${Array.from({ length: 8 }, () => '+1e-1 -0 .5').join('\n')}`,
    );
    expect(lut.table3d?.[0]).toBeCloseTo(0.1, 6);
    expect(lut.table3d?.[2]).toBeCloseTo(0.5, 6);
  });

  it('names the line of a row that is not three numbers', () => {
    const text = 'LUT_3D_SIZE 2\n0 0 0\n0 0\n';
    expect(() => parseCube(text)).toThrow(
      'Line 3 of the .cube file should hold three numbers and does not.',
    );
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 abc\n')).toThrow(/Line 2/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0x10\n')).toThrow(/Line 2/);
  });

  it('refuses a number too large to hold, rather than grading to black', () => {
    expect(() => parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN -1e999 0 0\n')).toThrow(
      'Line 2 of the .cube file should hold three numbers and does not.',
    );
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 1e400\n')).toThrow(/Line 2/);
  });

  it('says an input range line needs two numbers, not three', () => {
    expect(() => parseCube('LUT_3D_SIZE 2\nLUT_3D_INPUT_RANGE 0 1 2\n')).toThrow(
      'Line 2 of the .cube file should hold two numbers and does not.',
    );
    expect(() => parseCube('LUT_3D_SIZE 2\nDOMAIN_MIN 0 0\n')).toThrow(
      'Line 2 of the .cube file should hold three numbers and does not.',
    );
  });

  it('refuses a file with no size, a size out of range, or the wrong number of rows', () => {
    expect(() => parseCube('')).toThrow(
      'This .cube file has no LUT_3D_SIZE or LUT_1D_SIZE line, so it is not a LUT.',
    );
    expect(() => parseCube('# only a comment\n0 0 0\n')).toThrow(/no LUT_3D_SIZE/);
    expect(() => parseCube('LUT_3D_SIZE 129\n')).toThrow(/Line 1 .* 2 to 128 points a side/);
    expect(() => parseCube('LUT_3D_SIZE 1\n0 0 0\n')).toThrow(/Line 1/);
    expect(() => parseCube('LUT_3D_SIZE 2.5\n')).toThrow(/Line 1/);
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0\n')).toThrow(
      'The .cube file promises 8 rows of colors but holds 1. It may be cut short or damaged.',
    );
  });

  it('refuses an input range whose minimum is not below its maximum', () => {
    expect(() => parseCube(cubeText(2, identity, 'DOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 0 1\n'))).toThrow(
      'Line 2 of the .cube file sets an input range whose minimum is not below its maximum.',
    );
  });

  it('is not fooled by a title in another script or an emoji', () => {
    const lut = parseCube(cubeText(2, identity, 'TITLE "Лето 🌅 夏"\n'));
    expect(lut.title).toBe('Лето 🌅 夏');
  });

  it('reads a full 64-point cube (262,144 rows)', () => {
    const lut = parseCube(cubeText(64, identity));
    expect(lut.size3d).toBe(64);
    expect(lut.table3d).toHaveLength(64 ** 3 * 3);
  });
});

describe('applyLut', () => {
  it('leaves every colour as it was through an identity LUT', () => {
    const lut = parseCube(cubeText(17, identity));
    const values = [0, 1, 37, 127, 128, 200, 254, 255];
    const pixels = image(...values.map((v, i) => [v, values[(i + 3) % 8] ?? 0, 255 - v, 77]));
    const before = Array.from(pixels.data);
    applyLut(pixels, lut, 100);
    expect(Array.from(pixels.data)).toEqual(before);
  });

  it('inverts exactly through a two-point inverting LUT', () => {
    const lut = parseCube(cubeText(2, (r, g, b) => [1 - r, 1 - g, 1 - b]));
    const pixels = image([0, 128, 255, 255], [10, 20, 30, 0]);
    applyLut(pixels, lut, 100);
    expect(px(pixels, 0)).toEqual([255, 127, 0, 255]);
    expect(px(pixels, 1)).toEqual([245, 235, 225, 0]);
  });

  it('interpolates trilinearly: a product of the channels is reproduced exactly', () => {
    // r × g × b is multilinear, so trilinear interpolation of a 2-point table is exact.
    const lut = parseCube(cubeText(2, (r, g, b) => [r * g * b, r * g, g * b]));
    const pixels = image([128, 64, 200, 255]);
    applyLut(pixels, lut, 100);
    const [r, g, b] = [128 / 255, 64 / 255, 200 / 255];
    expect(px(pixels, 0)).toEqual([
      Math.round(r * g * b * 255),
      Math.round(r * g * 255),
      Math.round(g * b * 255),
      255,
    ]);
  });

  it('maps pure red to the red corner, not the blue one', () => {
    const lut = parseCube(cubeText(2, (r, g, b) => [r, g * 0.5, b * 0.25]));
    const pixels = image([255, 0, 0, 255], [0, 0, 255, 255]);
    applyLut(pixels, lut, 100);
    expect(px(pixels, 0)).toEqual([255, 0, 0, 255]);
    expect(px(pixels, 1)).toEqual([0, 0, 64, 255]);
  });

  it('honours the domain: a 0 to 2 range halves an identity table', () => {
    const lut = parseCube(cubeText(2, identity, 'DOMAIN_MAX 2 2 2\n'));
    const pixels = image([200, 100, 0, 255]);
    applyLut(pixels, lut, 100);
    expect(px(pixels, 0)).toEqual([100, 50, 0, 255]);
  });

  it('applies a 1D LUT per channel with linear interpolation', () => {
    const lut = parseCube('LUT_1D_SIZE 3\n0 1 0\n0.25 0.5 0.75\n1 0 1\n');
    const pixels = image([0, 0, 255, 255], [255, 255, 0, 255]);
    applyLut(pixels, lut, 100);
    // Red follows 0 → 0.25 → 1, green 1 → 0.5 → 0, blue 0 → 0.75 → 1.
    expect(px(pixels, 0)).toEqual([0, 255, 255, 255]);
    expect(px(pixels, 1)).toEqual([255, 0, 0, 255]);
    const mid = image([129, 129, 129, 255]);
    applyLut(mid, lut, 100);
    // 129/255 is just past the middle entry: red 0.25 + 0.75 × 0.0118, and so on.
    expect(px(mid, 0)).toEqual([66, 126, 192, 255]);
  });

  it('mixes with the original by intensity, and changes nothing at 0', () => {
    const lut = parseCube(cubeText(2, (r, g, b) => [1 - r, 1 - g, 1 - b]));
    const half = image([0, 255, 255, 255]);
    applyLut(half, lut, 50);
    expect(px(half, 0)).toEqual([128, 128, 128, 255]);
    const none = image([0, 100, 255, 255]);
    applyLut(none, lut, 0);
    expect(px(none, 0)).toEqual([0, 100, 255, 255]);
    const clamped = image([0, 255, 255, 255]);
    applyLut(clamped, lut, 400);
    expect(px(clamped, 0)).toEqual([255, 0, 0, 255]);
  });

  it('clamps table values outside 0 to 1', () => {
    const lut = parseCube(cubeText(2, (r) => [r * 3 - 1, -0.5, 1.5]));
    const pixels = image([128, 0, 0, 255]);
    applyLut(pixels, lut, 100);
    // -1 + 3 × 128/255 = 0.506 in range; green below 0 and blue above 1 are clamped.
    expect(px(pixels, 0)).toEqual([129, 0, 255, 255]);
  });

  it('reports progress up to 1', () => {
    const lut = lookLut('warm');
    const width = 50;
    const height = 300;
    const pixels = { data: new Uint8ClampedArray(width * height * 4), width, height };
    const seen: number[] = [];
    applyLut(pixels, lut, 100, (fraction) => seen.push(fraction));
    expect(seen.at(-1)).toBe(1);
    expect(seen.length).toBeGreaterThan(50);
  });
});

describe('built-in looks', () => {
  it('each look keeps channels in range and changes a mid-tone', () => {
    for (const name of Object.keys(LOOKS) as (keyof typeof LOOKS)[]) {
      const lut = lookLut(name);
      expect(lut.size3d).toBe(LOOK_SIZE);
      expect(Array.from(lut.table3d ?? []).every((v) => v >= 0 && v <= 1)).toBe(true);
      const pixels = image([150, 120, 100, 255]);
      applyLut(pixels, lut, 100);
      expect(px(pixels, 0)).not.toEqual([150, 120, 100, 255]);
    }
  });

  it('warm adds red and takes blue; cool the reverse', () => {
    const warm = image([128, 128, 128, 255]);
    applyLut(warm, lookLut('warm'), 100);
    const [wr = 0, , wb = 0] = px(warm, 0);
    expect(wr).toBeGreaterThan(wb);
    const cool = image([128, 128, 128, 255]);
    applyLut(cool, lookLut('cool'), 100);
    const [cr = 0, , cb = 0] = px(cool, 0);
    expect(cb).toBeGreaterThan(cr);
  });

  it('faded film lifts black', () => {
    const pixels = image([0, 0, 0, 255]);
    applyLut(pixels, lookLut('faded'), 100);
    expect(px(pixels, 0)[1]).toBeGreaterThan(10);
  });

  it('buildLut of the identity reproduces its input', () => {
    const tables = channelTables(buildLut(5, identity));
    expect(tables[0][255]).toBe(4);
    expect(tables[1][0]).toBe(0);
  });
});

describe('inputs', () => {
  const file = (name: string, type = '') => ({ name, type });

  it('recognises a .cube file by name or type', () => {
    expect(isCubeFile(file('Film Look.CUBE'))).toBe(true);
    expect(isCubeFile(file('look', 'text/x-cube-lut'))).toBe(true);
    expect(isCubeFile(file('cube.png', 'image/png'))).toBe(false);
  });

  it('splits photos from one LUT', () => {
    const result = sortInputs([file('a.jpg'), file('look.cube'), file('b.png')]);
    expect(result.images.map((f) => f.name)).toEqual(['a.jpg', 'b.png']);
    expect(result.cube?.name).toBe('look.cube');
    expect(sortInputs([file('a.jpg')]).cube).toBeNull();
  });

  it('refuses two LUTs, or a LUT with no photo', () => {
    expect(() => sortInputs([file('a.jpg'), file('x.cube'), file('y.cube')])).toThrow(ToolError);
    expect(() => sortInputs([file('x.cube')])).toThrow(
      'Add at least one photo to grade: a .cube file on its own has nothing to change.',
    );
  });

  it('describes a LUT by its size', () => {
    expect(describeLut(parseCube(cubeText(2, identity)))).toBe('2 × 2 × 2 LUT');
    expect(describeLut(parseCube('LUT_1D_SIZE 2\n0 0 0\n1 1 1\n'))).toBe('1D LUT, 2 entries');
  });
});
