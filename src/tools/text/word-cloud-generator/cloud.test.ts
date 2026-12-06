import { describe, expect, it } from 'vitest';
import { layoutCloud, type LayoutOptions } from './cloud';
import { boxInsideShape, type WordCount } from './logic';

/*
 * d3-cloud measures each word by drawing it on a canvas and reading the
 * pixels back. Node has no canvas, so this stand-in draws every word as a
 * solid box 0.6 em wide per character and 1 em high, honouring the transform
 * (so rotation works), which is all the layout needs to be tested.
 */
class FakeContext {
  font = '10px serif';
  fillStyle = '#000';
  strokeStyle = '#000';
  textAlign = 'start';
  textBaseline = 'alphabetic';
  lineWidth = 1;
  lineJoin = 'miter';
  private matrix = [1, 0, 0, 1, 0, 0];
  private stack: number[][] = [];

  constructor(private readonly canvas: FakeCanvas) {}

  save() {
    this.stack.push([...this.matrix]);
  }
  restore() {
    this.matrix = this.stack.pop() ?? [1, 0, 0, 1, 0, 0];
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number) {
    this.matrix = [a, b, c, d, e, f];
  }
  private multiply(a: number, b: number, c: number, d: number, e: number, f: number) {
    const [m0, m1, m2, m3, m4, m5] = this.matrix as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    this.matrix = [
      m0 * a + m2 * b,
      m1 * a + m3 * b,
      m0 * c + m2 * d,
      m1 * c + m3 * d,
      m0 * e + m2 * f + m4,
      m1 * e + m3 * f + m5,
    ];
  }
  translate(x: number, y: number) {
    this.multiply(1, 0, 0, 1, x, y);
  }
  rotate(angle: number) {
    this.multiply(Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0);
  }
  scale(x: number, y: number) {
    this.multiply(x, 0, 0, y, 0, 0);
  }
  private get size() {
    return Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 10);
  }
  measureText(text: string) {
    const width = [...text].length * this.size * 0.6;
    return {
      width,
      actualBoundingBoxLeft: width / 2,
      actualBoundingBoxRight: width / 2,
      actualBoundingBoxAscent: this.size * 0.8,
      actualBoundingBoxDescent: this.size * 0.2,
    };
  }
  clearRect(x: number, y: number, w: number, h: number) {
    const { width, data } = this.canvas;
    for (let row = Math.max(0, y); row < Math.min(this.canvas.height, y + h); row += 1) {
      data.fill(0, (row * width + Math.max(0, x)) * 4, (row * width + Math.min(width, x + w)) * 4);
    }
  }
  fillText(text: string, x: number, y: number) {
    this.box(text, x, y, 0);
  }
  strokeText(text: string, x: number, y: number) {
    this.box(text, x, y, this.lineWidth / 2);
  }
  private box(text: string, x: number, y: number, grow: number) {
    const half = this.measureText(text).width / 2 + grow;
    const left = x - half;
    const right = x + half;
    const top = y - this.size * 0.8 - grow;
    const bottom = y + this.size * 0.2 + grow;
    const [a, b, c, d, e, f] = this.matrix as [number, number, number, number, number, number];
    const corners = [
      [left, top],
      [right, top],
      [left, bottom],
      [right, bottom],
    ].map(([px = 0, py = 0]) => [a * px + c * py + e, b * px + d * py + f]);
    const xs = corners.map((point) => point[0] ?? 0);
    const ys = corners.map((point) => point[1] ?? 0);
    const det = a * d - b * c;
    const { width, height, data } = this.canvas;
    for (
      let py = Math.max(0, Math.floor(Math.min(...ys)));
      py < Math.min(height, Math.ceil(Math.max(...ys)));
      py += 1
    ) {
      for (
        let px = Math.max(0, Math.floor(Math.min(...xs)));
        px < Math.min(width, Math.ceil(Math.max(...xs)));
        px += 1
      ) {
        const dx = px + 0.5 - e;
        const dy = py + 0.5 - f;
        const lx = (d * dx - c * dy) / det;
        const ly = (-b * dx + a * dy) / det;
        if (lx >= left && lx <= right && ly >= top && ly <= bottom)
          data[(py * width + px) * 4 + 3] = 255;
      }
    }
  }
  getImageData(x: number, y: number, w: number, h: number) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let row = 0; row < h; row += 1) {
      const start = ((y + row) * this.canvas.width + x) * 4;
      out.set(this.canvas.data.subarray(start, start + w * 4), row * w * 4);
    }
    return { data: out, width: w, height: h };
  }
}

class FakeCanvas {
  data = new Uint8ClampedArray(4);
  private w = 1;
  private h = 1;
  private readonly context = new FakeContext(this);
  get width() {
    return this.w;
  }
  set width(value: number) {
    this.w = value;
    this.data = new Uint8ClampedArray(this.w * this.h * 4);
  }
  get height() {
    return this.h;
  }
  set height(value: number) {
    this.h = value;
    this.data = new Uint8ClampedArray(this.w * this.h * 4);
  }
  getContext() {
    return this.context;
  }
}

const scratch = new FakeCanvas();
const canvas = () => scratch;

const base: LayoutOptions = {
  shape: 'spiral',
  rotation: 'none',
  scale: 'sqrt',
  largest: 16,
  palette: 'ocean',
  font: 'sans',
  bold: true,
  size: '800x600',
};

const words: WordCount[] = [
  ['library', 9],
  ['garden', 7],
  ['books', 6],
  ['town', 5],
  ['reading', 4],
  ['children', 3],
  ['stories', 3],
  ['place', 2],
  ['music', 2],
  ['maps', 1],
  ['paintings', 1],
  ['volunteers', 1],
].map(([word, count]) => ({ word: String(word), count: Number(count) }));

type Box = { x0: number; y0: number; x1: number; y1: number };

/** The ink box of a placed word in the stand-in's metrics, rotation ignored. */
function boxOf(word: { text: string; x: number; y: number; size: number }): Box {
  const half = ([...word.text].length * word.size * 0.6) / 2;
  return {
    x0: word.x - half,
    y0: word.y - word.size * 0.8,
    x1: word.x + half,
    y1: word.y + word.size * 0.2,
  };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

describe('layoutCloud', () => {
  it('places every word that fits, inside the picture, without overlaps', async () => {
    const cloud = await layoutCloud(words, base, 7, undefined, canvas);
    expect(cloud.width).toBe(800);
    expect(cloud.height).toBe(600);
    expect(cloud.placed.length + cloud.missed.length).toBe(words.length);
    expect(cloud.placed.length).toBe(words.length);
    const boxes = cloud.placed.map(boxOf);
    for (const box of boxes) {
      expect(box.x0).toBeGreaterThanOrEqual(-400);
      expect(box.x1).toBeLessThanOrEqual(400);
      expect(box.y0).toBeGreaterThanOrEqual(-300);
      expect(box.y1).toBeLessThanOrEqual(300);
    }
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        expect(overlaps(boxes[i] as Box, boxes[j] as Box)).toBe(false);
      }
    }
  });

  it('sizes the most frequent word largest', async () => {
    const cloud = await layoutCloud(words, base, 7, undefined, canvas);
    const first = cloud.placed[0];
    expect(first?.text).toBe('library');
    // 16% of the shorter side (600 px).
    expect(first?.size).toBe(96);
    expect(Math.min(...cloud.placed.map((word) => word.size))).toBe(16);
  });

  it('gives the same cloud for the same seed and another for another seed', async () => {
    const one = await layoutCloud(words, base, 42, undefined, canvas);
    const again = await layoutCloud(words, base, 42, undefined, canvas);
    const other = await layoutCloud(words, base, 43, undefined, canvas);
    expect(again).toEqual(one);
    expect(other.placed.map((w) => [w.x, w.y])).not.toEqual(one.placed.map((w) => [w.x, w.y]));
  });

  it('keeps every word inside the ellipse, circle or diamond', async () => {
    for (const shape of ['ellipse', 'circle', 'diamond'] as const) {
      const cloud = await layoutCloud(words, { ...base, shape }, 3, undefined, canvas);
      expect(cloud.placed.length, shape).toBeGreaterThan(3);
      for (const word of cloud.placed) {
        expect(boxInsideShape(shape, boxOf(word), 800, 600), `${shape} ${word.text}`).toBe(true);
      }
    }
  });

  it('turns words with the rotation option', async () => {
    const none = await layoutCloud(words, base, 5, undefined, canvas);
    expect(none.placed.every((word) => word.rotate === 0)).toBe(true);
    const mixed = await layoutCloud(words, { ...base, rotation: 'mixed' }, 5, undefined, canvas);
    expect(mixed.placed.some((word) => word.rotate !== 0)).toBe(true);
    for (const word of mixed.placed) expect([-60, -30, 0, 30, 60]).toContain(word.rotate);
    const some = await layoutCloud(words, { ...base, rotation: 'some' }, 5, undefined, canvas);
    for (const word of some.placed) expect([-90, 0]).toContain(word.rotate);
  });

  it('counts the words that do not fit', async () => {
    const crowded = Array.from({ length: 60 }, (_, index) => ({
      word: `w${index}longword`,
      count: 60 - index,
    }));
    const cloud = await layoutCloud(
      crowded,
      { ...base, largest: 30, scale: 'linear', size: '800x600', shape: 'circle' },
      1,
      undefined,
      canvas,
    );
    expect(cloud.missed.length).toBeGreaterThan(0);
    expect(cloud.placed.length + cloud.missed.length).toBe(60);
  });

  it('draws a word too long for its size smaller rather than leaving it out', async () => {
    const long = [{ word: 'x'.repeat(40), count: 9 }, ...words.slice(1)];
    const cloud = await layoutCloud(long, base, 7, undefined, canvas);
    const first = cloud.placed.find((word) => word.text === long[0]?.word);
    expect(first).toBeDefined();
    expect(first?.size).toBeLessThan(96);
    expect(first?.size).toBeGreaterThanOrEqual(16);
    // Its size no longer follows its count, and the cloud says so.
    expect(first?.smaller).toBe(true);
  });

  it('marks no word smaller when every word fits at its size', async () => {
    const cloud = await layoutCloud(words, base, 7, undefined, canvas);
    expect(cloud.placed.every((word) => word.smaller === false)).toBe(true);
  });

  it('carries the words and the font it was laid out with', async () => {
    const options = { ...base, font: 'mono', bold: false } as const;
    const cloud = await layoutCloud(words, options, 4, undefined, canvas);
    expect(cloud.words).toBe(words);
    expect([cloud.font, cloud.bold]).toEqual(['mono', false]);
    const empty = await layoutCloud([], options, 4);
    expect([empty.words, empty.font, empty.bold]).toEqual([[], 'mono', false]);
  });

  it('colors words from the chosen palette', async () => {
    const cloud = await layoutCloud(words, { ...base, palette: 'ink' }, 2, undefined, canvas);
    for (const word of cloud.placed)
      expect(['#111111', '#333333', '#555555']).toContain(word.color);
  });

  it('returns an empty cloud for no words, without loading the library', async () => {
    const cloud = await layoutCloud([], base, 1);
    expect(cloud.placed).toEqual([]);
    expect(cloud.missed).toEqual([]);
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(layoutCloud(words, base, 1, controller.signal, canvas)).rejects.toThrow();
  });
});
