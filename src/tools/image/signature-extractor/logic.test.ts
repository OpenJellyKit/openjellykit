import { describe, expect, it } from 'vitest';
import {
  extractSignature,
  inkAlpha,
  outputName,
  removeSpecks,
  speckSize,
  thresholdFraction,
  WORK_SIDE,
  workingSize,
  type ExtractOptions,
} from './logic';

const DEFAULTS: ExtractOptions = {
  sensitivity: 60,
  ink: 'original',
  color: '#1b2a80',
  despeckle: true,
  trim: true,
  padding: 0,
};

type Paint = (x: number, y: number) => [number, number, number, number] | null;

/** A paper-colored RGBA picture, with `paint` overriding pixels. */
function picture(
  width: number,
  height: number,
  paint: Paint,
  paper: (x: number, y: number) => number = () => 240,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const value = paper(x, y);
      data.set(paint(x, y) ?? [value, value, value - 10, 255], at);
    }
  }
  return data;
}

/** A dark-blue bar 40 × 6 at (30, 47), like a pen stroke. */
const stroke: Paint = (x, y) => (x >= 30 && x < 70 && y >= 47 && y < 53 ? [20, 30, 90, 255] : null);

function pixelAt(result: { data: Uint8ClampedArray; width: number }, x: number, y: number) {
  const at = (y * result.width + x) * 4;
  return [...result.data.subarray(at, at + 4)];
}

describe('workingSize', () => {
  it('keeps small pictures and shrinks large ones to the working side', () => {
    expect(workingSize(1200, 800)).toEqual({ width: 1200, height: 800 });
    expect(workingSize(8000, 6000)).toEqual({ width: WORK_SIDE, height: 2700 });
    expect(workingSize(0, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('thresholdFraction', () => {
  it('maps sensitivity to a threshold, lower for higher sensitivity', () => {
    expect(thresholdFraction(100)).toBeCloseTo(0.05, 10);
    expect(thresholdFraction(50)).toBeCloseTo(0.2, 10);
    expect(thresholdFraction(1)).toBeCloseTo(0.347, 10);
    expect(thresholdFraction(-20)).toBe(thresholdFraction(1));
    expect(thresholdFraction(500)).toBe(thresholdFraction(100));
  });
});

describe('extractSignature', () => {
  it('keeps the stroke, drops the paper and trims to the ink', () => {
    const result = extractSignature(picture(100, 100, stroke), 100, 100, DEFAULTS);
    expect(result.width).toBe(40);
    expect(result.height).toBe(6);
    expect(result.inkPixels).toBe(240);
    expect(pixelAt(result, 0, 0)).toEqual([20, 30, 90, 255]);
    expect(pixelAt(result, 39, 5)).toEqual([20, 30, 90, 255]);
  });

  it('adds transparent padding around the trimmed ink', () => {
    const result = extractSignature(picture(100, 100, stroke), 100, 100, {
      ...DEFAULTS,
      padding: 10,
    });
    expect([result.width, result.height]).toEqual([60, 26]);
    expect(pixelAt(result, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(result, 10, 10)[3]).toBe(255);
  });

  it('keeps the full canvas when not trimming, with transparent paper', () => {
    const result = extractSignature(picture(100, 100, stroke), 100, 100, {
      ...DEFAULTS,
      trim: false,
      padding: 50,
    });
    expect([result.width, result.height]).toEqual([100, 100]);
    expect(pixelAt(result, 5, 5)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(result, 30, 47)[3]).toBe(255);
  });

  it('recolors the ink black, blue or a custom color', () => {
    const data = picture(100, 100, stroke);
    const black = extractSignature(data, 100, 100, { ...DEFAULTS, ink: 'black' });
    expect(pixelAt(black, 1, 1)).toEqual([0, 0, 0, 255]);
    const blue = extractSignature(data, 100, 100, { ...DEFAULTS, ink: 'blue' });
    expect(pixelAt(blue, 1, 1)).toEqual([0x1d, 0x3a, 0x9a, 255]);
    const custom = extractSignature(data, 100, 100, {
      ...DEFAULTS,
      ink: 'custom',
      color: '#AA0011',
    });
    expect(pixelAt(custom, 1, 1)).toEqual([0xaa, 0x00, 0x11, 255]);
    const bad = extractSignature(data, 100, 100, { ...DEFAULTS, ink: 'custom', color: 'nope' });
    expect(pixelAt(bad, 1, 1)).toEqual([0, 0, 0, 255]);
  });

  it('copes with a shadow across the paper that is darker than the ink-free threshold elsewhere', () => {
    // Paper fades from 245 on the left to 110 on the right: a single global level set between
    // paper and ink would turn the right side into ink. The stroke is dark everywhere.
    const shade = (x: number) => Math.round(245 - (135 * x) / 199);
    const data = picture(
      200,
      100,
      (x, y) => (y >= 48 && y < 52 && x >= 20 && x < 180 ? [15, 15, 15, 255] : null),
      shade,
    );
    const result = extractSignature(data, 200, 100, { ...DEFAULTS, despeckle: false });
    expect([result.width, result.height]).toEqual([160, 4]);
    expect(result.inkPixels).toBe(640);
  });

  it('treats transparent pixels as paper', () => {
    const data = picture(60, 60, (x, y) =>
      x >= 20 && x < 40 && y >= 28 && y < 32 ? [0, 0, 0, 255] : [0, 0, 0, 0],
    );
    const result = extractSignature(data, 60, 60, DEFAULTS);
    expect([result.width, result.height]).toEqual([20, 4]);
  });

  it('says so when there is no ink', () => {
    expect(() =>
      extractSignature(
        picture(80, 80, () => null),
        80,
        80,
        DEFAULTS,
      ),
    ).toThrow(
      'No ink was found. Photograph the signature on plain light paper, close up and evenly lit, or raise the sensitivity.',
    );
    expect(() => extractSignature(new Uint8ClampedArray(4), 1, 1, DEFAULTS)).toThrow(/No ink/);
  });

  it('removes dust specks but keeps them when asked', () => {
    const dusty: Paint = (x, y) => stroke(x, y) ?? (x === 5 && y === 5 ? [30, 30, 30, 255] : null);
    const clean = extractSignature(picture(100, 100, dusty), 100, 100, DEFAULTS);
    expect([clean.width, clean.height]).toEqual([40, 6]);
    const raw = extractSignature(picture(100, 100, dusty), 100, 100, {
      ...DEFAULTS,
      despeckle: false,
    });
    expect([raw.width, raw.height]).toEqual([65, 48]);
  });

  it('softens edges: a mid-grey pixel is partly transparent', () => {
    const data = picture(60, 60, (x, y) =>
      y === 30 && x >= 10 && x < 50 ? [175, 175, 175, 255] : null,
    );
    const result = extractSignature(data, 60, 60, { ...DEFAULTS, despeckle: false });
    const alpha = pixelAt(result, 5, 0)[3]!;
    expect(alpha).toBeGreaterThan(0);
    expect(alpha).toBeLessThan(255);
  });

  it('handles a 3600 × 2400 picture in reasonable time', () => {
    const width = 3600;
    const height = 2400;
    const data = picture(width, height, (x, y) =>
      y >= 1100 && y < 1110 && x >= 400 && x < 3200 ? [10, 10, 40, 255] : null,
    );
    const started = performance.now();
    const result = extractSignature(data, width, height, DEFAULTS);
    expect(performance.now() - started).toBeLessThan(8000);
    expect([result.width, result.height]).toEqual([2800, 10]);
  }, 20_000);
});

describe('removeSpecks', () => {
  it('clears patches under the size and keeps those at it, counting diagonal neighbours', () => {
    const width = 6;
    // A diagonal pair (size 2) and a row of three (size 3).
    const alpha = new Uint8Array([9, 0, 0, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9]);
    removeSpecks(alpha, width, 3, 3);
    expect([...alpha]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9]);
  });

  it('scales the speck size with the picture', () => {
    expect(speckSize(100, 100)).toBe(4);
    expect(speckSize(3600, 2400)).toBe(35);
  });
});

describe('inkAlpha', () => {
  it('finds nothing on flat paper of any shade', () => {
    for (const shade of [0, 128, 255]) {
      const light = new Uint8Array(50 * 50).fill(shade);
      expect(inkAlpha(light, 50, 50, 100).some(Boolean)).toBe(false);
    }
  });
});

describe('outputName', () => {
  it('adds -signature.png to the stem', () => {
    expect(outputName('Scan 03.JPG')).toBe('Scan 03-signature.png');
    expect(outputName('名前.heic')).toBe('名前-signature.png');
    expect(outputName('   ')).toBe('signature.png');
  });
});

describe('hostile and boundary input', () => {
  it('copes with a one-pixel picture', () => {
    const white = new Uint8ClampedArray([255, 255, 255, 255]);
    expect(() => extractSignature(white, 1, 1, DEFAULTS)).toThrow();
  });

  it('copes with a one-pixel-tall strip of ink and paper', () => {
    const data = picture(200, 1, (x) => (x >= 90 && x < 110 ? [0, 0, 0, 255] : null));
    const result = extractSignature(data, 200, 1, { ...DEFAULTS, despeckle: false });
    expect(result.height).toBe(1);
    expect(result.width).toBe(20);
  });

  it('clamps padding to 200 pixels', () => {
    const result = extractSignature(picture(100, 100, stroke), 100, 100, {
      ...DEFAULTS,
      padding: 10_000,
    });
    expect(result.width).toBe(40 + 400);
  });

  it('falls back to black for a malformed custom color', () => {
    const result = extractSignature(picture(100, 100, stroke), 100, 100, {
      ...DEFAULTS,
      ink: 'custom',
      color: 'red',
    });
    expect(pixelAt(result, 5, 3).slice(0, 3)).toEqual([0, 0, 0]);
  });

  it('keeps the working size within the side and an iPhone canvas with full padding', () => {
    const shapes = [
      [50_000, 50_000],
      [100_000, 10],
      [3, 4],
    ] as const;
    for (const [w, h] of shapes) {
      const size = workingSize(w, h);
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(WORK_SIDE);
      expect((size.width + 400) * (size.height + 400)).toBeLessThanOrEqual(4096 * 4096);
    }
  });
});
