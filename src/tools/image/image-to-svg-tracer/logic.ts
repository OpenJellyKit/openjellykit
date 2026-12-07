/*
 * Image to SVG: the whole trace, from pixels to the text of an SVG file. Pure: no DOM, no React.
 *
 *   pixels → labels (classify.ts) → boundaries (contours.ts) → curves (curves.ts) → SVG (here)
 */

import { ToolError } from '@/lib/errors';
import { clamp } from '@/lib/format';
import { code } from '@/lib/strings';
import {
  assignLabels,
  choosePalette,
  classifyInk,
  countOpaque,
  despeckle,
  frameLabel,
  mergeBlends,
  soften,
  toGray,
  type Classified,
  type Rgba,
} from './classify';
import { numberShapes, traceContours, type Loop } from './contours';
import { fitSegment, type Curve } from './curves';
import type { Options } from './options';

export { codeExcerpt, planWorkSize, svgName, WORK_SIDE, type Size, type WorkSize } from './plan';
import { s } from './strings';

/** The most pixels `traceImage` takes: a guard, since the page never sends more than 2.4 MP. */
export const MAX_TRACE_PIXELS = 4_194_304;
/** A loop enclosing less than this (in px², doubled, in tenths) is a sliver and is left out. */
const MIN_LOOP_AREA2 = 50;
/** The outline each shape gets in its own color where shapes of other colors touch it. */
const SEAM_WIDTH = 1;

/**
 * How far a simplified path may stray from the pixels, in traced pixels: 5 at no detail, 0.3 at
 * full. An outline can only be known to within half a pixel, so below about 0.5 a path starts to
 * follow the pixel grid itself; an enlarged picture has room for more before it does.
 */
export function toleranceOf(detail: number, unit = 1): number {
  return 5 * 0.06 ** (clamp(detail, 0, 100) / 100) * Math.max(1, unit / 2);
}

export type TraceInput = {
  /** RGBA bytes, as `ImageData.data` holds them. */
  data: Rgba;
  width: number;
  height: number;
  /** The picture's own size, written as the SVG's width and height. Defaults to the traced size. */
  sourceWidth?: number;
  sourceHeight?: number;
  /** See `WorkSize.unit`. Default 1. */
  unit?: number;
};

export type TraceResult = {
  /** The SVG file. */
  svg: string;
  /** Every traced path as one string of path data, for a wireframe view. */
  outline: string;
  /** The viewBox. */
  width: number;
  height: number;
  /** `<path>` elements in the file. */
  paths: number;
  /** Points the paths pass through. */
  nodes: number;
  /** The fills used, in drawing order: the largest area first. */
  colors: string[];
  /** The color left out as background, when one was. */
  background: string | null;
  /** Size of `svg` in bytes. */
  bytes: number;
};

/** A setting as a number within its range; anything that is not a number takes the fallback. */
function setting(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
}

function classify(input: TraceInput, options: Options, unit: number): Classified {
  const { width, height } = input;
  if (options.mode === 'bw') {
    const threshold = Math.round(setting(options.threshold, 1, 254, 128));
    return classifyInk(input.data, threshold, options.invert === true);
  }
  if (countOpaque(input.data) === 0) return { labels: new Uint8Array(width * height), palette: [] };
  let pixels: Rgba = options.mode === 'gray' ? toGray(input.data) : input.data;
  if (options.clean) pixels = soften(pixels, width, height);
  const count =
    options.mode === 'gray'
      ? Math.round(setting(options.shades, 2, 8, 4))
      : Math.round(setting(options.colors, 2, 16, 6));
  const palette = choosePalette(pixels, width, height, count, unit);
  const labels = assignLabels(pixels, palette);
  const reach = 1 + Math.round(2 * unit);
  return { labels: mergeBlends(labels, pixels, palette, width, height, reach), palette };
}

/** A coordinate held in tenths, written as briefly as SVG allows: `12`, `3.5`, `.5`, `-.5`. */
export function formatTenths(value: number): string {
  const sign = value < 0 ? '-' : '';
  const size = Math.abs(value);
  const whole = Math.trunc(size / 10);
  const tenth = size % 10;
  if (tenth === 0) return code`${sign}${whole}`;
  return code`${sign}${whole === 0 ? '' : whole}.${tenth}`;
}

/**
 * The path data of one loop, or null when it has collapsed to a sliver. `nodes` counts the points
 * it passes through.
 */
function loopPath(
  loop: Loop,
  curves: readonly (Curve | null)[],
): { d: string; nodes: number } | null {
  const commands: string[] = [];
  let startX = 0;
  let startY = 0;
  let atX = 0;
  let atY = 0;
  let area2 = 0;
  let lastWasLine = false;
  const step = (x: number, y: number) => {
    area2 += atX * y - x * atY;
    atX = x;
    atY = y;
  };
  const line = (x: number, y: number) => {
    if (x === atX && y === atY) return;
    commands.push(code`L${formatTenths(x)} ${formatTenths(y)}`);
    lastWasLine = true;
    step(x, y);
  };
  const cubic = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => {
    commands.push(
      code`C${formatTenths(ax)} ${formatTenths(ay)} ${formatTenths(bx)} ${formatTenths(by)} ${formatTenths(x)} ${formatTenths(y)}`,
    );
    lastWasLine = false;
    // The control points stand in for the bulge of the curve when the area is judged.
    step(ax, ay);
    step(bx, by);
    step(x, y);
  };

  let begun = false;
  for (const part of loop.parts) {
    const curve = curves[part >> 1];
    if (!curve) return null;
    const { on, control } = curve;
    const pieces = control.length / 4;
    const backwards = (part & 1) === 1;
    if (!begun) {
      startX = backwards ? on[pieces * 2]! : on[0]!;
      startY = backwards ? on[pieces * 2 + 1]! : on[1]!;
      atX = startX;
      atY = startY;
      begun = true;
    }
    for (let n = 0; n < pieces; n += 1) {
      const k = backwards ? pieces - 1 - n : n;
      const c = k * 4;
      // Walked backwards, a piece ends at the point it started from and its handles swap.
      const x = backwards ? on[k * 2]! : on[k * 2 + 2]!;
      const y = backwards ? on[k * 2 + 1]! : on[k * 2 + 3]!;
      if (Number.isNaN(control[c]!)) line(x, y);
      else if (backwards)
        cubic(control[c + 2]!, control[c + 3]!, control[c]!, control[c + 1]!, x, y);
      else cubic(control[c]!, control[c + 1]!, control[c + 2]!, control[c + 3]!, x, y);
    }
  }
  if (commands.length < 2 || Math.abs(area2) < MIN_LOOP_AREA2) return null;
  // The path closes itself: a last straight line back to the start need not be written.
  if (lastWasLine && atX === startX && atY === startY) commands.pop();
  return {
    d: code`M${formatTenths(startX)} ${formatTenths(startY)}${commands.join('')}Z`,
    nodes: commands.length + 1,
  };
}

type Shape = { label: number; area: number; pixel: number; outer: string | null; holes: string[] };

function checkInput(input: TraceInput): void {
  const { width, height, data } = input;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    data.length !== width * height * 4
  ) {
    throw new ToolError(s.noPicture);
  }
  if (width * height > MAX_TRACE_PIXELS) throw new ToolError(s.tooLarge);
}

const wholeNumber = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value >= 1 ? Math.round(value) : fallback;

/** Traces a picture into an SVG. Throws `ToolError` for a picture with no pixels, or too many. */
export function traceImage(input: TraceInput, options: Options): TraceResult {
  checkInput(input);
  const { width, height } = input;
  const unit = setting(input.unit, 1, 8, 1);

  const classified = classify(input, options, unit);
  const { palette } = classified;
  let labels = despeckle(
    classified.labels,
    width,
    height,
    Math.round(setting(options.speckle, 0, 100, 0) * unit * unit),
  );

  let background: string | null = null;
  if (options.removeBackground && options.mode !== 'bw') {
    const frame = frameLabel(labels, width, height);
    if (frame > 0) {
      background = palette[frame - 1]!.hex;
      labels = labels.map((label) => (label === frame ? 0 : label));
    }
  }

  const { segments, loops } = traceContours(labels, width, height);
  const fit = {
    tolerance: toleranceOf(setting(options.detail, 0, 100, 75), unit),
    smoothing: setting(options.smoothing, 0, 100, 50) / 100,
    unit,
    width,
    height,
  };
  const curves = segments.map((segment) => fitSegment(segment, fit));

  const { shape: shapeOf, areas } = numberShapes(labels, width, height);
  const shapes = new Map<number, Shape>();
  let nodes = 0;
  for (const loop of loops) {
    const id = shapeOf[loop.pixel]!;
    let shape = shapes.get(id);
    if (!shape) {
      shape = {
        label: loop.label,
        area: areas[id] ?? 0,
        pixel: loop.pixel,
        outer: null,
        holes: [],
      };
      shapes.set(id, shape);
    }
    const path = loopPath(loop, curves);
    if (!path) continue;
    nodes += path.nodes;
    if (loop.area2 > 0) shape.outer = path.d;
    else shape.holes.push(path.d);
  }

  // One group per color, the color covering most first; inside it, the largest shape first.
  const groups = new Map<number, { area: number; shapes: Shape[] }>();
  for (const shape of shapes.values()) {
    if (!shape.outer) continue;
    const group = groups.get(shape.label) ?? { area: 0, shapes: [] };
    group.area += shape.area;
    group.shapes.push(shape);
    groups.set(shape.label, group);
  }
  const ordered = [...groups.entries()].sort((a, b) => b[1].area - a[1].area || a[0] - b[0]);
  // Two shapes that meet exactly still show a hairline of whatever lies behind them, because
  // each covers only part of the pixels along the seam. A thin outline in its own color closes it.
  const seams = ordered.length > 1;

  const sourceWidth = wholeNumber(input.sourceWidth, width);
  const sourceHeight = wholeNumber(input.sourceHeight, height);
  const lines = [
    code`<svg xmlns="http://www.w3.org/2000/svg" width="${sourceWidth}" height="${sourceHeight}" viewBox="0 0 ${width} ${height}">`,
  ];
  const outline: string[] = [];
  const colors: string[] = [];
  let paths = 0;
  for (const [label, group] of ordered) {
    const { hex } = palette[label - 1]!;
    colors.push(hex);
    lines.push(
      seams
        ? code`<g fill="${hex}" stroke="${hex}" stroke-width="${SEAM_WIDTH}" stroke-linejoin="round">`
        : code`<g fill="${hex}">`,
    );
    group.shapes.sort((a, b) => b.area - a.area || a.pixel - b.pixel);
    for (const shape of group.shapes) {
      const d = shape.outer + shape.holes.join('');
      outline.push(d);
      paths += 1;
      lines.push(
        shape.holes.length > 0
          ? code`<path fill-rule="evenodd" d="${d}"/>`
          : code`<path d="${d}"/>`,
      );
    }
    lines.push(code`</g>`);
  }
  lines.push(code`</svg>`, '');
  const svg = lines.join('\n');
  // The file is ASCII throughout, so its length is its size.
  return {
    svg,
    outline: outline.join(''),
    width,
    height,
    paths,
    nodes,
    colors,
    background,
    bytes: svg.length,
  };
}
