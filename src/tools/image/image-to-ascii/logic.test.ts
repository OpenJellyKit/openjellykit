import { describe, expect, it } from 'vitest';
import {
  artReadout,
  cellColors,
  inkFor,
  makeArt,
  MAX_ROWS,
  planGrid,
  toHtml,
  toText,
} from './logic';

/** RGBA pixels from a list of [r, g, b, a]. */
function rgba(...pixels: number[][]): Uint8ClampedArray {
  return new Uint8ClampedArray(pixels.flat());
}

const BLACK = [0, 0, 0, 255];
const WHITE = [255, 255, 255, 255];
const CLEAR = [0, 0, 0, 0];

describe('planGrid', () => {
  it('keeps the shape, with cells twice as tall as wide', () => {
    expect(planGrid(800, 600, 100)).toEqual({ columns: 100, rows: 38, sample: 4 }); // 600/800*100/2 = 37.5
    expect(planGrid(1000, 1000, 80)).toEqual({ columns: 80, rows: 40, sample: 4 });
    expect(planGrid(240, 120, 120)).toEqual({ columns: 120, rows: 30, sample: 2 });
  });

  it('clamps the width and never uses more characters than pixels across', () => {
    expect(planGrid(4000, 2000, 5).columns).toBe(10);
    expect(planGrid(4000, 2000, 1000).columns).toBe(240);
    expect(planGrid(4000, 2000, Number.NaN).columns).toBe(10);
    expect(planGrid(30, 30, 100)).toEqual({ columns: 30, rows: 15, sample: 1 });
    expect(planGrid(1, 1, 100)).toEqual({ columns: 1, rows: 1, sample: 1 });
  });

  it('narrows a very tall picture rather than exceed the line limit', () => {
    const grid = planGrid(100, 20000, 100);
    expect(grid.rows).toBeLessThanOrEqual(MAX_ROWS);
    expect(grid.columns).toBe(4); // 100 * 400 / 10000
    expect(grid.rows).toBe(400);
    const strip = planGrid(20000, 10, 240);
    expect(strip).toEqual({ columns: 240, rows: 1, sample: 4 });
  });
});

describe('inkFor', () => {
  it('uses Rec. 709 luma and flips for light on dark', () => {
    expect(inkFor(0, 0, 0, false)).toBe(1);
    expect(inkFor(255, 255, 255, false)).toBeCloseTo(0, 12);
    expect(inkFor(0, 255, 0, false)).toBeCloseTo(1 - 0.7152, 10);
    expect(inkFor(0, 255, 0, true)).toBeCloseTo(0.7152, 10);
  });
});

describe('cellColors', () => {
  it('averages the pixels each cell covers', () => {
    // 2 × 2 pixels, one cell: two black, two white average to mid grey.
    expect([...cellColors(rgba(BLACK, WHITE, WHITE, BLACK), 2, 2, 1, 1, false)]).toEqual([
      128, 128, 128,
    ]);
  });

  it('lays transparent pixels over the page colour', () => {
    expect([...cellColors(rgba(CLEAR), 1, 1, 1, 1, false)]).toEqual([255, 255, 255]);
    expect([...cellColors(rgba(CLEAR), 1, 1, 1, 1, true)]).toEqual([0, 0, 0]);
    // Half-transparent red over white is pink.
    expect([...cellColors(rgba([255, 0, 0, 128]), 1, 1, 1, 1, false)]).toEqual([255, 127, 127]);
  });

  it('splits uneven sizes without gaps or overlaps', () => {
    // 3 pixels into 2 columns: [0] and [1, 2].
    const colors = cellColors(rgba(BLACK, WHITE, WHITE), 3, 1, 2, 1, false);
    expect([...colors]).toEqual([0, 0, 0, 255, 255, 255]);
  });
});

describe('toText', () => {
  const ramp = new Uint8ClampedArray([0, 0, 0, 128, 128, 128, 255, 255, 255]);

  it('maps dark to dense characters and trims trailing spaces', () => {
    expect(toText(ramp, 3, 1, 'ascii', false)).toBe('@=');
    expect(toText(ramp, 1, 3, 'ascii', false)).toBe('@\n=\n');
  });

  it('inverts for light on dark', () => {
    expect(toText(ramp, 3, 1, 'ascii', true)).toBe(' +@');
  });

  it('uses Unicode shading blocks', () => {
    expect(toText(ramp, 3, 1, 'blocks', false)).toBe('█▒');
    expect(toText(ramp, 3, 1, 'blocks', true)).toBe(' ▒█');
  });

  it('gives an empty string for nothing', () => {
    expect(toText(new Uint8ClampedArray(0), 0, 0, 'ascii', false)).toBe('');
  });
});

describe('toHtml', () => {
  it('wraps runs of one colour in a span and leaves spaces bare', () => {
    const colors = new Uint8ClampedArray([255, 0, 0, 250, 0, 0, 255, 255, 255, 0, 0, 255]);
    const html = toHtml(colors, 4, 1, false);
    // Red and near-red round to the same #f00, so they share a run, and the white cell's space
    // joins it rather than open a span of its own.
    expect(html).toContain('<span style="color:#f00">## </span><span style="color:#00f">@</span>');
    expect(html).toContain('<body style="margin:0;background:#fff">');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<meta charset="utf-8">');
  });

  it('uses a black page for light on dark', () => {
    const html = toHtml(new Uint8ClampedArray([255, 255, 255]), 1, 1, true);
    expect(html).toContain('background:#000');
    expect(html).toContain('<span style="color:#fff">@</span>');
  });

  it('contains no markup from the image, only the ramp', () => {
    const colors = new Uint8ClampedArray(30 * 3).map((_, i) => (i * 37) % 256);
    const art = toHtml(colors, 30, 1, false)
      .split(/<pre[^>]*>\n/)[1]!
      .split('</pre>')[0]!;
    expect(art.replace(/<span style="color:#[0-9a-f]{3}">|<\/span>/g, '')).toMatch(
      /^[ .:\-=+*#%@\n]+$/,
    );
  });
});

describe('makeArt', () => {
  it('turns a picture into art of the planned size', () => {
    // 4 × 2 pixels: left half black, right half white, as 2 columns by 1 row.
    const data = rgba(BLACK, BLACK, WHITE, WHITE, BLACK, BLACK, WHITE, WHITE);
    const art = makeArt(data, 4, 2, { columns: 2, rows: 1 }, { style: 'ascii', invert: false });
    expect(art).toEqual({ text: '@', columns: 2, rows: 1 });
  });

  it('handles a large picture quickly', () => {
    const grid = planGrid(960, 960, 240);
    const width = grid.columns * grid.sample;
    const height = grid.rows * grid.sample;
    const data = new Uint8ClampedArray(width * height * 4).map((_, i) => (i * 7) % 256);
    const started = performance.now();
    const art = makeArt(data, width, height, grid, { style: 'html', invert: false });
    expect(performance.now() - started).toBeLessThan(2000);
    expect(art.rows).toBe(120);
  });
});

describe('artReadout', () => {
  it('reports the size and gives a note that fits the style', () => {
    const readout = artReadout({ text: '@@', columns: 2, rows: 1 }, 'ascii', false);
    expect(readout.summary?.text).toBe('2 × 1 characters');
    expect(readout.sections[0]).toEqual({ kind: 'code', title: 'Art', text: '@@' });
    const html = artReadout({ text: '<p>', columns: 2, rows: 1 }, 'html', true);
    expect(html.summary?.text).toBe('2 × 1 characters, from the first frame of an animated image');
    expect(html.sections[0]).toMatchObject({ title: 'HTML' });
    expect(html.sections[1]).toMatchObject({ kind: 'note' });
  });
});
