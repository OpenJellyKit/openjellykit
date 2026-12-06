import type { IndexedImage } from '@/engines/gif-encode';
import { sniffImageType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** A pixel is 0xRRGGBB, or EMPTY where nothing is drawn. */
export const EMPTY = -1;
export const MAX_SIDE = 128;
export const MAX_LAYERS = 8;
export const MAX_HISTORY = 60;
/** Exports stay within what every browser, iPhones included, can draw on one canvas. */
export const MAX_EXPORT_SIDE = 4096;

export type Layer = { id: number; visible: boolean; pixels: Int32Array };
/** Layers are listed bottom first. Treated as immutable: edits make new arrays. */
export type Drawing = { width: number; height: number; layers: Layer[]; active: number };
export type Cell = [number, number];
export type Mirror = 'none' | 'x' | 'y' | 'both';
export type DrawTool = 'pencil' | 'eraser' | 'fill' | 'line' | 'rect';

const whole = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));

export function clampSide(value: number): number {
  return whole(value, 1, MAX_SIDE);
}

export function emptyPixels(width: number, height: number): Int32Array {
  return new Int32Array(width * height).fill(EMPTY);
}

export function createDrawing(width: number, height: number): Drawing {
  const w = clampSide(width);
  const h = clampSide(height);
  return {
    width: w,
    height: h,
    layers: [{ id: 1, visible: true, pixels: emptyPixels(w, h) }],
    active: 0,
  };
}

// Colors ------------------------------------------------------------------------------------

const HEX = /^#?([0-9a-f]{6})$/i;

export function hexToColor(hex: string): number {
  const match = HEX.exec(hex.trim());
  if (!match?.[1]) throw new ToolError(s.notAColor(hex));
  return Number.parseInt(match[1], 16);
}

export function colorToHex(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

// Geometry ----------------------------------------------------------------------------------

/** Every cell on the straight line between two cells, ends included (Bresenham). */
export function lineCells(from: Cell, to: Cell): Cell[] {
  let [x0, y0] = from;
  const [x1, y1] = to;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let error = dx + dy;
  const cells: Cell[] = [];
  for (;;) {
    cells.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return cells;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x0 += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y0 += sy;
    }
  }
}

/** The outline of the rectangle with these two opposite corners, each cell once. */
export function rectCells(a: Cell, b: Cell): Cell[] {
  const left = Math.min(a[0], b[0]);
  const right = Math.max(a[0], b[0]);
  const top = Math.min(a[1], b[1]);
  const bottom = Math.max(a[1], b[1]);
  const cells: Cell[] = [];
  for (let x = left; x <= right; x += 1) {
    cells.push([x, top]);
    if (bottom !== top) cells.push([x, bottom]);
  }
  for (let y = top + 1; y < bottom; y += 1) {
    cells.push([left, y]);
    if (right !== left) cells.push([right, y]);
  }
  return cells;
}

/** The cell and its reflections across the drawing's centre lines, without repeats. */
export function mirrored(cell: Cell, width: number, height: number, mirror: Mirror): Cell[] {
  const [x, y] = cell;
  const fx = width - 1 - x;
  const fy = height - 1 - y;
  const all: Cell[] = [[x, y]];
  if (mirror === 'x' || mirror === 'both') all.push([fx, y]);
  if (mirror === 'y' || mirror === 'both') all.push([x, fy]);
  if (mirror === 'both') all.push([fx, fy]);
  const seen = new Set<number>();
  return all.filter(([cx, cy]) => {
    const key = cy * width + cx;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function inside(width: number, height: number, [x, y]: Cell): boolean {
  return x >= 0 && y >= 0 && x < width && y < height;
}

/** Sets cells (and their mirror images) to `color`. Mutates `pixels`; cells outside are skipped. */
export function paintCells(
  pixels: Int32Array,
  width: number,
  height: number,
  cells: readonly Cell[],
  color: number,
  mirror: Mirror = 'none',
): void {
  for (const cell of cells) {
    for (const target of mirrored(cell, width, height, mirror)) {
      if (inside(width, height, target)) pixels[target[1] * width + target[0]] = color;
    }
  }
}

/**
 * Fills the 4-connected area of one color that contains the cell. Mutates `pixels` and returns
 * how many cells changed. Iterative, so a full 128 × 128 canvas cannot overflow the stack.
 */
export function floodFill(
  pixels: Int32Array,
  width: number,
  height: number,
  start: Cell,
  color: number,
): number {
  if (!inside(width, height, start)) return 0;
  const target = pixels[start[1] * width + start[0]];
  if (target === undefined || target === color) return 0;
  const stack = [start[1] * width + start[0]];
  let changed = 0;
  while (stack.length > 0) {
    const index = stack.pop() ?? 0;
    if (pixels[index] !== target) continue;
    pixels[index] = color;
    changed += 1;
    const x = index % width;
    if (x > 0) stack.push(index - 1);
    if (x < width - 1) stack.push(index + 1);
    if (index >= width) stack.push(index - width);
    if (index + width < pixels.length) stack.push(index + width);
  }
  return changed;
}

/**
 * Applies a drawing tool from `from` to `to` on `pixels` (mutated). Pencil and eraser draw the
 * segment between two pointer positions; line and rect draw the whole shape; fill floods at `to`.
 */
export function applyTool(
  pixels: Int32Array,
  width: number,
  height: number,
  tool: DrawTool,
  from: Cell,
  to: Cell,
  color: number,
  mirror: Mirror,
): void {
  switch (tool) {
    case 'pencil':
    case 'line':
      paintCells(pixels, width, height, lineCells(from, to), color, mirror);
      return;
    case 'eraser':
      paintCells(pixels, width, height, lineCells(from, to), EMPTY, mirror);
      return;
    case 'rect':
      paintCells(pixels, width, height, rectCells(from, to), color, mirror);
      return;
    case 'fill':
      for (const seed of mirrored(to, width, height, mirror)) {
        floodFill(pixels, width, height, seed, color);
      }
  }
}

// Layers ------------------------------------------------------------------------------------

export function activeLayer(drawing: Drawing): Layer {
  const layer = drawing.layers[drawing.active] ?? drawing.layers[0];
  if (!layer) throw new Error('A drawing always has a layer');
  return layer;
}

/** The drawing with the active layer's pixels replaced. */
export function withActivePixels(drawing: Drawing, pixels: Int32Array): Drawing {
  return {
    ...drawing,
    layers: drawing.layers.map((layer, index) =>
      index === drawing.active ? { ...layer, pixels } : layer,
    ),
  };
}

export function addLayer(drawing: Drawing): Drawing {
  if (drawing.layers.length >= MAX_LAYERS) throw new ToolError(s.tooManyLayers(MAX_LAYERS));
  const id = Math.max(0, ...drawing.layers.map((layer) => layer.id)) + 1;
  const layers = [...drawing.layers];
  layers.splice(drawing.active + 1, 0, {
    id,
    visible: true,
    pixels: emptyPixels(drawing.width, drawing.height),
  });
  return { ...drawing, layers, active: drawing.active + 1 };
}

export function removeLayer(drawing: Drawing): Drawing {
  if (drawing.layers.length <= 1)
    return {
      ...drawing,
      layers: [{ ...activeLayer(drawing), pixels: emptyPixels(drawing.width, drawing.height) }],
      active: 0,
    };
  const layers = drawing.layers.filter((_, index) => index !== drawing.active);
  return { ...drawing, layers, active: Math.min(drawing.active, layers.length - 1) };
}

/** Moves the active layer up (+1, towards the front) or down (-1). */
export function moveLayer(drawing: Drawing, step: 1 | -1): Drawing {
  const to = drawing.active + step;
  if (to < 0 || to >= drawing.layers.length) return drawing;
  const layers = [...drawing.layers];
  const [moved] = layers.splice(drawing.active, 1);
  if (!moved) return drawing;
  layers.splice(to, 0, moved);
  return { ...drawing, layers, active: to };
}

export function toggleLayer(drawing: Drawing, index: number): Drawing {
  return {
    ...drawing,
    layers: drawing.layers.map((layer, at) =>
      at === index ? { ...layer, visible: !layer.visible } : layer,
    ),
  };
}

/** Merges the active layer into the one below it, the active layer's pixels on top. */
export function mergeDown(drawing: Drawing): Drawing {
  if (drawing.active === 0) return drawing;
  const top = activeLayer(drawing);
  const below = drawing.layers[drawing.active - 1];
  if (!below) return drawing;
  const pixels = below.pixels.slice();
  top.pixels.forEach((color, index) => {
    if (color !== EMPTY) pixels[index] = color;
  });
  const layers = drawing.layers.filter((_, index) => index !== drawing.active);
  layers[drawing.active - 1] = { ...below, pixels, visible: below.visible || top.visible };
  return { ...drawing, layers, active: drawing.active - 1 };
}

/** What the visible layers show together: the topmost drawn pixel in each cell. */
export function composite(drawing: Drawing): Int32Array {
  const out = emptyPixels(drawing.width, drawing.height);
  for (const layer of drawing.layers) {
    if (!layer.visible) continue;
    layer.pixels.forEach((color, index) => {
      if (color !== EMPTY) out[index] = color;
    });
  }
  return out;
}

/** Crops or extends every layer, keeping the top-left corner where it is. */
export function resizeDrawing(drawing: Drawing, width: number, height: number): Drawing {
  const w = clampSide(width);
  const h = clampSide(height);
  if (w === drawing.width && h === drawing.height) return drawing;
  return {
    ...drawing,
    width: w,
    height: h,
    layers: drawing.layers.map((layer) => {
      const pixels = emptyPixels(w, h);
      for (let y = 0; y < Math.min(h, drawing.height); y += 1) {
        for (let x = 0; x < Math.min(w, drawing.width); x += 1) {
          pixels[y * w + x] = layer.pixels[y * drawing.width + x] ?? EMPTY;
        }
      }
      return { ...layer, pixels };
    }),
  };
}

/** Distinct colors in the order they first appear, reading row by row. */
export function usedColors(pixels: Int32Array): number[] {
  const seen = new Set<number>();
  for (const color of pixels) if (color !== EMPTY) seen.add(color);
  return [...seen];
}

// Import and export -------------------------------------------------------------------------

/** Pixels from RGBA. Alpha under half becomes empty; anything else becomes fully opaque. */
export function fromRgba(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Int32Array {
  checkImportSize(width, height);
  const pixels = emptyPixels(width, height);
  for (let p = 0; p < width * height; p += 1) {
    const at = p * 4;
    if ((rgba[at + 3] ?? 0) < 128) continue;
    pixels[p] = ((rgba[at] ?? 0) << 16) | ((rgba[at + 1] ?? 0) << 8) | (rgba[at + 2] ?? 0);
  }
  return pixels;
}

export function checkImportSize(width: number, height: number): void {
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ToolError(s.tooLargeToImport(width, height, MAX_SIDE));
  }
  if (width < 1 || height < 1) throw new ToolError(s.emptyImage);
}

/** How many bytes from the start of a file `checkDeclaredSize` needs to see. */
export const HEADER_BYTES = 64;

/**
 * Refuses a picture whose header already declares it larger than the editor, before it is
 * decoded: a small file can declare a huge picture, and decoding it could exhaust a phone's memory.
 * Bytes it cannot read are let through; the size is checked again after decoding.
 */
export function checkDeclaredSize(head: Uint8Array): void {
  const sniffed = sniffImageType(head);
  if (sniffed?.width && sniffed.height) checkImportSize(sniffed.width, sniffed.height);
}

/** The largest whole scale at which the picture still fits the export limit. */
export function maxScale(width: number, height: number): number {
  return Math.max(1, Math.floor(MAX_EXPORT_SIDE / Math.max(width, height)));
}

export function exportScale(requested: number, width: number, height: number): number {
  return whole(requested, 1, maxScale(width, height));
}

/** RGBA at `scale` times the size, each pixel a solid square; empty cells are transparent. */
export function toRgba(
  pixels: Int32Array,
  width: number,
  height: number,
  scale: number,
): Uint8ClampedArray<ArrayBuffer> {
  const k = exportScale(scale, width, height);
  const outWidth = width * k;
  const out = new Uint8ClampedArray(outWidth * height * k * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const color = pixels[y * width + x] ?? EMPTY;
      if (color === EMPTY) continue;
      const r = (color >> 16) & 255;
      const g = (color >> 8) & 255;
      const b = color & 255;
      for (let dy = 0; dy < k; dy += 1) {
        let at = ((y * k + dy) * outWidth + x * k) * 4;
        for (let dx = 0; dx < k; dx += 1, at += 4) {
          out[at] = r;
          out[at + 1] = g;
          out[at + 2] = b;
          out[at + 3] = 255;
        }
      }
    }
  }
  return out;
}

/**
 * The picture as palette indices for a GIF, at `scale`. Every color is kept exactly; empty cells
 * use one extra, see-through entry. Throws a `ToolError` when there are too many colors for GIF.
 */
export function toIndexed(
  pixels: Int32Array,
  width: number,
  height: number,
  scale: number,
): IndexedImage {
  const colors = usedColors(pixels);
  const hasEmpty = pixels.includes(EMPTY);
  const room = hasEmpty ? 255 : 256;
  if (colors.length > room) throw new ToolError(s.tooManyColors(colors.length, room));
  const lookup = new Map(colors.map((color, index) => [color, index]));
  const palette = colors.map((color) => [(color >> 16) & 255, (color >> 8) & 255, color & 255]);
  const transparentIndex = hasEmpty ? palette.length : undefined;
  if (hasEmpty) palette.push([0, 0, 0]);
  if (palette.length === 0) palette.push([0, 0, 0]);
  const k = exportScale(scale, width, height);
  const outWidth = width * k;
  const indices = new Uint8Array(outWidth * height * k);
  for (let y = 0; y < height * k; y += 1) {
    const row = Math.floor(y / k) * width;
    for (let x = 0; x < outWidth; x += 1) {
      const color = pixels[row + Math.floor(x / k)] ?? EMPTY;
      indices[y * outWidth + x] =
        color === EMPTY ? (transparentIndex ?? 0) : (lookup.get(color) ?? 0);
    }
  }
  const image: IndexedImage = { width: outWidth, height: height * k, indices, palette };
  if (transparentIndex !== undefined) image.transparentIndex = transparentIndex;
  return image;
}
