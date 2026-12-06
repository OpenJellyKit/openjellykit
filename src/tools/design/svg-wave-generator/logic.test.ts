import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { frequencyText, waveCss, waveLayers, waveSize, waveSvg } from './logic';
import { fields, type Options } from './options';

const base: Options = defaultValues(fields);

function numbersOf(d: string): number[] {
  return (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

describe('waveLayers', () => {
  it('makes one path per layer, back to front, ending in the front color', () => {
    const layers = waveLayers(base);
    expect(layers).toHaveLength(3);
    expect(layers[0]?.color).toBe(base.back);
    expect(layers[2]?.color).toBe(base.front);
    // The middle layer is halfway between the two colors.
    expect(layers[1]?.color).toBe('#59b0aa');
  });

  it('a single flat layer is a rectangle filling the lower half', () => {
    const [layer] = waveLayers({ ...base, layers: 1, amplitude: 0, width: 1000, height: 200 });
    expect(layer?.color).toBe(base.front);
    const ys = numbersOf(layer?.d ?? '').filter((_, i) => i % 2 === 1);
    // Every point of the edge is on the middle line; the path then closes along the bottom.
    expect(new Set(ys)).toEqual(new Set([100, 200]));
    expect(layer?.d.endsWith('L1000 200 L0 200 Z')).toBe(true);
  });

  it('keeps every point inside the drawing', () => {
    for (const shape of ['smooth', 'peaks', 'steps'] as const) {
      for (const edge of ['top', 'bottom'] as const) {
        const layers = waveLayers({ ...base, shape, edge, amplitude: 90, layers: 6, seed: 42 });
        for (const layer of layers) {
          const values = numbersOf(layer.d);
          const xs = values.filter((_, i) => i % 2 === 0);
          const ys = values.filter((_, i) => i % 2 === 1);
          expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
          // Bézier control points may overshoot a crest by a hair; the path itself does not leave.
          expect(Math.max(...xs)).toBeLessThanOrEqual(1440.5);
          expect(Math.min(...ys)).toBeGreaterThanOrEqual(-2);
          expect(Math.max(...ys)).toBeLessThanOrEqual(322);
        }
      }
    }
  });

  it('peaks visit each crest and trough', () => {
    const [layer] = waveLayers({ ...base, layers: 1, shape: 'peaks', frequency: 3, width: 600 });
    // Three waves have six turning points, plus the two ends.
    expect(layer?.d.match(/L/g)?.length).toBe(7 + 2);
    expect(layer?.d).not.toContain('C');
  });

  it('steps are flat treads joined by vertical risers', () => {
    const [layer] = waveLayers({ ...base, layers: 1, shape: 'steps', frequency: 1, width: 400 });
    const values = numbersOf(layer?.d ?? '');
    // Four treads, two points each, then two closing corners.
    expect(values).toHaveLength((8 + 2) * 2);
    expect(values[1]).toBe(values[3]);
    expect(values[2]).toBe(values[4]);
  });

  it('a top wave mirrors a bottom one and closes along the top', () => {
    const bottom = waveLayers({ ...base, layers: 1, seed: 9, height: 300 })[0]?.d ?? '';
    const top = waveLayers({ ...base, layers: 1, seed: 9, height: 300, edge: 'top' })[0]?.d ?? '';
    expect(top.endsWith('L1440 0 L0 0 Z')).toBe(true);
    const a = numbersOf(bottom).slice(0, 10);
    const b = numbersOf(top).slice(0, 10);
    a.forEach((value, i) => {
      if (i % 2 === 0) expect(b[i]).toBeCloseTo(value, 1);
      else expect(b[i]).toBeCloseTo(300 - value, 0);
    });
  });

  it('is repeatable for a seed and different for another', () => {
    expect(waveLayers({ ...base, seed: 5 })).toEqual(waveLayers({ ...base, seed: 5 }));
    expect(waveLayers({ ...base, seed: 5 })).not.toEqual(waveLayers({ ...base, seed: 6 }));
  });

  it('forces wild values into range instead of failing', () => {
    const layers = waveLayers({
      ...base,
      layers: 99,
      amplitude: Number.NaN,
      frequency: 1000,
      width: -5,
      height: 1e9,
    });
    expect(layers).toHaveLength(6);
    for (const layer of layers) expect(layer.d).not.toMatch(/NaN|Infinity/);
    expect(waveSize({ width: -5, height: 1e9 })).toEqual({ width: 100, height: 1200 });
  });
});

describe('waveSvg', () => {
  it('is a stretchable SVG with the background only when asked', () => {
    const plain = waveSvg(base);
    expect(plain.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 320"')).toBe(
      true,
    );
    expect(plain).toContain('preserveAspectRatio="none"');
    expect(plain).not.toContain('<rect');
    expect(plain.match(/<path /g)).toHaveLength(3);
    const filled = waveSvg({ ...base, fillBackground: true, background: '#123456' });
    expect(filled).toContain('<rect width="1440" height="320" fill="#123456"/>');
  });
});

describe('waveCss', () => {
  it('places the data URI at the chosen edge', () => {
    const css = waveCss(base);
    expect(css).toContain('height: 320px;');
    expect(css).toContain('url("data:image/svg+xml,%3Csvg');
    expect(css).toContain('center bottom / 100% 100% no-repeat');
    expect(waveCss({ ...base, edge: 'top' })).toContain('center top /');
  });
});

describe('frequencyText', () => {
  it('rounds to half waves', () => {
    expect(frequencyText({ ...base, frequency: 2.74 })).toBe('2.5');
    expect(frequencyText({ ...base, frequency: 3 })).toBe('3');
  });
});
