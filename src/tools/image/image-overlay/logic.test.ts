import { describe, expect, it } from 'vitest';
import { fields } from './options';
import {
  blendColor,
  blendPixel,
  compositeOperation,
  planOverlay,
  type Blend,
  type Rgba8,
} from './logic';

const DESKTOP = 100_000_000;
const IPHONE = 4096 * 4096;
const base = { width: 1000, height: 500 };
const top = { width: 200, height: 100 };
const at = (options: Partial<Parameters<typeof planOverlay>[2]> = {}) =>
  planOverlay(
    base,
    top,
    { position: 'center', offsetX: 0, offsetY: 0, scale: 20, rotation: 0, ...options },
    DESKTOP,
  );

describe('planOverlay', () => {
  it('keeps the base picture’s size', () => {
    expect(at()).toMatchObject({ width: 1000, height: 500, scale: 1 });
  });

  it('sizes the top picture as a share of the base width, keeping its proportions', () => {
    expect(at().top).toMatchObject({ width: 200, height: 100 });
    expect(at({ scale: 50 }).top).toMatchObject({ width: 500, height: 250 });
  });

  it('anchors at each of the nine positions', () => {
    const centre = (position: string) => {
      const plan = at({ position: position as never }).top!;
      return [plan.centerX, plan.centerY];
    };
    expect(centre('top-left')).toEqual([100, 50]);
    expect(centre('top')).toEqual([500, 50]);
    expect(centre('top-right')).toEqual([900, 50]);
    expect(centre('left')).toEqual([100, 250]);
    expect(centre('center')).toEqual([500, 250]);
    expect(centre('right')).toEqual([900, 250]);
    expect(centre('bottom-left')).toEqual([100, 450]);
    expect(centre('bottom')).toEqual([500, 450]);
    expect(centre('bottom-right')).toEqual([900, 450]);
  });

  it('has a placement for every position the control offers', () => {
    for (const option of fields.position.options) {
      expect(Number.isFinite(at({ position: option.value }).top!.centerX)).toBe(true);
    }
  });

  it('moves by shares of the base width and height', () => {
    expect(at({ offsetX: 10, offsetY: -20 }).top).toMatchObject({ centerX: 600, centerY: 150 });
  });

  it('keeps a turned picture inside its corner', () => {
    const turned = at({ position: 'top-left', rotation: 90 }).top!;
    expect(turned.centerX).toBeCloseTo(50, 6);
    expect(turned.centerY).toBeCloseTo(100, 6);
    expect(turned.rotation).toBe(90);
  });

  it('scales everything down with the base on a small canvas', () => {
    const plan = planOverlay(
      { width: 8000, height: 6000 },
      top,
      { position: 'bottom-right', offsetX: 0, offsetY: 0, scale: 10, rotation: 0 },
      IPHONE,
    );
    expect(plan.scale).toBeLessThan(1);
    expect(plan.width * plan.height).toBeLessThanOrEqual(IPHONE);
    expect(plan.top!.width / plan.width).toBeCloseTo(0.1, 3);
    expect(plan.top!.centerX + plan.top!.width / 2).toBeCloseTo(plan.width, 0);
  });

  it('plans the base alone when there is no top picture', () => {
    expect(at({}).top).not.toBeNull();
    expect(
      planOverlay(
        base,
        null,
        { position: 'center', offsetX: 0, offsetY: 0, scale: 20, rotation: 0 },
        DESKTOP,
      ).top,
    ).toBeNull();
    expect(
      planOverlay(
        base,
        { width: 0, height: 0 },
        { position: 'center', offsetX: 0, offsetY: 0, scale: 20, rotation: 0 },
        DESKTOP,
      ).top,
    ).toBeNull();
  });

  it('clamps nonsense settings', () => {
    const plan = at({ scale: Number.NaN, offsetX: 1e9, rotation: Number.POSITIVE_INFINITY }).top!;
    expect(plan.width).toBe(500);
    expect(plan.rotation).toBe(0);
    expect(plan.centerX).toBe(500 + 1000);
  });
});

describe('compositeOperation', () => {
  it('maps Normal to source-over and keeps the canvas names of the others', () => {
    expect(compositeOperation('normal')).toBe('source-over');
    for (const option of fields.blend.options) {
      if (option.value !== 'normal') expect(compositeOperation(option.value)).toBe(option.value);
    }
  });
});

const opaque = (r: number, g: number, b: number): Rgba8 => [r, g, b, 255];

describe('blendPixel, known values', () => {
  it('multiply: backdrop × source', () => {
    expect(blendPixel(opaque(200, 100, 50), opaque(128, 128, 128), 'multiply')).toEqual([
      100, 50, 25, 255,
    ]);
  });

  it('screen: backdrop + source − backdrop × source', () => {
    expect(blendPixel(opaque(200, 100, 50), opaque(128, 128, 128), 'screen')).toEqual([
      228, 178, 153, 255,
    ]);
  });

  it('overlay: multiplies where the backdrop is dark and screens where it is light', () => {
    expect(blendPixel(opaque(64, 200, 128), opaque(200, 64, 255), 'overlay')).toEqual([
      100, 173, 255, 255,
    ]);
  });

  it('normal covers the backdrop', () => {
    expect(blendPixel(opaque(1, 2, 3), opaque(90, 80, 70), 'normal')).toEqual([90, 80, 70, 255]);
  });

  it('opacity mixes the blended colour with the backdrop', () => {
    expect(blendPixel(opaque(200, 200, 200), opaque(128, 128, 128), 'multiply', 0.5)).toEqual([
      150, 150, 150, 255,
    ]);
    expect(blendPixel(opaque(10, 20, 30), opaque(128, 128, 128), 'screen', 0)).toEqual([
      10, 20, 30, 255,
    ]);
  });

  it('blends nothing where the backdrop is transparent: the source shows as it is', () => {
    expect(blendPixel([0, 0, 0, 0], opaque(40, 50, 60), 'multiply')).toEqual([40, 50, 60, 255]);
    expect(blendPixel([0, 0, 0, 0], [40, 50, 60, 0], 'screen')).toEqual([0, 0, 0, 0]);
  });

  it('darken, lighten, difference and exclusion', () => {
    const b = opaque(200, 40, 128);
    const s = opaque(100, 90, 128);
    expect(blendPixel(b, s, 'darken')).toEqual([100, 40, 128, 255]);
    expect(blendPixel(b, s, 'lighten')).toEqual([200, 90, 128, 255]);
    expect(blendPixel(b, s, 'difference')).toEqual([100, 50, 0, 255]);
    expect(blendPixel(opaque(255, 0, 255), opaque(255, 255, 0), 'exclusion')).toEqual([
      0, 255, 255, 255,
    ]);
  });

  it('dodge and burn at their limits', () => {
    expect(blendPixel(opaque(0, 100, 100), opaque(255, 255, 0), 'color-dodge')).toEqual([
      0, 255, 100, 255,
    ]);
    expect(blendPixel(opaque(255, 100, 100), opaque(0, 0, 255), 'color-burn')).toEqual([
      255, 0, 100, 255,
    ]);
  });
});

describe('blendPixel, worked by hand from the W3C compositing formulas', () => {
  // Backdrop 153 = 0.6, source 102 = 0.4. With alphas, the result is
  // co = as × ((1 − ab) × Cs + ab × B(Cb, Cs)) + (1 − as) × ab × Cb, ao = as + ab × (1 − as).
  const cb: Rgba8 = [153, 102, 153, 255];
  const cs: Rgba8 = [102, 153, 153, 255];

  it('opaque on opaque', () => {
    // Multiply 0.6 × 0.4 = 0.24 → 61.2; screen 0.6 + 0.4 − 0.24 = 0.76 → 193.8.
    expect(blendPixel(cb, cs, 'multiply')).toEqual([61, 61, 92, 255]);
    expect(blendPixel(cb, cs, 'screen')).toEqual([194, 194, 214, 255]);
    // Overlay: a light backdrop (0.6) screens with 2 × 0.6 − 1: 0.4 + 0.2 − 0.08 = 0.52 → 132.6;
    // a dark one (0.4) multiplies: 2 × 0.4 × 0.6 = 0.48 → 122.4; 0.6 on 0.6 gives 0.68 → 173.4.
    expect(blendPixel(cb, cs, 'overlay')).toEqual([133, 122, 173, 255]);
  });

  it('a 60% opaque source on a 40% opaque backdrop, result alpha included', () => {
    const backdrop: Rgba8 = [153, 153, 153, 102];
    const source: Rgba8 = [102, 102, 102, 153];
    // ao = 0.6 + 0.4 × 0.4 = 0.76 → 193.8.
    // Multiply: (0.6 × (0.6 × 0.4 + 0.4 × 0.24) + 0.4 × 0.4 × 0.6) / 0.76 = 0.39158 → 99.85.
    expect(blendPixel(backdrop, source, 'multiply')).toEqual([100, 100, 100, 194]);
    // Screen: (0.6 × (0.24 + 0.4 × 0.76) + 0.096) / 0.76 = 0.55579 → 141.73.
    expect(blendPixel(backdrop, source, 'screen')).toEqual([142, 142, 142, 194]);
    // Overlay: (0.6 × (0.24 + 0.4 × 0.52) + 0.096) / 0.76 = 0.48 → 122.4.
    expect(blendPixel(backdrop, source, 'overlay')).toEqual([122, 122, 122, 194]);
  });

  it('opacity scales the source alpha before blending', () => {
    const backdrop: Rgba8 = [153, 153, 153, 102];
    // A fully opaque source at 60% opacity is the 60% opaque source above.
    expect(blendPixel(backdrop, [102, 102, 102, 255], 'screen', 0.6)).toEqual([142, 142, 142, 194]);
    expect(blendPixel(backdrop, [102, 102, 102, 255], 'multiply', 0)).toEqual(backdrop);
  });
});

describe('blendColor, properties', () => {
  const backdrop: [number, number, number] = [0.8, 0.3, 0.1];
  const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));

  it('white is neutral for multiply and black for screen', () => {
    close(blendColor('multiply', backdrop, [1, 1, 1]), backdrop);
    close(blendColor('screen', backdrop, [0, 0, 0]), backdrop);
  });

  it('mid-grey is neutral for overlay, hard light and soft light', () => {
    for (const mode of ['hard-light', 'soft-light'] as Blend[]) {
      close(blendColor(mode, backdrop, [0.5, 0.5, 0.5]), backdrop);
    }
    // Overlay is neutral when the backdrop is mid-grey, whatever the source.
    close(blendColor('overlay', [0.5, 0.5, 0.5], [0.2, 0.7, 0.9]), [0.2, 0.7, 0.9]);
  });

  it('luminosity keeps the backdrop’s hue and takes the source’s brightness', () => {
    const grey = blendColor('luminosity', [0.5, 0.5, 0.5], [0.9, 0.9, 0.9]);
    close(grey, [0.9, 0.9, 0.9]);
    const lumOf = (c: number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
    expect(lumOf(blendColor('luminosity', backdrop, [0.2, 0.2, 0.2]))).toBeCloseTo(0.2, 6);
  });

  it('color on a grey backdrop keeps the grey’s brightness', () => {
    const lumOf = (c: number[]) => 0.3 * c[0]! + 0.59 * c[1]! + 0.11 * c[2]!;
    expect(lumOf(blendColor('color', [0.4, 0.4, 0.4], [1, 0, 0]))).toBeCloseTo(0.4, 6);
    expect(lumOf(blendColor('hue', backdrop, [0, 0, 1]))).toBeCloseTo(lumOf(backdrop), 6);
  });

  it('saturation of a grey source turns the backdrop grey', () => {
    const result = blendColor('saturation', backdrop, [0.3, 0.3, 0.3]);
    expect(Math.max(...result) - Math.min(...result)).toBeCloseTo(0, 6);
  });

  it('every mode the control offers stays within 0 to 1', () => {
    for (const option of fields.blend.options) {
      for (const source of [
        [0, 0, 0],
        [1, 1, 1],
        [1, 0, 0.5],
        [0.2, 0.9, 0.4],
      ] as [number, number, number][]) {
        for (const value of blendColor(option.value, backdrop, source)) {
          expect(value).toBeGreaterThanOrEqual(-1e-9);
          expect(value).toBeLessThanOrEqual(1 + 1e-9);
        }
      }
    }
  });
});
