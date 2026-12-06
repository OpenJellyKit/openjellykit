import { describe, expect, it } from 'vitest';
import type { Pixels } from '@/engines/pixel-effects';
import { ToolError } from '@/lib/errors';
import {
  assertMatched,
  hueAndChroma,
  hueDistance,
  replaceColor,
  settingsOf,
  type ReplaceSettings,
} from './logic';
import type { Options } from './options';

function image(...rgba: number[][]): Pixels {
  return {
    data: new Uint8ClampedArray(rgba.flat()),
    width: rgba.length,
    height: 1,
  };
}

function pixelAt(pixels: Pixels, index: number): number[] {
  return Array.from(pixels.data.subarray(index * 4, index * 4 + 4));
}

const red = { r: 214, g: 40, b: 40 };
const blue = { r: 29, g: 95, b: 214 };

function settings(overrides: Partial<ReplaceSettings> = {}): ReplaceSettings {
  return { from: red, to: blue, mode: 'shade', tolerance: 25, softness: 0, ...overrides };
}

const options: Options = {
  from: '#d62828',
  to: '#1d5fd6',
  mode: 'shade',
  tolerance: 25,
  softness: 15,
};

describe('replaceColor, solid', () => {
  it('paints an exact match with the new colour and keeps alpha', () => {
    const pixels = image([214, 40, 40, 128]);
    const result = replaceColor(pixels, settings({ mode: 'solid', tolerance: 0 }));
    expect(pixelAt(pixels, 0)).toEqual([29, 95, 214, 128]);
    expect(result).toEqual({ matched: 1, changed: 1 });
  });

  it('with tolerance 0 and no soft edge, a pixel one step off is left alone', () => {
    const pixels = image([215, 40, 40, 255]);
    expect(replaceColor(pixels, settings({ mode: 'solid', tolerance: 0 })).matched).toBe(0);
    expect(pixelAt(pixels, 0)).toEqual([215, 40, 40, 255]);
  });

  it('blends across the soft edge by distance', () => {
    // From black, a grey of 51 is 51/255 = 0.2 of black-to-white away. With no tolerance and a
    // full soft edge (0.25 wide) its weight is 1 - 0.2 / 0.25 = 0.2: 51 + 204 × 0.2 = 91.8.
    const pixels = image([51, 51, 51, 255], [102, 102, 102, 255]);
    const result = replaceColor(pixels, {
      from: { r: 0, g: 0, b: 0 },
      to: { r: 255, g: 255, b: 255 },
      mode: 'solid',
      tolerance: 0,
      softness: 100,
    });
    expect(pixelAt(pixels, 0)).toEqual([92, 92, 92, 255]);
    // 102/255 = 0.4 is past the edge.
    expect(pixelAt(pixels, 1)).toEqual([102, 102, 102, 255]);
    expect(result.matched).toBe(1);
  });
});

describe('replaceColor, keep shading', () => {
  it('moves a darker variant of the colour by the same step', () => {
    // Step from red to blue: (-185, +55, +174).
    const pixels = image([200, 30, 30, 255], [214, 40, 40, 255]);
    replaceColor(pixels, settings());
    expect(pixelAt(pixels, 0)).toEqual([15, 85, 204, 255]);
    expect(pixelAt(pixels, 1)).toEqual([29, 95, 214, 255]);
  });

  it('clamps channels that the step pushes past 0 or 255', () => {
    const pixels = image([250, 250, 250, 255]);
    replaceColor(pixels, {
      from: { r: 240, g: 240, b: 240 },
      to: { r: 255, g: 255, b: 255 },
      mode: 'shade',
      tolerance: 10,
      softness: 0,
    });
    expect(pixelAt(pixels, 0)).toEqual([255, 255, 255, 255]);
  });

  it('leaves colours outside the tolerance and fully transparent pixels alone', () => {
    const pixels = image([20, 160, 40, 255], [214, 40, 40, 0]);
    expect(replaceColor(pixels, settings()).matched).toBe(0);
    expect(pixelAt(pixels, 0)).toEqual([20, 160, 40, 255]);
    expect(pixelAt(pixels, 1)).toEqual([214, 40, 40, 0]);
  });

  it('counts a match even when the colour does not change', () => {
    const pixels = image([214, 40, 40, 255]);
    expect(replaceColor(pixels, settings({ to: red }))).toEqual({ matched: 1, changed: 0 });
  });
});

describe('replaceColor, hue only', () => {
  it('turns every shade of the hue and keeps saturation and lightness', () => {
    // Pure red and dark red to blue: a 240° turn.
    const pixels = image([255, 0, 0, 255], [120, 0, 0, 255], [128, 128, 128, 255]);
    const result = replaceColor(pixels, {
      from: { r: 255, g: 0, b: 0 },
      to: { r: 0, g: 0, b: 255 },
      mode: 'hue',
      tolerance: 20,
      softness: 0,
    });
    expect(pixelAt(pixels, 0)).toEqual([0, 0, 255, 255]);
    expect(pixelAt(pixels, 1)).toEqual([0, 0, 120, 255]);
    // Grey has no hue and is never matched.
    expect(pixelAt(pixels, 2)).toEqual([128, 128, 128, 255]);
    expect(result.matched).toBe(2);
  });

  it('matches across the 0°/360° seam', () => {
    // Hue 350° (a pinkish red) is 10° from red.
    const pixels = image([255, 0, 43, 255]);
    const result = replaceColor(pixels, {
      from: { r: 255, g: 0, b: 0 },
      to: { r: 0, g: 255, b: 0 },
      mode: 'hue',
      tolerance: 15,
      softness: 0,
    });
    expect(result.matched).toBe(1);
    const [r, g] = pixelAt(pixels, 0);
    expect(g).toBeGreaterThan(r ?? 0);
  });

  it('refuses a grey as the colour to turn', () => {
    expect(() =>
      replaceColor(image([1, 1, 1, 255]), settings({ mode: 'hue', from: { r: 90, g: 90, b: 90 } })),
    ).toThrow(ToolError);
  });

  it('refuses a grey as the new colour, rather than turning the hue to red', () => {
    // A grey has hue 0 by convention: blue would silently become red.
    const pixels = image([29, 95, 214, 255]);
    expect(() =>
      replaceColor(pixels, settings({ mode: 'hue', from: blue, to: { r: 128, g: 128, b: 128 } })),
    ).toThrow(ToolError);
    expect(pixelAt(pixels, 0)).toEqual([29, 95, 214, 255]);
    expect(() => settingsOf({ ...options, mode: 'hue', to: '#808080' })).toThrow(
      'Hue only needs a new color with some saturation: grey, black and white have no hue to turn to.',
    );
    // Keep shading and Solid color take a grey target as before.
    expect(settingsOf({ ...options, mode: 'solid', to: '#808080' }).to).toEqual({
      r: 128,
      g: 128,
      b: 128,
    });
  });
});

describe('helpers', () => {
  it('hueAndChroma gives known hues', () => {
    expect(hueAndChroma(255, 0, 0)).toEqual({ hue: 0, chroma: 255 });
    expect(hueAndChroma(0, 255, 0).hue).toBe(120);
    expect(hueAndChroma(0, 0, 255).hue).toBe(240);
    expect(hueAndChroma(255, 0, 255).hue).toBe(300);
    expect(hueAndChroma(70, 70, 70)).toEqual({ hue: 0, chroma: 0 });
  });

  it('hueDistance takes the short way round', () => {
    expect(hueDistance(350, 10)).toBe(20);
    expect(hueDistance(0, 180)).toBe(180);
    expect(hueDistance(90, 90)).toBe(0);
    expect(hueDistance(720, 0)).toBe(0);
  });

  it('settingsOf parses the colours and rejects anything else', () => {
    expect(settingsOf(options).from).toEqual(red);
    expect(settingsOf({ ...options, to: '#FFF' }).to).toEqual({ r: 255, g: 255, b: 255 });
    expect(() => settingsOf({ ...options, from: 'red' })).toThrow(ToolError);
    expect(() => settingsOf({ ...options, from: '#😀😀😀' })).toThrow(ToolError);
    expect(() => settingsOf({ ...options, mode: 'hue', from: '#808080' })).toThrow(
      'Hue only needs a color with some saturation: grey, black and white have no hue to turn.',
    );
  });

  it('assertMatched says plainly that nothing matched', () => {
    expect(() => assertMatched(0, ' #D62828 ')).toThrow(
      'No pixel in this image is close enough to #d62828.',
    );
    expect(() => assertMatched(3, '#d62828')).not.toThrow();
  });

  it('treats NaN and out-of-range percentages as their nearest sensible value', () => {
    const pixels = image([214, 40, 40, 255], [0, 0, 0, 255]);
    const result = replaceColor(
      pixels,
      settings({ mode: 'solid', tolerance: Number.NaN, softness: 500 }),
    );
    // NaN tolerance is 0, so only the exact match is fully replaced; black is far past the edge.
    expect(pixelAt(pixels, 0)).toEqual([29, 95, 214, 255]);
    expect(pixelAt(pixels, 1)).toEqual([0, 0, 0, 255]);
    expect(result.matched).toBe(1);
  });
});

describe('a large picture', () => {
  it('replaces 4 megapixels of a flat colour', () => {
    const width = 2000;
    const height = 2000;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 214;
      data[i + 1] = 40;
      data[i + 2] = 40;
      data[i + 3] = 255;
    }
    const pixels = { data, width, height };
    const result = replaceColor(pixels, settings({ mode: 'solid' }));
    expect(result.matched).toBe(width * height);
    expect(pixelAt(pixels, width * height - 1)).toEqual([29, 95, 214, 255]);
  });
});
