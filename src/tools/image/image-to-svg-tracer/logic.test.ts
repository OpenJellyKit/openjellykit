import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  assignLabels,
  choosePalette,
  classifyInk,
  despeckle,
  frameLabel,
  isBlend,
  luma,
  mergeBlends,
  soften,
  toGray,
  type PaletteColor,
} from './classify';
import { numberShapes, traceContours } from './contours';
import { chainOf, cornerAngle, fitSegment, simplify } from './curves';
import {
  codeExcerpt,
  formatTenths,
  MAX_TRACE_PIXELS,
  planWorkSize,
  svgName,
  toleranceOf,
  traceImage,
  WORK_SIDE,
  type TraceInput,
} from './logic';
import type { Options } from './options';
import { fields } from './options';
import { s } from './strings';

/* ------------------------------------------------------------------------ */
/* Pictures to trace                                                         */
/* ------------------------------------------------------------------------ */

type Rgb = readonly [number, number, number];
type Pixel = readonly [number, number, number, number];

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const RED: Rgb = [200, 30, 30];
const BLUE: Rgb = [20, 60, 200];
const GREEN: Rgb = [30, 160, 60];
const CLEAR: Pixel = [0, 0, 0, 0];

const solid = ([r, g, b]: Rgb): Pixel => [r, g, b, 255];
const hexOf = ([r, g, b]: Rgb) =>
  `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;

function picture(
  width: number,
  height: number,
  paint: (x: number, y: number) => Pixel,
): TraceInput {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) data.set(paint(x, y), (y * width + x) * 4);
  }
  return { data, width, height };
}

/** How much of pixel (x, y) a disc covers, from a 4 × 4 grid of samples: an anti-aliased edge. */
function coverage(x: number, y: number, inside: (px: number, py: number) => boolean): number {
  let hits = 0;
  for (let sy = 0; sy < 4; sy += 1) {
    for (let sx = 0; sx < 4; sx += 1) {
      if (inside(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4)) hits += 1;
    }
  }
  return hits / 16;
}

const mix = (a: Rgb, b: Rgb, t: number): Pixel => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
  255,
];

const DEFAULTS: Options = {
  mode: 'color',
  colors: 6,
  shades: 4,
  threshold: 128,
  invert: false,
  smoothing: 50,
  detail: 75,
  speckle: 8,
  clean: false,
  removeBackground: false,
};
const INK: Options = { ...DEFAULTS, mode: 'bw' };
/** Straight edges and no cleaning up: what comes out is the pixels, exactly. */
const EXACT: Options = { ...DEFAULTS, smoothing: 0, detail: 100, speckle: 0 };

/* ------------------------------------------------------------------------ */
/* Reading an SVG back                                                       */
/* ------------------------------------------------------------------------ */

type Command = { letter: string; values: number[] };
type TracedPath = { d: string; evenodd: boolean; subpaths: Command[][] };
type Group = { fill: string; stroke: string | null; paths: TracedPath[] };

const ARITY: Record<string, number> = { M: 2, L: 2, C: 6, Z: 0 };

/** Path data as commands, checked against the grammar this tool writes. */
function parsePath(d: string): Command[][] {
  const subpaths: Command[][] = [];
  const pattern = /([MLCZ])([^MLCZ]*)/g;
  let consumed = 0;
  for (const match of d.matchAll(pattern)) {
    expect(match.index).toBe(consumed);
    consumed += match[0].length;
    const letter = match[1]!;
    const text = match[2]!.trim();
    const values = text === '' ? [] : text.split(' ').map(Number);
    expect(values, `${letter}${text}`).toHaveLength(ARITY[letter]!);
    for (const value of values) expect(Number.isFinite(value), `${letter}${text}`).toBe(true);
    // One decimal place at most, written without a needless zero.
    if (text !== '') expect(text).toMatch(/^-?(\d+|\d*\.\d)( -?(\d+|\d*\.\d))*$/);
    if (letter === 'M') subpaths.push([]);
    subpaths[subpaths.length - 1]!.push({ letter, values });
  }
  expect(consumed).toBe(d.length);
  for (const subpath of subpaths) {
    expect(subpath[0]!.letter).toBe('M');
    expect(subpath[subpath.length - 1]!.letter).toBe('Z');
  }
  return subpaths;
}

function parseSvg(svg: string): {
  width: number;
  height: number;
  viewBox: string;
  groups: Group[];
} {
  const root =
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="([^"]+)">\n/.exec(
      svg,
    );
  expect(root, svg.slice(0, 120)).not.toBeNull();
  expect(svg.endsWith('</svg>\n')).toBe(true);
  const groups: Group[] = [];
  for (const match of svg.matchAll(/<g ([^>]*)>\n([\s\S]*?)<\/g>/g)) {
    const attributes = match[1]!;
    const fill = /fill="(#[0-9a-f]{6})"/.exec(attributes)![1]!;
    const stroke = /stroke="(#[0-9a-f]{6})"/.exec(attributes)?.[1] ?? null;
    const paths: TracedPath[] = [];
    for (const line of match[2]!.trim().split('\n')) {
      const path = /^<path (fill-rule="evenodd" )?d="([^"]+)"\/>$/.exec(line);
      expect(path, line.slice(0, 80)).not.toBeNull();
      paths.push({ d: path![2]!, evenodd: Boolean(path![1]), subpaths: parsePath(path![2]!) });
    }
    groups.push({ fill, stroke, paths });
  }
  return { width: Number(root![1]), height: Number(root![2]), viewBox: root![3]!, groups };
}

/** A subpath as a closed polygon, each curve cut into straight pieces. */
function flatten(subpath: Command[], pieces = 12): [number, number][] {
  const points: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (const { letter, values } of subpath) {
    if (letter === 'M' || letter === 'L') {
      [x, y] = values as [number, number];
      points.push([x, y]);
    } else if (letter === 'C') {
      const [ax, ay, bx, by, ex, ey] = values as [number, number, number, number, number, number];
      for (let step = 1; step <= pieces; step += 1) {
        const t = step / pieces;
        const u = 1 - t;
        points.push([
          u * u * u * x + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex,
          u * u * u * y + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey,
        ]);
      }
      x = ex;
      y = ey;
    }
  }
  return points;
}

/** Signed area: positive when the polygon runs clockwise on screen. */
function signedArea(points: [number, number][]): number {
  let twice = 0;
  for (let index = 0; index < points.length; index += 1) {
    const [x0, y0] = points[index]!;
    const [x1, y1] = points[(index + 1) % points.length]!;
    twice += x0 * y1 - x1 * y0;
  }
  return twice / 2;
}

function crossings(points: [number, number][], px: number, py: number): number {
  let count = 0;
  for (let index = 0; index < points.length; index += 1) {
    const [x0, y0] = points[index]!;
    const [x1, y1] = points[(index + 1) % points.length]!;
    if (y0 > py !== y1 > py && px < x0 + ((py - y0) / (y1 - y0)) * (x1 - x0)) count += 1;
  }
  return count;
}

/**
 * The fill showing at the middle of every pixel: the last path that covers it, by the even-odd
 * rule (which is also what a path without holes amounts to). Strokes are not drawn.
 */
function render(svg: string, width: number, height: number): (string | null)[] {
  const { groups } = parseSvg(svg);
  const shapes = groups.flatMap((group) =>
    group.paths.map((path) => {
      const polygons = path.subpaths.map((subpath) => flatten(subpath));
      const xs = polygons.flat().map(([x]) => x);
      const ys = polygons.flat().map(([, y]) => y);
      return {
        fill: group.fill,
        polygons,
        box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const,
      };
    }),
  );
  const out: (string | null)[] = new Array<string | null>(width * height).fill(null);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = x + 0.5;
      const py = y + 0.5;
      for (const shape of shapes) {
        if (px < shape.box[0] || px > shape.box[2] || py < shape.box[1] || py > shape.box[3]) {
          continue;
        }
        let total = 0;
        for (const polygon of shape.polygons) total += crossings(polygon, px, py);
        if (total % 2 === 1) out[y * width + x] = shape.fill;
      }
    }
  }
  return out;
}

/** The share of pixels whose rendered fill is what `expected` says it should be. */
function agreement(
  svg: string,
  width: number,
  height: number,
  expected: (x: number, y: number) => string | null,
): number {
  const drawn = render(svg, width, height);
  let same = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) if (drawn[y * width + x] === expected(x, y)) same += 1;
  }
  return same / (width * height);
}

const allPaths = (svg: string) => parseSvg(svg).groups.flatMap((group) => group.paths);

/** The corners of a straight-edged outline, starting from the top-left one. */
function canonical(path: TracedPath): string {
  const points = flatten(path.subpaths[0]!);
  let first = 0;
  points.forEach(([x, y], index) => {
    const [bx, by] = points[first]!;
    if (y < by || (y === by && x < bx)) first = index;
  });
  return [...points.slice(first), ...points.slice(0, first)]
    .map((point) => point.join(','))
    .join(' ');
}
const lettersOf = (svg: string) =>
  new Set(allPaths(svg).flatMap((path) => path.subpaths.flat().map((command) => command.letter)));

/* ------------------------------------------------------------------------ */
/* Sizes, names and numbers                                                  */
/* ------------------------------------------------------------------------ */

describe('planWorkSize', () => {
  it('reduces a large picture to the working side, keeping its shape', () => {
    expect(planWorkSize({ width: 4000, height: 3000 })).toEqual({
      width: WORK_SIDE,
      height: 1152,
      unit: 1,
    });
    expect(planWorkSize({ width: 1536, height: 1536 })).toEqual({
      width: 1536,
      height: 1536,
      unit: 1,
    });
  });

  it('enlarges a small picture, at most four times', () => {
    const logo = planWorkSize({ width: 720, height: 720 });
    expect(logo).toMatchObject({ width: 1536, height: 1536 });
    expect(logo.unit).toBeCloseTo(1536 / 720, 6);
    expect(planWorkSize({ width: 64, height: 32 })).toEqual({ width: 256, height: 128, unit: 4 });
    expect(planWorkSize({ width: 1, height: 1 })).toEqual({ width: 4, height: 4, unit: 4 });
  });

  it('never plans more pixels than a trace takes, nor an empty side', () => {
    for (const size of [
      { width: 20000, height: 20000 },
      { width: 16384, height: 3 },
      { width: 1537, height: 1536 },
      { width: 100000, height: 1 },
    ]) {
      const work = planWorkSize(size);
      expect(work.width * work.height).toBeLessThanOrEqual(MAX_TRACE_PIXELS);
      expect(Math.max(work.width, work.height)).toBeLessThanOrEqual(WORK_SIDE);
      expect(Math.min(work.width, work.height)).toBeGreaterThanOrEqual(1);
    }
  });

  it('refuses a picture with no pixels', () => {
    for (const size of [
      { width: 0, height: 10 },
      { width: 10, height: 0 },
      { width: Number.NaN, height: 10 },
      { width: -5, height: 5 },
    ]) {
      expect(() => planWorkSize(size)).toThrow(new ToolError(s.noPicture));
    }
  });
});

describe('toleranceOf', () => {
  it('runs from 5 pixels at no detail to 0.3 at full detail', () => {
    expect(toleranceOf(0)).toBeCloseTo(5, 6);
    expect(toleranceOf(100)).toBeCloseTo(0.3, 6);
    expect(toleranceOf(75)).toBeGreaterThan(0.5);
    expect(toleranceOf(75)).toBeLessThan(0.7);
  });

  it('falls steadily as detail rises, and clamps what is out of range', () => {
    for (let detail = 1; detail <= 100; detail += 1) {
      expect(toleranceOf(detail)).toBeLessThan(toleranceOf(detail - 1));
    }
    expect(toleranceOf(-40)).toBe(toleranceOf(0));
    expect(toleranceOf(900)).toBe(toleranceOf(100));
  });

  it('allows more on an enlarged picture, which has the room', () => {
    expect(toleranceOf(75, 1)).toBe(toleranceOf(75, 2));
    expect(toleranceOf(75, 4)).toBeCloseTo(toleranceOf(75) * 2, 6);
  });
});

describe('formatTenths', () => {
  it('writes a coordinate as briefly as SVG allows', () => {
    expect(formatTenths(120)).toBe('12');
    expect(formatTenths(35)).toBe('3.5');
    expect(formatTenths(5)).toBe('.5');
    expect(formatTenths(-5)).toBe('-.5');
    expect(formatTenths(-120)).toBe('-12');
    expect(formatTenths(-123)).toBe('-12.3');
    expect(formatTenths(0)).toBe('0');
    expect(formatTenths(15361)).toBe('1536.1');
  });

  it('reads back as the number it was given', () => {
    for (let value = -250; value <= 250; value += 1) {
      expect(Number(formatTenths(value))).toBeCloseTo(value / 10, 9);
    }
  });
});

describe('svgName', () => {
  it('swaps the extension for .svg', () => {
    expect(svgName('logo.png')).toBe('logo.svg');
    expect(svgName('photo.JPEG')).toBe('photo.svg');
    expect(svgName('archive.tar.gz')).toBe('archive.tar.svg');
    expect(svgName('no-extension')).toBe('no-extension.svg');
    expect(svgName('Ünïcödé 徽标 🎨.webp')).toBe('Ünïcödé 徽标 🎨.svg');
  });

  it('names a file that has no name of its own', () => {
    expect(svgName('.png')).toBe('traced.svg');
    expect(svgName('')).toBe('traced.svg');
    expect(svgName('   ')).toBe('traced.svg');
  });
});

describe('codeExcerpt', () => {
  it('shows a short file whole and the start of a long one', () => {
    expect(codeExcerpt('<svg/>')).toEqual({ text: '<svg/>', cut: false });
    const long = 'x'.repeat(100);
    expect(codeExcerpt(long, 100)).toEqual({ text: long, cut: false });
    expect(codeExcerpt(long, 40)).toEqual({ text: 'x'.repeat(40), cut: true });
  });
});

/* ------------------------------------------------------------------------ */
/* Classifying pixels                                                        */
/* ------------------------------------------------------------------------ */

const color = ([r, g, b]: Rgb): PaletteColor => ({ r, g, b, hex: hexOf([r, g, b]) });

describe('classify', () => {
  it('weighs brightness as the eye does', () => {
    expect(luma(255, 255, 255)).toBe(255);
    expect(luma(0, 0, 0)).toBe(0);
    expect(luma(255, 0, 0)).toBeCloseTo(76.245, 3);
    expect(luma(0, 255, 0)).toBeCloseTo(149.685, 3);
    expect(luma(0, 0, 255)).toBeCloseTo(29.07, 3);
  });

  it('turns a picture gray and keeps its transparency', () => {
    const gray = toGray(new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 40]));
    expect([...gray]).toEqual([76, 76, 76, 255, 29, 29, 29, 40]);
  });

  it('softens noise without letting empty pixels bleed in', () => {
    // One bright pixel in a dark field; the corner pixel is empty and pure red.
    const image = picture(3, 3, (x, y) =>
      x === 2 && y === 2 ? [255, 0, 0, 0] : x === 1 && y === 1 ? solid(WHITE) : solid(BLACK),
    );
    const out = soften(image.data, 3, 3);
    // Center: 4 of 15 parts white (the empty corner's weight of 1 is left out).
    expect(out[(1 * 3 + 1) * 4]).toBe(Math.round((255 * 4) / 15));
    expect(out[(1 * 3 + 1) * 4 + 1]).toBe(Math.round((255 * 4) / 15));
    // The empty pixel stays empty and gives nothing.
    expect(out[(2 * 3 + 2) * 4 + 3]).toBe(0);
  });

  it('calls a color a blend only when it lies between the two', () => {
    const gray = color([128, 128, 128]);
    expect(isBlend(gray, color(BLACK), color(WHITE))).toBe(true);
    expect(isBlend(color([100, 45, 115]), color(RED), color(BLUE))).toBe(true);
    expect(isBlend(color(GREEN), color(RED), color(BLUE))).toBe(false);
    // Almost one of the two ends is that end, not a blend.
    expect(isBlend(color([250, 250, 250]), color(BLACK), color(WHITE))).toBe(false);
    expect(isBlend(gray, color(WHITE), color(WHITE))).toBe(false);
  });

  it('finds the colors of flat artwork exactly, however many it may use', () => {
    // Three flat colors with soft edges between them.
    const image = picture(60, 40, (x) => {
      if (x < 19) return solid(RED);
      if (x < 21) return mix(RED, WHITE, (x - 18.5) / 2);
      if (x < 39) return solid(WHITE);
      if (x < 41) return mix(WHITE, BLUE, (x - 38.5) / 2);
      return solid(BLUE);
    });
    for (const count of [3, 6, 16]) {
      const palette = choosePalette(image.data, 60, 40, count);
      expect(palette.map((entry) => entry.hex).sort()).toEqual(
        [hexOf(RED), hexOf(WHITE), hexOf(BLUE)].sort(),
      );
    }
    expect(choosePalette(image.data, 60, 40, 2)).toHaveLength(2);
  });

  it('does not mistake the patches of an enlarged soft edge for areas of color', () => {
    // Red beside blue with one mixed pixel between them, enlarged four times without smoothing:
    // the mix is now a strip four pixels wide and perfectly even.
    const image = picture(80, 40, (x) =>
      x < 36 ? solid(RED) : x < 40 ? solid([110, 45, 115]) : solid(BLUE),
    );
    // Taken at face value it is a third color; knowing the enlargement, it is an edge.
    expect(choosePalette(image.data, 80, 40, 6, 1)).toHaveLength(3);
    expect(
      choosePalette(image.data, 80, 40, 6, 4)
        .map((entry) => entry.hex)
        .sort(),
    ).toEqual([hexOf(RED), hexOf(BLUE)].sort());
  });

  it('gives a small area of its own color a place before splitting a large one', () => {
    // A large field of slightly uneven gold and a few white pixels.
    const image = picture(80, 80, (x, y) =>
      x >= 36 && x < 44 && y >= 36 && y < 44
        ? solid(WHITE)
        : solid([244 - (x % 2) * 3, 183 - (y % 2) * 3, 64]),
    );
    const palette = choosePalette(image.data, 80, 80, 2);
    expect(palette).toHaveLength(2);
    expect(palette.map((entry) => entry.hex)).toContain('#ffffff');
  });

  it('finds a thin line that never forms a flat area of its own', () => {
    // A two-pixel soft black line on white: no pixel of it is flat.
    const image = picture(40, 40, (x) =>
      x === 19 || x === 20
        ? solid([30, 30, 30])
        : x === 18 || x === 21
          ? solid([150, 150, 150])
          : solid(WHITE),
    );
    const palette = choosePalette(image.data, 40, 40, 4);
    expect(palette[0]!.hex).toBe('#ffffff');
    expect(palette.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...palette.map((entry) => entry.r))).toBeLessThan(100);
  });

  it('has no palette for a picture with nothing solid in it', () => {
    expect(choosePalette(picture(4, 4, () => CLEAR).data, 4, 4, 6)).toEqual([]);
  });

  it('gives each solid pixel its nearest color and leaves empty ones alone', () => {
    const palette = [color(BLACK), color(WHITE)];
    const image = picture(
      4,
      1,
      (x) => [solid([10, 10, 10]), solid([240, 240, 240]), CLEAR, solid([120, 120, 120])][x]!,
    );
    expect([...assignLabels(image.data, palette)]).toEqual([1, 2, 0, 1]);
    expect([...assignLabels(image.data, [])]).toEqual([0, 0, 0, 0]);
  });

  it('reads a soft-edge pixel as a mix of two colors, not as a third that happens to be near', () => {
    const navy: Rgb = [17, 24, 39];
    const orange: Rgb = [217, 72, 15];
    const palette = [color(WHITE), color(navy), color(orange)];
    // Half navy, half white: nearest to orange by distance alone, but orange is not in it.
    const half = mix(WHITE, navy, 0.5);
    const mostlyWhite = mix(WHITE, navy, 0.3);
    const mostlyNavy = mix(WHITE, navy, 0.7);
    const image = picture(
      5,
      1,
      (x) => [half, mostlyWhite, mostlyNavy, solid(orange), solid([200, 80, 30])][x]!,
    );
    const labels = [...assignLabels(image.data, palette)];
    expect(labels[0]).not.toBe(3);
    expect(labels.slice(1)).toEqual([1, 2, 3, 3]);
  });

  it('thresholds to ink, and never inks an empty pixel', () => {
    const image = picture(
      4,
      1,
      (x) => [solid([100, 100, 100]), solid([200, 200, 200]), CLEAR, solid(WHITE)][x]!,
    );
    expect([...classifyInk(image.data, 128, false).labels]).toEqual([1, 0, 0, 0]);
    expect([...classifyInk(image.data, 128, true).labels]).toEqual([0, 1, 0, 1]);
    // The threshold itself is paper: ink is strictly darker.
    expect([...classifyInk(image.data, 100, false).labels]).toEqual([0, 0, 0, 0]);
    expect([...classifyInk(image.data, 101, false).labels]).toEqual([1, 0, 0, 0]);
    expect(classifyInk(image.data, 128, false).palette).toEqual([color(BLACK)]);
  });

  describe('mergeBlends', () => {
    const palette = [color(BLACK), color(WHITE), color([128, 128, 128]), color(RED)];
    /** A row of labels repeated down `height` lines, with pixels of each label's own color. */
    const strip = (row: number[], height = 12) => {
      const width = row.length;
      const labels = new Uint8Array(width * height);
      const rgba = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y += 1) {
        row.forEach((label, x) => {
          labels[y * width + x] = label;
          const { r, g, b } = palette[label - 1]!;
          rgba.set([r, g, b, 255], (y * width + x) * 4);
        });
      }
      return { labels, rgba, width, height };
    };
    const rowOf = (labels: Uint8Array, width: number) => [...labels.subarray(0, width)];
    const run = (label: number, length: number) => new Array<number>(length).fill(label);

    it('removes the gray band a soft edge leaves between black and white', () => {
      const { labels, rgba, width, height } = strip([...run(1, 8), 3, 3, ...run(2, 8)]);
      const merged = rowOf(mergeBlends(labels, rgba, palette, width, height, 3), width);
      expect(merged).not.toContain(3);
      expect(
        merged.filter((label) => label === 1).length + merged.filter((label) => label === 2).length,
      ).toBe(18);
    });

    it('keeps a thin line with the same color on both sides', () => {
      const row = [...run(2, 8), 3, 3, ...run(2, 8)];
      const { labels, rgba, width, height } = strip(row);
      expect(rowOf(mergeBlends(labels, rgba, palette, width, height, 3), width)).toEqual(row);
    });

    it('keeps a thin line of a color that is its own', () => {
      // Red between black and white is no blend of them, and its pixels are truly red.
      const row = [...run(1, 8), 4, 4, ...run(2, 8)];
      const { labels, rgba, width, height } = strip(row);
      expect(rowOf(mergeBlends(labels, rgba, palette, width, height, 3), width)).toEqual(row);
    });

    it('removes a thin fringe that is nowhere quite its own color', () => {
      const row = [...run(1, 8), 4, 4, ...run(2, 8)];
      const { labels, rgba, width, height } = strip(row);
      // The "red" strip is really a muddy mix that was merely nearest to red.
      for (let y = 0; y < height; y += 1) {
        rgba.set([150, 90, 90, 255], (y * width + 8) * 4);
        rgba.set([150, 90, 90, 255], (y * width + 9) * 4);
      }
      expect(rowOf(mergeBlends(labels, rgba, palette, width, height, 3), width)).not.toContain(4);
    });

    it('leaves a band wider than its reach alone', () => {
      const row = [...run(1, 8), ...run(3, 6), ...run(2, 8)];
      const { labels, rgba, width, height } = strip(row);
      expect(rowOf(mergeBlends(labels, rgba, palette, width, height, 3), width)).toEqual(row);
    });

    it('has nothing to do with fewer than three colors', () => {
      const labels = new Uint8Array([1, 2, 1, 2]);
      expect(mergeBlends(labels, new Uint8ClampedArray(16), palette.slice(0, 2), 4, 1, 3)).toBe(
        labels,
      );
    });
  });

  describe('despeckle', () => {
    const map = (rows: string[]) => ({
      labels: Uint8Array.from(rows.join('').split('').map(Number)),
      width: rows[0]!.length,
      height: rows.length,
    });
    const text = (labels: Uint8Array, width: number) =>
      [...labels].join('').match(new RegExp(`.{${width}}`, 'g'));

    it('merges a small blob into what surrounds it', () => {
      const { labels, width, height } = map(['11111', '11211', '11111', '11111']);
      expect(text(despeckle(labels, width, height, 2), width)).toEqual([
        '11111',
        '11111',
        '11111',
        '11111',
      ]);
    });

    it('keeps a blob that is large enough, and does nothing at zero', () => {
      const rows = ['11111', '12211', '12211', '11111'];
      const { labels, width, height } = map(rows);
      expect(text(despeckle(labels, width, height, 4), width)).toEqual(rows);
      expect(despeckle(labels, width, height, 0)).toBe(labels);
      expect(text(despeckle(labels, width, height, 5), width)).toEqual([
        '11111',
        '11111',
        '11111',
        '11111',
      ]);
    });

    it('erases a speck that sits on nothing, and fills a pinhole', () => {
      const speck = map(['0000', '0100', '0000']);
      expect(text(despeckle(speck.labels, 4, 3, 3), 4)).toEqual(['0000', '0000', '0000']);
      const pinhole = map(['1111', '1011', '1111']);
      expect(text(despeckle(pinhole.labels, 4, 3, 3), 4)).toEqual(['1111', '1111', '1111']);
    });

    it('counts a diagonal line as one shape, not a row of specks', () => {
      const rows = ['10000', '01000', '00100', '00010', '00001'];
      const { labels, width, height } = map(rows);
      expect(text(despeckle(labels, width, height, 4), width)).toEqual(rows);
    });

    it('gives a speck between two colors to the one it touches most', () => {
      const { labels, width, height } = map(['11122', '11322', '11122']);
      // The speck has one side on 2 and three on 1.
      expect(text(despeckle(labels, width, height, 2), width)).toEqual(['11122', '11122', '11122']);
    });

    it('settles two specks side by side', () => {
      const { labels, width, height } = map(['111111', '112311', '111111']);
      expect(text(despeckle(labels, width, height, 2), width)).toEqual([
        '111111',
        '111111',
        '111111',
      ]);
    });

    it('leaves a picture that is all one small shape alone', () => {
      const { labels, width, height } = map(['11', '11']);
      expect(text(despeckle(labels, width, height, 50), width)).toEqual(['11', '11']);
    });
  });

  it('names the label most of the frame is made of', () => {
    const labels = Uint8Array.from('1111' + '1221' + '1221' + '1111', Number);
    expect(frameLabel(labels, 4, 4)).toBe(1);
    expect(frameLabel(Uint8Array.from('0000' + '0110' + '0000', Number), 4, 3)).toBe(0);
    expect(frameLabel(Uint8Array.from('2', Number), 1, 1)).toBe(2);
    expect(frameLabel(Uint8Array.from('1222', Number), 4, 1)).toBe(2);
  });
});

/* ------------------------------------------------------------------------ */
/* Boundaries                                                                */
/* ------------------------------------------------------------------------ */

describe('traceContours', () => {
  const map = (rows: string[]) => ({
    labels: Uint8Array.from(rows.join('').split('').map(Number)),
    width: rows[0]!.length,
    height: rows.length,
  });

  it('walks a single pixel clockwise', () => {
    const { segments, loops } = traceContours(Uint8Array.from([1]), 1, 1);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ closed: true, left: 0, right: 1, lens: [1, 1, 1, 1] });
    expect(loops).toEqual([{ parts: [0], label: 1, area2: 2, pixel: 0 }]);
  });

  it('gives a ring an outline and a hole that runs the other way', () => {
    const { labels, width, height } = map(['11111', '10001', '10001', '11111']);
    const { segments, loops } = traceContours(labels, width, height);
    expect(segments).toHaveLength(2);
    expect(loops.map((loop) => loop.area2).sort((a, b) => a - b)).toEqual([-12, 40]);
    expect(loops.every((loop) => loop.label === 1)).toBe(true);
  });

  it('cuts boundaries where three labels meet, and shares each piece', () => {
    const { labels, width, height } = map(['1122', '1122', '3333']);
    const { segments, loops } = traceContours(labels, width, height);
    // Junctions at (2,0), (0,2), (2,2) and (4,2); six pieces between them.
    expect(segments.every((segment) => !segment.closed)).toBe(true);
    expect(segments).toHaveLength(6);
    expect(loops).toHaveLength(3);
    // Every piece between two labels is in exactly two loops, once each way.
    const uses = new Map<number, number[]>();
    for (const loop of loops) {
      for (const part of loop.parts)
        uses.set(part >> 1, [...(uses.get(part >> 1) ?? []), part & 1]);
    }
    segments.forEach((segment, index) => {
      const expected = segment.left > 0 && segment.right > 0 ? [0, 1] : [segment.right > 0 ? 0 : 1];
      expect((uses.get(index) ?? []).sort()).toEqual(expected);
    });
  });

  it('treats pixels that touch only at a corner as separate shapes', () => {
    const { labels, width, height } = map(['10', '01']);
    const { loops } = traceContours(labels, width, height);
    expect(loops).toHaveLength(2);
    expect(loops.map((loop) => loop.area2)).toEqual([2, 2]);
    expect(numberShapes(labels, width, height).areas).toEqual([1, 1]);
  });

  it('accounts for every pixel: the loops of a label enclose exactly its area', () => {
    let seed = 20261207;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let round = 0; round < 30; round += 1) {
      const width = 3 + Math.floor(random() * 14);
      const height = 3 + Math.floor(random() * 14);
      const kinds = 1 + Math.floor(random() * 4);
      const labels = Uint8Array.from({ length: width * height }, () =>
        Math.floor(random() * (kinds + 1)),
      );
      const { segments, loops } = traceContours(labels, width, height);
      const enclosed = new Map<number, number>();
      for (const loop of loops) {
        enclosed.set(loop.label, (enclosed.get(loop.label) ?? 0) + loop.area2 / 2);
        // The pixel a loop names is one of its shape's.
        expect(labels[loop.pixel]).toBe(loop.label);
      }
      for (let label = 1; label <= kinds; label += 1) {
        const pixels = labels.filter((value) => value === label).length;
        expect(enclosed.get(label) ?? 0).toBe(pixels);
      }
      // One outline per shape; every other loop is a hole.
      const { areas } = numberShapes(labels, width, height);
      expect(loops.filter((loop) => loop.area2 > 0)).toHaveLength(areas.length);
      // Every side of every piece that faces a label is walked exactly once.
      const walked = loops.flatMap((loop) => loop.parts).sort((a, b) => a - b);
      const due = segments
        .flatMap((segment, index) => [
          ...(segment.right > 0 ? [index * 2] : []),
          ...(segment.left > 0 ? [index * 2 + 1] : []),
        ])
        .sort((a, b) => a - b);
      expect(walked).toEqual(due);
    }
  });

  it('numbers shapes joined along their sides', () => {
    const { labels, width, height } = map(['1102', '0102', '1100']);
    const { shape, areas } = numberShapes(labels, width, height);
    expect(areas).toEqual([5, 2]);
    expect([...shape]).toEqual([0, 0, -1, 1, -1, 0, -1, 1, 0, 0, -1, -1]);
  });
});

/* ------------------------------------------------------------------------ */
/* Lines and curves                                                          */
/* ------------------------------------------------------------------------ */

describe('curves', () => {
  const ring = (labels: Uint8Array, width: number, height: number) =>
    traceContours(labels, width, height).segments[0]!;
  const fit = { tolerance: 0.6, smoothing: 0.5, unit: 1, width: 100, height: 100 };

  it('keeps the exact corners of a rectangle', () => {
    const labels = new Uint8Array(20 * 14);
    for (let y = 2; y < 12; y += 1) labels.fill(1, y * 20 + 3, y * 20 + 17);
    const segment = ring(labels, 20, 14);
    const { xs, ys } = chainOf(segment);
    const corners = [
      [3, 2],
      [17, 2],
      [17, 12],
      [3, 12],
    ];
    for (const [x, y] of corners) {
      expect(xs.some((value, index) => value === x && ys[index] === y)).toBe(true);
    }
    for (const smoothing of [0, 0.5, 0.75]) {
      const curve = fitSegment(segment, { ...fit, smoothing })!;
      // Four straight sides, until smoothing asks for more than a right angle.
      expect(curve.control.every(Number.isNaN)).toBe(true);
      const points = new Set<string>();
      for (let index = 0; index < curve.on.length; index += 2) {
        points.add(`${curve.on[index]},${curve.on[index + 1]}`);
      }
      expect([...points].sort()).toEqual(['170,120', '170,20', '30,120', '30,20']);
    }
  });

  it('straightens a pixel staircase into a line of points', () => {
    // A 45° edge: the middles of its unit steps lie on one straight line.
    const labels = new Uint8Array(12 * 12);
    for (let y = 0; y < 12; y += 1) labels.fill(1, y * 12, y * 12 + y + 1);
    const { xs, ys } = chainOf(ring(labels, 12, 12));
    const stairs = xs
      .map((x, index) => [x, ys[index]!] as const)
      .filter(([x, y]) => x > 1 && x < 11 && y > 0.5 && y < 10.5 && x !== Math.floor(x));
    expect(stairs.length).toBeGreaterThan(6);
    for (const [x, y] of stairs) expect(x - y).toBeCloseTo(0.5, 9);
  });

  it('simplifies within its tolerance and no further', () => {
    const xs = [0, 1, 2, 3, 4, 5, 6];
    const ys = [0, 0.2, -0.2, 0.1, 3, 0.1, 0];
    expect(simplify(xs, ys, 0.5)).toEqual([0, 3, 4, 5, 6]);
    expect(simplify(xs, ys, 5)).toEqual([0, 6]);
    expect(simplify([0, 1], [0, 1], 1)).toEqual([0, 1]);
    expect(simplify([4], [4], 1)).toEqual([0]);
  });

  it('asks for a sharper turn before keeping a corner as smoothing rises', () => {
    expect(cornerAngle(0)).toBeCloseTo((10 * Math.PI) / 180, 9);
    expect(cornerAngle(1)).toBeCloseTo((120 * Math.PI) / 180, 9);
    expect(cornerAngle(0.5)).toBeLessThan(Math.PI / 4);
    for (let step = 1; step <= 10; step += 1) {
      expect(cornerAngle(step / 10)).toBeGreaterThan(cornerAngle((step - 1) / 10));
    }
  });

  it('fits a disc with a few curves that stay on the circle', () => {
    const size = 120;
    const labels = new Uint8Array(size * size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (Math.hypot(x + 0.5 - 60, y + 0.5 - 60) < 45) labels[y * size + x] = 1;
      }
    }
    const curve = fitSegment(ring(labels, size, size), { ...fit, width: size, height: size })!;
    const pieces = curve.control.length / 4;
    expect(pieces).toBeGreaterThanOrEqual(2);
    expect(pieces).toBeLessThanOrEqual(12);
    expect(curve.control.some(Number.isNaN)).toBe(false);
    // It closes.
    expect(curve.on.slice(-2)).toEqual(curve.on.slice(0, 2));
    // Every point along every curve is within a pixel of the true circle.
    for (let piece = 0; piece < pieces; piece += 1) {
      const [x0, y0, x3, y3] = curve.on.slice(piece * 2, piece * 2 + 4) as [
        number,
        number,
        number,
        number,
      ];
      const [x1, y1, x2, y2] = curve.control.slice(piece * 4, piece * 4 + 4) as [
        number,
        number,
        number,
        number,
      ];
      for (let step = 0; step <= 10; step += 1) {
        const t = step / 10;
        const u = 1 - t;
        const x = (u ** 3 * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3 * x3) / 10;
        const y = (u ** 3 * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 * y3) / 10;
        expect(Math.abs(Math.hypot(x - 60, y - 60) - 45)).toBeLessThan(1);
      }
    }
  });

  it('drops a ring thinner than its tolerance', () => {
    const labels = new Uint8Array(30 * 5);
    labels.fill(1, 2 * 30 + 4, 2 * 30 + 24);
    const hairline = ring(labels, 30, 5);
    expect(fitSegment(hairline, { ...fit, tolerance: 2 })).toBeNull();
    expect(fitSegment(hairline, { ...fit, tolerance: 0.3 })).not.toBeNull();
  });
});

/* ------------------------------------------------------------------------ */
/* The whole trace                                                           */
/* ------------------------------------------------------------------------ */

const square = picture(32, 32, (x, y) =>
  x >= 8 && x < 24 && y >= 8 && y < 24 ? solid(BLACK) : CLEAR,
);

const inDonut = (x: number, y: number) => {
  const distance = Math.hypot(x - 40, y - 40);
  return distance < 30 && distance > 14;
};
/** A red ring on a transparent ground, with anti-aliased edges in its alpha. */
const donut = picture(
  80,
  80,
  (x, y) => [...RED, Math.round(coverage(x, y, inDonut) * 255)] as const,
);
/** The same ring, opaque, on white. */
const donutOnWhite = picture(80, 80, (x, y) => mix(WHITE, RED, coverage(x, y, inDonut)));

describe('traceImage: solid shapes', () => {
  it('traces a square to its four corners, exactly', () => {
    const result = traceImage(square, { ...INK, smoothing: 0 });
    expect(result.svg).toBe(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">',
        '<g fill="#000000">',
        '<path d="M8 8L24 8L24 24L8 24Z"/>',
        '</g>',
        '</svg>',
        '',
      ].join('\n'),
    );
    expect(result).toMatchObject({
      paths: 1,
      nodes: 4,
      colors: ['#000000'],
      background: null,
      width: 32,
      height: 32,
      outline: 'M8 8L24 8L24 24L8 24Z',
    });
    expect(result.bytes).toBe(result.svg.length);
  });

  it('keeps a square square until smoothing asks for more than a right angle', () => {
    for (const smoothing of [1, 50, 80]) {
      expect(allPaths(traceImage(square, { ...INK, smoothing }).svg)[0]!.d).toBe(
        'M8 8L24 8L24 24L8 24Z',
      );
    }
  });

  it('gives the same square in color mode, in the square’s own color', () => {
    const blue = picture(32, 32, (x, y) =>
      x >= 8 && x < 24 && y >= 8 && y < 24 ? solid(BLUE) : CLEAR,
    );
    const { groups } = parseSvg(traceImage(blue, DEFAULTS).svg);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ fill: hexOf(BLUE), stroke: null });
    expect(groups[0]!.paths.map((path) => path.d)).toEqual(['M8 8L24 8L24 24L8 24Z']);
  });

  it('covers the whole frame for a picture of one color', () => {
    const flat = picture(20, 10, () => solid(GREEN));
    const result = traceImage(flat, DEFAULTS);
    expect(allPaths(result.svg).map((path) => path.d)).toEqual(['M0 0L20 0L20 10L0 10Z']);
    expect(result.colors).toEqual([hexOf(GREEN)]);
  });

  it('traces a single pixel', () => {
    const dot = picture(1, 1, () => solid(RED));
    const result = traceImage(dot, EXACT);
    expect(result.paths).toBe(1);
    expect(result.colors).toEqual([hexOf(RED)]);
    expect(agreement(result.svg, 1, 1, () => hexOf(RED))).toBe(1);
  });

  it('is the same every time', () => {
    expect(traceImage(donutOnWhite, DEFAULTS).svg).toBe(traceImage(donutOnWhite, DEFAULTS).svg);
  });
});

describe('traceImage: holes', () => {
  it('writes a ring as an outline and a hole, filled even-odd', () => {
    const result = traceImage(donut, DEFAULTS);
    const { groups } = parseSvg(result.svg);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.fill).toBe(hexOf(RED));
    expect(groups[0]!.paths).toHaveLength(1);
    const ring = groups[0]!.paths[0]!;
    expect(ring.evenodd).toBe(true);
    expect(ring.subpaths).toHaveLength(2);
    const [outer, hole] = ring.subpaths.map((subpath) => signedArea(flatten(subpath)));
    // The outline runs clockwise and the hole the other way.
    expect(outer).toBeGreaterThan(0);
    expect(hole).toBeLessThan(0);
    expect(outer!).toBeCloseTo(Math.PI * 30 * 30, -2);
    expect(-hole!).toBeCloseTo(Math.PI * 14 * 14, -2);
    expect(Math.abs(outer! + hole! - Math.PI * (900 - 196)) / (Math.PI * 704)).toBeLessThan(0.02);
    expect(result.svg).toContain('fill-rule="evenodd"');
  });

  it('leaves the hole empty and the ring full', () => {
    const result = traceImage(donut, DEFAULTS);
    const drawn = render(result.svg, 80, 80);
    expect(drawn[40 * 80 + 40]).toBeNull();
    expect(drawn[40 * 80 + 62]).toBe(hexOf(RED));
    expect(drawn[2 * 80 + 2]).toBeNull();
    expect(
      agreement(result.svg, 80, 80, (x, y) => (inDonut(x + 0.5, y + 0.5) ? hexOf(RED) : null)),
    ).toBeGreaterThanOrEqual(0.985);
  });

  it('writes no fill rule for a shape without a hole', () => {
    expect(traceImage(square, INK).svg).not.toContain('fill-rule');
  });

  it('gives a shape inside a hole a path of its own', () => {
    // A ring with a dot in its middle, all one color.
    const target = picture(60, 60, (x, y) => {
      const distance = Math.hypot(x + 0.5 - 30, y + 0.5 - 30);
      return distance < 6 || (distance > 16 && distance < 26) ? solid(BLACK) : CLEAR;
    });
    const result = traceImage(target, INK);
    const paths = allPaths(result.svg);
    expect(paths).toHaveLength(2);
    // The largest first: the ring with its hole, then the dot.
    expect(paths.map((path) => path.evenodd)).toEqual([true, false]);
    expect(result.paths).toBe(2);
    const drawn = render(result.svg, 60, 60);
    expect(drawn[30 * 60 + 30]).toBe('#000000');
    expect(drawn[30 * 60 + 41]).toBeNull();
    expect(drawn[30 * 60 + 51]).toBe('#000000');
  });
});

describe('traceImage: color', () => {
  it('draws each color once, the largest area first, with exact colors', () => {
    const result = traceImage(donutOnWhite, DEFAULTS);
    const { groups } = parseSvg(result.svg);
    expect(groups.map((group) => group.fill)).toEqual(['#ffffff', hexOf(RED)]);
    expect(result.colors).toEqual(['#ffffff', hexOf(RED)]);
    // White: the ground with a round hole in it, and the disc inside the ring.
    expect(groups[0]!.paths.map((path) => path.evenodd)).toEqual([true, false]);
    expect(groups[1]!.paths.map((path) => path.evenodd)).toEqual([true]);
    expect(result.paths).toBe(3);
  });

  it('outlines shapes in their own color only when colors can touch', () => {
    const { groups } = parseSvg(traceImage(donutOnWhite, DEFAULTS).svg);
    for (const group of groups) expect(group.stroke).toBe(group.fill);
    expect(traceImage(donutOnWhite, DEFAULTS).svg).toContain(
      'stroke-width="1" stroke-linejoin="round"',
    );
    expect(traceImage(donut, DEFAULTS).svg).not.toContain('stroke');
    expect(traceImage(square, INK).svg).not.toContain('stroke');
  });

  it('makes neighbors share one edge: the hole in the ground is the ring’s outline, reversed', () => {
    const { groups } = parseSvg(traceImage(donutOnWhite, DEFAULTS).svg);
    const pointsOf = (subpath: Command[]) =>
      subpath
        .filter((command) => command.letter !== 'Z')
        .map((command) => command.values.slice(-2).join(','));
    const groundHole = pointsOf(groups[0]!.paths[0]!.subpaths[1]!);
    const ringOutline = pointsOf(groups[1]!.paths[0]!.subpaths[0]!);
    expect(new Set(groundHole)).toEqual(new Set(ringOutline));
    expect(groundHole.length).toBe(ringOutline.length);
    const discOutline = pointsOf(groups[0]!.paths[1]!.subpaths[0]!);
    const ringHole = pointsOf(groups[1]!.paths[0]!.subpaths[1]!);
    expect(new Set(discOutline)).toEqual(new Set(ringHole));
  });

  it('leaves no gap between shapes: every pixel is covered', () => {
    const result = traceImage(donutOnWhite, DEFAULTS);
    expect(render(result.svg, 80, 80)).not.toContain(null);
    expect(
      agreement(result.svg, 80, 80, (x, y) => (inDonut(x + 0.5, y + 0.5) ? hexOf(RED) : '#ffffff')),
    ).toBeGreaterThanOrEqual(0.985);
  });

  const flag = picture(90, 60, (x) => (x < 30 ? solid(RED) : x < 60 ? solid(WHITE) : solid(BLUE)));

  it('uses as many colors as the picture has, when allowed more', () => {
    for (const colors of [3, 6, 16]) {
      const result = traceImage(flag, { ...DEFAULTS, colors });
      expect([...result.colors].sort()).toEqual([hexOf(RED), hexOf(WHITE), hexOf(BLUE)].sort());
      // A loop that passes a junction may start there: the rectangles are compared as shapes.
      expect(
        allPaths(result.svg)
          .map((path) => canonical(path))
          .sort(),
      ).toEqual(['0,0 30,0 30,60 0,60', '30,0 60,0 60,60 30,60', '60,0 90,0 90,60 60,60'].sort());
    }
  });

  it('reduces to the number of colors asked for', () => {
    const result = traceImage(flag, { ...DEFAULTS, colors: 2 });
    expect(result.colors).toHaveLength(2);
    expect(render(result.svg, 90, 60)).not.toContain(null);
  });

  it('does not turn a soft edge into an outline of a third color', () => {
    // Black and white with a soft edge between them, and a patch of true gray elsewhere.
    const image = picture(80, 60, (x, y) => {
      if (x >= 60 && y >= 40) return solid([128, 128, 128]);
      if (x < 29) return solid(BLACK);
      if (x < 32) return mix(BLACK, WHITE, (x - 28.5) / 3);
      return solid(WHITE);
    });
    const result = traceImage(image, { ...DEFAULTS, speckle: 0 });
    expect([...result.colors].sort()).toEqual(['#000000', '#808080', '#ffffff']);
    // Three shapes: no gray sliver runs down the edge between black and white.
    expect(result.paths).toBe(3);
  });

  it('softens noise first when asked, and so finds fewer shapes', () => {
    let seed = 99;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const noisy = picture(96, 96, (x) => {
      const base = x < 48 ? 60 : 190;
      const value = base + (random() - 0.5) * 150;
      return [value, value, value, 255];
    });
    const rough = traceImage(noisy, { ...DEFAULTS, colors: 2, speckle: 0 });
    const cleaned = traceImage(noisy, { ...DEFAULTS, colors: 2, speckle: 0, clean: true });
    expect(cleaned.paths).toBeLessThan(rough.paths);
    expect(cleaned.bytes).toBeLessThan(rough.bytes);
  });
});

describe('traceImage: black and white', () => {
  const card = picture(40, 40, (x, y) =>
    x >= 10 && x < 30 && y >= 10 && y < 30 ? solid([100, 100, 100]) : solid([200, 200, 200]),
  );
  const INNER = 'M10 10L30 10L30 30L10 30Z';

  it('inks what is darker than the threshold', () => {
    const result = traceImage(card, INK);
    expect(result.colors).toEqual(['#000000']);
    expect(allPaths(result.svg).map((path) => path.d)).toEqual([INNER]);
  });

  it('moves with the threshold: nothing below the ink, everything above the paper', () => {
    const none = traceImage(card, { ...INK, threshold: 90 });
    expect(none).toMatchObject({ paths: 0, colors: [], nodes: 0, outline: '' });
    expect(none.svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">\n</svg>\n',
    );
    const all = traceImage(card, { ...INK, threshold: 220 });
    expect(allPaths(all.svg).map((path) => path.d)).toEqual(['M0 0L40 0L40 40L0 40Z']);
  });

  it('inverts to trace the light parts', () => {
    const result = traceImage(card, { ...INK, invert: true });
    const paths = allPaths(result.svg);
    expect(paths).toHaveLength(1);
    expect(paths[0]).toMatchObject({
      evenodd: true,
      d: `M0 0L40 0L40 40L0 40Z${INNER.replace('L30 10L30 30L10 30', 'L10 30L30 30L30 10')}`,
    });
    expect(result.colors).toEqual(['#000000']);
  });

  it('never inks a transparent pixel, inverted or not', () => {
    const logo = picture(40, 40, (x, y) =>
      x >= 10 && x < 30 && y >= 10 && y < 30 ? solid(WHITE) : CLEAR,
    );
    expect(traceImage(logo, INK).paths).toBe(0);
    expect(allPaths(traceImage(logo, { ...INK, invert: true }).svg).map((path) => path.d)).toEqual([
      INNER,
    ]);
  });

  it('ignores the color settings', () => {
    const plain = traceImage(card, INK).svg;
    expect(
      traceImage(card, { ...INK, colors: 2, shades: 8, clean: true, removeBackground: true }).svg,
    ).toBe(plain);
  });
});

describe('traceImage: grayscale', () => {
  const ramp = picture(120, 40, (x) => {
    const value = x < 30 ? 20 : x < 60 ? 90 : x < 90 ? 170 : 240;
    // Tinted, so that gray mode has something to remove.
    return [value, Math.min(255, value + 10), Math.max(0, value - 10), 255];
  });

  it('reduces the picture to tones of gray', () => {
    const result = traceImage(ramp, { ...DEFAULTS, mode: 'gray', shades: 4 });
    expect(result.colors).toHaveLength(4);
    for (const hex of result.colors) expect(hex).toMatch(/^#([0-9a-f]{2})\1\1$/);
    expect(result.paths).toBe(4);
  });

  it('uses no more shades than asked for', () => {
    for (const shades of [2, 3]) {
      const result = traceImage(ramp, { ...DEFAULTS, mode: 'gray', shades });
      expect(result.colors).toHaveLength(shades);
      expect(render(result.svg, 120, 40)).not.toContain(null);
    }
    expect(traceImage(ramp, { ...DEFAULTS, mode: 'gray', shades: 8 }).colors).toHaveLength(4);
  });
});

describe('traceImage: removing the background', () => {
  it('leaves out the color around the edge, everywhere it appears', () => {
    const kept = traceImage(donutOnWhite, DEFAULTS);
    const removed = traceImage(donutOnWhite, { ...DEFAULTS, removeBackground: true });
    expect(kept.background).toBeNull();
    expect(removed.background).toBe('#ffffff');
    expect(removed.colors).toEqual([hexOf(RED)]);
    expect(removed.svg).not.toContain('#ffffff');
    expect(removed.paths).toBe(1);
    // With one color left there is no seam to close.
    expect(removed.svg).not.toContain('stroke');
    const drawn = render(removed.svg, 80, 80);
    expect(drawn[2 * 80 + 2]).toBeNull();
    // The disc inside the ring was white too, so it is see-through as well.
    expect(drawn[40 * 80 + 40]).toBeNull();
    expect(drawn[40 * 80 + 62]).toBe(hexOf(RED));
  });

  it('removes nothing when the edge of the picture is already transparent', () => {
    const result = traceImage(donut, { ...DEFAULTS, removeBackground: true });
    expect(result.background).toBeNull();
    expect(result.svg).toBe(traceImage(donut, DEFAULTS).svg);
  });

  it('can leave nothing at all', () => {
    const flat = picture(12, 12, () => solid(GREEN));
    const result = traceImage(flat, { ...DEFAULTS, removeBackground: true });
    expect(result).toMatchObject({ paths: 0, colors: [], background: hexOf(GREEN) });
  });
});

describe('traceImage: despeckle', () => {
  const dusty = picture(40, 40, (x, y) => {
    if (x === 5 && y === 5) return solid(BLACK);
    if (x >= 30 && x < 32 && y >= 6 && y < 8) return solid(BLACK);
    if (x === 20 && y === 20) return solid(WHITE);
    return x >= 12 && x < 28 && y >= 12 && y < 28 ? solid(BLACK) : solid(WHITE);
  });

  it('keeps every speck at zero', () => {
    const result = traceImage(dusty, { ...INK, speckle: 0, smoothing: 0, detail: 100 });
    expect(result.paths).toBe(3);
    expect(allPaths(result.svg).filter((path) => path.evenodd)).toHaveLength(1);
  });

  it('drops blobs smaller than the setting, and fills pinholes', () => {
    const result = traceImage(dusty, { ...INK, speckle: 8 });
    expect(allPaths(result.svg).map((path) => path.d)).toEqual(['M12 12L28 12L28 28L12 28Z']);
    // The single pixel goes at 2; the 2 × 2 blob (4 pixels) stays until 5.
    expect(traceImage(dusty, { ...INK, speckle: 2 }).paths).toBe(2);
    expect(traceImage(dusty, { ...INK, speckle: 4 }).paths).toBe(2);
    expect(traceImage(dusty, { ...INK, speckle: 5 }).paths).toBe(1);
  });

  it('scales with an enlarged picture: the setting is in the picture’s own pixels', () => {
    // A 6 × 6 blob is 36 traced pixels, but only 9 of the picture's when it was enlarged twice.
    const blob = picture(40, 40, (x, y) =>
      x >= 10 && x < 16 && y >= 10 && y < 16 ? solid(BLACK) : CLEAR,
    );
    expect(traceImage(blob, { ...INK, speckle: 10 }).paths).toBe(1);
    expect(traceImage({ ...blob, unit: 2 }, { ...INK, speckle: 10 }).paths).toBe(0);
    expect(traceImage({ ...blob, unit: 2 }, { ...INK, speckle: 9 }).paths).toBe(1);
  });

  it('keeps a thin diagonal line', () => {
    const line = picture(30, 30, (x, y) => (x === y ? solid(BLACK) : solid(WHITE)));
    expect(traceImage(line, { ...INK, speckle: 8, smoothing: 0, detail: 100 }).paths).toBe(30);
  });
});

describe('traceImage: smoothing and detail', () => {
  const inDisc = (x: number, y: number) => Math.hypot(x - 50, y - 50) < 36;
  const disc = picture(
    100,
    100,
    (x, y) => [...BLACK, Math.round(coverage(x, y, inDisc) * 255)] as const,
  );

  it('draws straight edges only at zero', () => {
    const result = traceImage(disc, { ...INK, smoothing: 0 });
    expect(lettersOf(result.svg)).toEqual(new Set(['M', 'L', 'Z']));
  });

  it('draws a disc with cubic curves, and far fewer points', () => {
    const polygon = traceImage(disc, { ...INK, smoothing: 0 });
    const curved = traceImage(disc, INK);
    expect(lettersOf(curved.svg)).toEqual(new Set(['M', 'C', 'Z']));
    expect(curved.nodes).toBeLessThan(polygon.nodes / 2);
    expect(curved.nodes).toBeLessThanOrEqual(12);
    const [outline] = allPaths(curved.svg)[0]!.subpaths;
    const area = signedArea(flatten(outline!, 24));
    expect(Math.abs(area - Math.PI * 36 * 36) / (Math.PI * 36 * 36)).toBeLessThan(0.01);
    for (const [x, y] of flatten(outline!, 24)) {
      expect(Math.abs(Math.hypot(x - 50, y - 50) - 36)).toBeLessThan(0.8);
    }
  });

  it('keeps the points of a star sharp while curving a disc', () => {
    const tips: [number, number][] = [];
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? 50 : 21;
      const angle = -Math.PI / 2 + (index * Math.PI) / 5;
      tips.push([60 + Math.cos(angle) * radius, 60 + Math.sin(angle) * radius]);
    }
    const inStar = (x: number, y: number) => crossings(tips, x, y) % 2 === 1;
    const star = picture(
      120,
      120,
      (x, y) => [...BLACK, Math.round(coverage(x, y, inStar) * 255)] as const,
    );
    const result = traceImage(star, INK);
    const [outline] = allPaths(result.svg)[0]!.subpaths;
    // Ten straight sides between ten corners.
    expect(outline!.filter((command) => command.letter === 'C')).toHaveLength(0);
    expect(result.nodes).toBe(10);
    // Each outer tip is put back within a pixel of where it was drawn.
    const corners = flatten(outline!);
    for (let index = 0; index < 10; index += 2) {
      const [tx, ty] = tips[index]!;
      expect(Math.min(...corners.map(([x, y]) => Math.hypot(x - tx, y - ty)))).toBeLessThan(1.2);
    }
  });

  it('rounds even right angles at full smoothing, but never the corners of the frame', () => {
    expect(lettersOf(traceImage(square, { ...INK, smoothing: 100 }).svg)).toEqual(
      new Set(['M', 'C', 'Z']),
    );
    const full = picture(20, 10, () => solid(BLACK));
    expect(allPaths(traceImage(full, { ...INK, smoothing: 100 }).svg)[0]!.d).toBe(
      'M0 0L20 0L20 10L0 10Z',
    );
    const diamond = picture(80, 80, (x, y) =>
      Math.abs(x + 0.5 - 40) + Math.abs(y + 0.5 - 40) < 30 ? solid(BLACK) : CLEAR,
    );
    expect(lettersOf(traceImage(diamond, { ...INK, smoothing: 30 }).svg)).toEqual(
      new Set(['M', 'L', 'Z']),
    );
    expect(lettersOf(traceImage(diamond, { ...INK, smoothing: 100 }).svg)).toContain('C');
  });

  it('uses fewer points, and a smaller file, as detail falls', () => {
    // A blob with a wavy edge.
    const wavy = picture(140, 140, (x, y) => {
      const dx = x + 0.5 - 70;
      const dy = y + 0.5 - 70;
      const radius = 45 + 6 * Math.sin(Math.atan2(dy, dx) * 9);
      return Math.hypot(dx, dy) < radius ? solid(BLACK) : CLEAR;
    });
    let last = Infinity;
    for (const detail of [100, 75, 50, 25, 0]) {
      const result = traceImage(wavy, { ...INK, smoothing: 0, detail });
      expect(result.nodes).toBeLessThanOrEqual(last);
      last = result.nodes;
    }
    const fine = traceImage(wavy, { ...INK, detail: 100 });
    const coarse = traceImage(wavy, { ...INK, detail: 10 });
    expect(coarse.bytes).toBeLessThan(fine.bytes);
    expect(coarse.nodes).toBeLessThan(fine.nodes);
  });
});

describe('traceImage: staying true to the pixels', () => {
  /** A map of blobby regions, the same every run. */
  function blobs(width: number, height: number, kinds: number, seed: number) {
    let state = seed;
    const random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
    const centers = Array.from({ length: kinds * 3 }, (_, index) => ({
      x: random() * width,
      y: random() * height,
      kind: index % kinds,
    }));
    const palette: Rgb[] = [RED, BLUE, GREEN, WHITE, BLACK, [240, 200, 40]];
    const kindAt = (x: number, y: number) => {
      let best = centers[0]!;
      for (const center of centers) {
        if (Math.hypot(center.x - x, center.y - y) < Math.hypot(best.x - x, best.y - y))
          best = center;
      }
      return best.kind;
    };
    return {
      image: picture(width, height, (x, y) => solid(palette[kindAt(x + 0.5, y + 0.5)]!)),
      hexAt: (x: number, y: number) => hexOf(palette[kindAt(x + 0.5, y + 0.5)]!),
    };
  }

  it('redraws every pixel exactly at full detail with straight edges', () => {
    for (const seed of [1, 2, 3, 4]) {
      const { image, hexAt } = blobs(48, 36, 4, seed);
      const result = traceImage(image, EXACT);
      // At a tolerance of 0.3 a path can cut a pixel's corner but never cross its middle.
      expect(agreement(result.svg, 48, 36, hexAt)).toBeGreaterThan(0.985);
      expect(render(result.svg, 48, 36)).not.toContain(null);
    }
  });

  it('stays close with curves at the default settings, and leaves no gaps', () => {
    for (const seed of [5, 6, 7]) {
      const { image, hexAt } = blobs(64, 48, 5, seed);
      const result = traceImage(image, DEFAULTS);
      expect(agreement(result.svg, 64, 48, hexAt)).toBeGreaterThan(0.95);
      const empty = render(result.svg, 64, 48).filter((fill) => fill === null).length;
      expect(empty / (64 * 48)).toBeLessThan(0.002);
    }
  });

  it('handles shapes that meet only at their corners', () => {
    const checker = picture(24, 24, (x, y) =>
      (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0 ? solid(BLACK) : solid(WHITE),
    );
    const result = traceImage(checker, EXACT);
    expect(result.paths).toBe(16);
    expect(result.nodes).toBe(64);
    expect(
      agreement(result.svg, 24, 24, (x, y) =>
        (Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0 ? '#000000' : '#ffffff',
      ),
    ).toBe(1);
  });
});

describe('traceImage: sizes in the file', () => {
  it('writes the picture’s own size and the traced size as the viewBox', () => {
    const traced = traceImage({ ...square, sourceWidth: 8, sourceHeight: 8, unit: 4 }, INK);
    expect(parseSvg(traced.svg)).toMatchObject({ width: 8, height: 8, viewBox: '0 0 32 32' });
    expect(parseSvg(traceImage(square, INK).svg)).toMatchObject({
      width: 32,
      height: 32,
      viewBox: '0 0 32 32',
    });
  });

  it('falls back to the traced size for a size that makes no sense', () => {
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) {
      const traced = traceImage({ ...square, sourceWidth: bad, sourceHeight: bad }, INK);
      expect(parseSvg(traced.svg)).toMatchObject({ width: 32, height: 32 });
    }
    expect(
      parseSvg(traceImage({ ...square, sourceWidth: 99.6, sourceHeight: 50.2 }, INK).svg),
    ).toMatchObject({
      width: 100,
      height: 50,
    });
  });

  it('writes nothing but plain ASCII, so its length is its size', () => {
    const result = traceImage(donutOnWhite, DEFAULTS);
    expect(result.svg).toMatch(/^[\n\x20-\x7e]+$/);
    expect(new TextEncoder().encode(result.svg).length).toBe(result.bytes);
  });
});

describe('traceImage: empty and hostile input', () => {
  it('returns an empty drawing for a fully transparent picture', () => {
    const empty = picture(16, 9, () => CLEAR);
    for (const mode of ['color', 'bw', 'gray'] as const) {
      for (const removeBackground of [false, true]) {
        const result = traceImage(empty, { ...DEFAULTS, mode, removeBackground });
        expect(result).toMatchObject({
          paths: 0,
          nodes: 0,
          colors: [],
          background: null,
          outline: '',
        });
        expect(result.svg).toBe(
          '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9" viewBox="0 0 16 9">\n</svg>\n',
        );
      }
    }
  });

  it('treats faint pixels as empty', () => {
    const faint = picture(10, 10, () => [0, 0, 0, 127]);
    expect(traceImage(faint, INK).paths).toBe(0);
    expect(
      traceImage(
        picture(10, 10, () => [0, 0, 0, 128]),
        INK,
      ).paths,
    ).toBe(1);
  });

  it('refuses a picture with no pixels, in words', () => {
    const cases: TraceInput[] = [
      { data: new Uint8ClampedArray(0), width: 0, height: 0 },
      { data: new Uint8ClampedArray(16), width: 4, height: 4 },
      { data: new Uint8ClampedArray(64), width: 4.5, height: 4 },
      { data: new Uint8ClampedArray(64), width: -4, height: -4 },
      { data: new Uint8ClampedArray(64), width: Number.NaN, height: 4 },
    ];
    for (const input of cases) {
      expect(() => traceImage(input, DEFAULTS)).toThrow(new ToolError(s.noPicture));
    }
  });

  it('refuses more pixels than it traces in one go', () => {
    const width = 2049;
    const height = 2048;
    expect(width * height).toBeGreaterThan(MAX_TRACE_PIXELS);
    const huge = { data: new Uint8Array(width * height * 4), width, height };
    expect(() => traceImage(huge, DEFAULTS)).toThrow(new ToolError(s.tooLarge));
  });

  it('brings settings that are out of range, or not numbers, back within it', () => {
    const wild = {
      ...DEFAULTS,
      colors: 1000,
      shades: -4,
      threshold: 9999,
      smoothing: 500,
      detail: Number.NaN,
      speckle: -5,
    };
    const result = traceImage(donutOnWhite, wild);
    expect(result.colors).toEqual(['#ffffff', hexOf(RED)]);
    parseSvg(result.svg);
    const strange = {
      ...DEFAULTS,
      mode: 'bw',
      threshold: '128',
      invert: 'yes',
      smoothing: null,
      detail: undefined,
      speckle: Number.POSITIVE_INFINITY,
    } as unknown as Options;
    expect(allPaths(traceImage(square, strange).svg).map((path) => path.d)).toEqual([
      'M8 8L24 8L24 24L8 24Z',
    ]);
  });

  it('takes plain bytes as well as clamped ones', () => {
    const bytes = { ...square, data: new Uint8Array(square.data) };
    expect(traceImage(bytes, INK).svg).toBe(traceImage(square, INK).svg);
  });

  it('traces a megapixel of noise without giving up', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const noise = picture(1024, 768, (x, y) => {
      const value = Math.sin(x / 37) * Math.cos(y / 23) * 100 + 128 + (random() - 0.5) * 60;
      return [value, (x * 255) / 1024 + (random() - 0.5) * 40, (y * 255) / 768, 255];
    });
    const result = traceImage(noise, { ...DEFAULTS, colors: 16 });
    expect(result.colors.length).toBeGreaterThan(8);
    expect(result.colors.length).toBeLessThanOrEqual(16);
    expect(result.paths).toBeGreaterThan(100);
    expect(result.svg.length).toBe(result.bytes);
  }, 20_000);
});

describe('the options', () => {
  it('start from the values the tests call the defaults', () => {
    const starting = Object.fromEntries(
      Object.entries(fields).map(([key, definition]) => [key, definition.default]),
    );
    expect(starting).toEqual(DEFAULTS);
  });

  it('show only the controls of the chosen mode', () => {
    const shown = (mode: string) =>
      Object.entries(fields)
        .filter(([, definition]) => !definition.when || definition.when({ mode }))
        .map(([key]) => key);
    expect(shown('color')).toEqual([
      'mode',
      'colors',
      'smoothing',
      'detail',
      'speckle',
      'clean',
      'removeBackground',
    ]);
    expect(shown('gray')).toEqual([
      'mode',
      'shades',
      'smoothing',
      'detail',
      'speckle',
      'clean',
      'removeBackground',
    ]);
    expect(shown('bw')).toEqual(['mode', 'threshold', 'invert', 'smoothing', 'detail', 'speckle']);
  });

  it('keep to the ranges the page promises', () => {
    expect(fields.colors).toMatchObject({ min: 2, max: 16, default: 6 });
    expect(fields.shades).toMatchObject({ min: 2, max: 8 });
    expect(fields.threshold).toMatchObject({ min: 1, max: 254, default: 128 });
    expect(fields.smoothing).toMatchObject({ min: 0, max: 100 });
  });
});
