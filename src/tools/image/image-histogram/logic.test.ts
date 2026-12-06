import { describe, expect, it } from 'vitest';
import { histogram, type Histogram, type Pixels } from '@/engines/image-tone';
import type { ReadoutSection } from '@/lib/readout';
import {
  buildReadout,
  clippingWarnings,
  csvName,
  histogramCsv,
  histogramPath,
  stopsFromMiddleGrey,
  zones,
} from './logic';

function image(colors: number[][], width = colors.length, height = 1): Pixels {
  return { width, height, data: Uint8ClampedArray.from(colors.flat()) };
}

function repeat(color: number[], count: number): number[][] {
  return Array.from({ length: count }, () => color);
}

function bins(entries: Record<number, number>): Uint32Array {
  const out = new Uint32Array(256);
  for (const [value, count] of Object.entries(entries)) out[Number(value)] = count;
  return out;
}

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));

describe('histogramPath', () => {
  it('draws the tallest bin to the top on a linear scale', () => {
    const path = histogramPath(bins({ 0: 10, 255: 5 }), 'linear');
    expect(path.startsWith('M0 100L0 0L1 0L1 100L2 100')).toBe(true);
    expect(path.endsWith('L255 50L256 50L256 100Z')).toBe(true);
  });
  it('compresses tall peaks on a log scale', () => {
    // log(1 + 9) is half of log(1 + 99).
    const path = histogramPath(bins({ 0: 99, 1: 9 }), 'log');
    expect(path).toContain('L1 50L2 50');
  });
  it('draws a flat line for no pixels', () => {
    const path = histogramPath(new Uint32Array(256), 'linear');
    expect(path).not.toMatch(/ (?!100)\d+(\.\d+)?L/);
    expect(path.match(/L/g)).toHaveLength(513);
  });
});

describe('figures', () => {
  it('places the median in stops from middle grey', () => {
    expect(stopsFromMiddleGrey(118)).toBe(0);
    // log2(1 / 0.18) = 2.47.
    expect(stopsFromMiddleGrey(255)).toBe(2.5);
    expect(stopsFromMiddleGrey(0)).toBeNull();
    expect(stopsFromMiddleGrey(46)).toBeCloseTo(-2.7, 5);
  });
  it('splits shadows, midtones and highlights', () => {
    expect(zones(bins({ 0: 1, 63: 1, 64: 1, 191: 1, 192: 2, 255: 2 }))).toEqual([0.25, 0.25, 0.5]);
    expect(zones(new Uint32Array(256))).toEqual([0, 0, 0]);
  });
  it('writes every bin to CSV', () => {
    const h = histogram(image([[255, 0, 0, 255]]));
    const lines = histogramCsv(h).trimEnd().split('\n');
    expect(lines).toHaveLength(257);
    expect(lines[0]).toBe('value,luminance,red,green,blue');
    expect(lines[1]).toBe('0,0,0,1,1');
    expect(lines[77]).toBe('76,1,0,0,0');
    expect(lines[256]).toBe('255,0,1,0,0');
  });
  it('names the CSV after the image', () => {
    expect(csvName('Été 🌅.JPG')).toBe('Été 🌅-histogram.csv');
    expect(csvName('  ')).toBe('image-histogram.csv');
  });
});

describe('buildReadout', () => {
  it('reports a mid-grey picture with no clipping', () => {
    const h = histogram(image(repeat([118, 118, 118, 255], 4), 2, 2));
    const readout = buildReadout(h, { width: 2, height: 2, animated: false });
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: 'Measured 4 visible pixels of a 2 × 2 image.',
    });
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '118',
      '118',
      '0',
      '118 – 118',
    ]);
    expect(notes(readout.sections)).toContain(
      'No channel has 0.5% or more of its pixels at 0 or 255: no significant clipping.',
    );
  });
  it('warns about clipped highlights and crushed shadows per channel', () => {
    const colors = [...repeat([100, 100, 100, 255], 98), [255, 40, 40, 255], [0, 0, 0, 255]];
    const h = histogram(image(colors));
    const warnings = clippingWarnings(h);
    expect(warnings).toContain(
      'Red: 1.00% of pixels are at the maximum (255), so detail there is lost (clipped highlights).',
    );
    expect(warnings).toContain(
      'Luminance: 1.00% of pixels are at 0, so detail there is lost (crushed shadows).',
    );
    expect(warnings).toHaveLength(5);
    const readout = buildReadout(h, { width: 100, height: 1, animated: false });
    expect(readout.summary?.tone).toBe('warn');
    expect(readout.summary?.text).toBe(
      'Measured 100 visible pixels of a 100 × 1 image. Clipping found in 5 places.',
    );
  });
  it('ignores clipping under the threshold', () => {
    const colors = [...repeat([100, 100, 100, 255], 999), [255, 255, 255, 255]];
    expect(clippingWarnings(histogram(image(colors)))).toEqual([]);
  });
  it('notes dark and flat pictures, transparency and animation', () => {
    const colors = [...repeat([20, 20, 20, 255], 3), [30, 30, 30, 0]];
    const readout = buildReadout(histogram(image(colors)), { width: 4, height: 1, animated: true });
    const text = notes(readout.sections);
    expect(text).toContain(
      'Most tones sit in the shadows: the picture is dark overall, by intent or underexposure.',
    );
    expect(text.some((line) => line.startsWith('The darkest and brightest tones are only 0'))).toBe(
      true,
    );
    expect(text).toContain('25.00% of the pixels are fully transparent and were left out.');
    expect(text).toContain('This image is animated: only its first frame was measured.');
  });
  it('fills the channel table', () => {
    const h = histogram(image([[200, 100, 0, 255]]));
    const table = buildReadout(h, { width: 1, height: 1, animated: false }).sections.find(
      (section) => section.kind === 'table' && section.columns[0] === 'Channel',
    );
    expect(table?.kind === 'table' && table.rows[1]).toEqual([
      'Red',
      '200',
      '200',
      '200',
      '200',
      '0.00%',
      '0.00%',
    ]);
    expect(table?.kind === 'table' && table.rows[3]?.[5]).toBe('100.00%');
  });
  it('refuses a picture with nothing visible', () => {
    const h: Histogram = histogram(image([[1, 2, 3, 0]]));
    expect(() => buildReadout(h, { width: 1, height: 1, animated: false })).toThrow(
      'no visible pixels',
    );
  });
});

describe('review probes', () => {
  it('reads a pure white picture as clipped in every channel, a known answer', () => {
    const h = histogram(image(repeat([255, 255, 255, 255], 4)));
    expect(h.luma[255]).toBe(4);
    expect(clippingWarnings(h)).toHaveLength(4);
    const readout = buildReadout(h, { width: 4, height: 1, animated: false });
    expect(readout.summary?.tone).toBe('warn');
  });

  it('counts a single semi-transparent pixel and leaves out a fully transparent one', () => {
    const h = histogram(
      image([
        [10, 20, 30, 1],
        [200, 200, 200, 0],
      ]),
    );
    expect(h.count).toBe(1);
    expect(h.red[10]).toBe(1);
    expect(h.luma[Math.round(0.299 * 10 + 0.587 * 20 + 0.114 * 30)]).toBe(1);
  });

  it('counts a large picture without overflow and draws a path of finite numbers', () => {
    const count = 3_000_000;
    const data = new Uint8ClampedArray(count * 4).fill(128);
    const h = histogram({ data, width: 3000, height: 1000 });
    expect(h.luma[128]).toBe(count);
    expect(histogramPath(h.luma, 'log')).not.toMatch(/NaN|Infinity/);
    expect(histogramCsv(h).split('\n')).toHaveLength(258);
  });
});
