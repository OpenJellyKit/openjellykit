import { ENCODE_INFO, type EncodeType } from '@/engines/image-canvas';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** Where one photo goes. Rectangles are in output pixels before rotation. */
export type Placement = {
  /** The outer edge: the border colour fills it, and the corner radius rounds it. */
  frame: Rect;
  /** Where the photo itself is drawn: the frame inset by the border. */
  photo: Rect;
  /** The part of the source photo drawn into `photo`, in source pixels. */
  crop: Rect;
  /** Clockwise degrees about the frame's centre. */
  rotation: number;
};

export type CollagePlan = { width: number; height: number; placements: Placement[] };

export const MIN_PHOTOS = 2;
export const MAX_PHOTOS = 60;

/** Scatter leaves this share of each cell free, so tilted prints overlap their neighbours only a little. */
const SCATTER_FILL = 0.92;

type PlanOptions = Pick<
  Options,
  | 'layout'
  | 'columns'
  | 'shape'
  | 'width'
  | 'fit'
  | 'spacing'
  | 'margin'
  | 'border'
  | 'tilt'
  | 'seed'
>;

/** "4:5" -> 0.8 (width over height). */
export function shapeRatio(shape: string): number {
  const [w, h] = shape.split(':').map(Number);
  return w && h && w > 0 && h > 0 ? w / h : 1;
}

const whole = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value : min)));

/** A deterministic random sequence in [0, 1) from a seed (mulberry32). */
export function seededRandom(seed: number): () => number {
  let state = Math.floor(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The centred part of `source` with the proportions of `target`: what "fill and crop" draws. */
export function coverCrop(source: Size, target: Size): Rect {
  const want = target.width / target.height;
  if (source.width / source.height > want) {
    const width = source.height * want;
    return { x: (source.width - width) / 2, y: 0, width, height: source.height };
  }
  const height = source.width / want;
  return { x: 0, y: (source.height - height) / 2, width: source.width, height };
}

/** The largest rectangle with the proportions of `source` centred in `box`. */
export function containRect(source: Size, box: Rect): Rect {
  const scale = Math.min(box.width / source.width, box.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

function inset(rect: Rect, by: number): Rect {
  return {
    x: rect.x + by,
    y: rect.y + by,
    width: rect.width - 2 * by,
    height: rect.height - 2 * by,
  };
}

const full = (source: Size): Rect => ({ x: 0, y: 0, width: source.width, height: source.height });

/** A photo in a cell: filling it and cropped, or whole and centred, inside a border. */
export function placeInCell(
  source: Size,
  cell: Rect,
  fit: Options['fit'],
  border: number,
): Placement {
  if (fit === 'cover') {
    const photo = inset(cell, border);
    return { frame: cell, photo, crop: coverCrop(source, photo), rotation: 0 };
  }
  const photo = containRect(source, inset(cell, border));
  return { frame: inset(photo, -border), photo, crop: full(source), rotation: 0 };
}

/**
 * Cells for `count` photos in rows of `columns`, filling `area`. A last row with fewer photos
 * shares the full width among them, so the collage has no hole.
 */
export function gridCells(area: Rect, count: number, columns: number, spacing: number): Rect[] {
  const cols = Math.max(1, Math.min(count, columns));
  const rows = Math.ceil(count / cols);
  const height = (area.height - spacing * (rows - 1)) / rows;
  const cells: Rect[] = [];
  for (let row = 0; row < rows; row++) {
    const inRow = Math.min(cols, count - row * cols);
    const width = (area.width - spacing * (inRow - 1)) / inRow;
    for (let col = 0; col < inRow; col++) {
      cells.push({
        x: area.x + col * (width + spacing),
        y: area.y + row * (height + spacing),
        width,
        height,
      });
    }
  }
  return cells;
}

/** Geometric mean of the photos' width-to-height ratios. */
function typicalRatio(sizes: readonly Size[]): number {
  const logs = sizes.reduce((sum, size) => sum + Math.log(size.width / size.height), 0);
  return Math.exp(logs / sizes.length);
}

/** Columns whose cells come closest to the photos' typical shape. */
export function autoColumns(count: number, area: Size, photoRatio: number): number {
  let best = 1;
  let bestError = Infinity;
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const cellRatio = area.width / cols / (area.height / rows);
    // Prefer full rows a little: an empty slot widens the last row's cells.
    const error = Math.abs(Math.log(cellRatio / photoRatio)) + (rows * cols - count) * 0.05;
    if (error < bestError - 1e-9) {
      best = cols;
      bestError = error;
    }
  }
  return best;
}

/**
 * Splits ratios, in order, into `rows` runs whose sums are as even as possible (least squares,
 * by dynamic programming). Returns the index where each row starts.
 */
export function partitionRows(ratios: readonly number[], rows: number): number[] {
  const n = ratios.length;
  const total = ratios.reduce((sum, ratio) => sum + ratio, 0);
  const target = total / rows;
  const prefix = [0];
  for (const ratio of ratios) prefix.push((prefix[prefix.length - 1] ?? 0) + ratio);
  const sum = (from: number, to: number) => (prefix[to] ?? 0) - (prefix[from] ?? 0);
  // cost[r][i]: best cost of putting the first i photos into r rows.
  const cost: number[][] = [];
  const cut: number[][] = [];
  for (let r = 0; r <= rows; r++) {
    cost.push(new Array<number>(n + 1).fill(Infinity));
    cut.push(new Array<number>(n + 1).fill(0));
  }
  cost[0]![0] = 0;
  for (let r = 1; r <= rows; r++) {
    for (let i = r; i <= n - (rows - r); i++) {
      for (let j = r - 1; j < i; j++) {
        const previous = cost[r - 1]![j] ?? Infinity;
        if (previous === Infinity) continue;
        const candidate = previous + (sum(j, i) - target) ** 2;
        if (candidate < cost[r]![i]!) {
          cost[r]![i] = candidate;
          cut[r]![i] = j;
        }
      }
    }
  }
  const starts: number[] = [];
  let end = n;
  for (let r = rows; r >= 1; r--) {
    const start = cut[r]![end] ?? 0;
    starts.unshift(start);
    end = start;
  }
  return starts;
}

function mosaicFor(sizes: readonly Size[], rows: number, options: PlanOptions) {
  const width = options.width;
  const inner = width - 2 * options.margin;
  const ratios = sizes.map((size) => size.width / size.height);
  const starts = partitionRows(ratios, rows);
  const placements: Placement[] = [];
  let y = options.margin;
  let crowded = false;
  starts.forEach((start, row) => {
    const end = starts[row + 1] ?? sizes.length;
    const share = ratios.slice(start, end).reduce((sum, ratio) => sum + ratio, 0);
    // The border wraps each photo, so it comes out of the row's width before the photos share it:
    // otherwise the inset photo loses its proportions and gets cropped.
    const border = options.border;
    const usable = inner - options.spacing * (end - start - 1) - 2 * border * (end - start);
    const photoHeight = usable / share;
    const height = photoHeight + 2 * border;
    if (!(usable > 0)) crowded = true;
    let x = options.margin;
    for (let i = start; i < end; i++) {
      const frame = { x, y, width: photoHeight * (ratios[i] ?? 1) + 2 * border, height };
      placements.push(placeInCell(sizes[i]!, frame, 'cover', options.border));
      x += frame.width + options.spacing;
    }
    y += height + options.spacing;
  });
  const height = Math.round(y - options.spacing + options.margin);
  return { width, height, placements, crowded };
}

/** Justified rows, with the row count whose overall shape is closest to the chosen one. */
function planMosaic(sizes: readonly Size[], options: PlanOptions): CollagePlan {
  const target = shapeRatio(options.shape);
  let best: ReturnType<typeof mosaicFor> | null = null;
  let bestError = Infinity;
  for (let rows = 1; rows <= sizes.length; rows++) {
    const plan = mosaicFor(sizes, rows, options);
    if (plan.crowded || plan.height <= 0) continue;
    const error = Math.abs(Math.log(plan.width / plan.height / target));
    if (error < bestError) {
      best = plan;
      bestError = error;
    }
  }
  if (!best) throw new ToolError(s.tooCrowded(sizes.length));
  return { width: best.width, height: best.height, placements: best.placements };
}

function columnsFor(options: PlanOptions, count: number, area: Size, sizes: readonly Size[]) {
  return options.columns > 0
    ? Math.min(count, whole(options.columns, 1, count))
    : autoColumns(count, area, typicalRatio(sizes));
}

function planFeature(sizes: readonly Size[], area: Rect, options: PlanOptions): Placement[] {
  const [first, ...rest] = sizes;
  const gap = options.spacing;
  const landscape = area.width >= area.height;
  const big: Rect = landscape
    ? { ...area, width: ((area.width - gap) * 2) / 3 }
    : { ...area, height: ((area.height - gap) * 2) / 3 };
  const others: Rect = landscape
    ? { ...area, x: area.x + big.width + gap, width: area.width - big.width - gap }
    : { ...area, y: area.y + big.height + gap, height: area.height - big.height - gap };
  const columns = autoColumns(rest.length, others, typicalRatio(rest));
  const cells = gridCells(others, rest.length, columns, gap);
  return [
    placeInCell(first!, big, options.fit, options.border),
    ...rest.map((size, i) => placeInCell(size, cells[i]!, options.fit, options.border)),
  ];
}

/** A tilted print in a cell: the whole photo, sized so its rotated frame stays in the cell. */
function scatterPlacement(
  source: Size,
  cell: Rect,
  options: PlanOptions,
  random: () => number,
): Placement {
  const tilt = Math.min(30, Math.max(0, Number.isFinite(options.tilt) ? options.tilt : 0));
  const rotation = (random() * 2 - 1) * tilt;
  const sin = Math.abs(Math.sin((rotation * Math.PI) / 180));
  const cos = Math.abs(Math.cos((rotation * Math.PI) / 180));
  const b = options.border;
  const ratio = source.width / source.height;
  const roomW = cell.width * SCATTER_FILL;
  const roomH = cell.height * SCATTER_FILL;
  const photoH = Math.min(
    (roomW - 2 * b * (cos + sin)) / (ratio * cos + sin),
    (roomH - 2 * b * (sin + cos)) / (ratio * sin + cos),
  );
  const photoW = photoH * ratio;
  const frameW = photoW + 2 * b;
  const frameH = photoH + 2 * b;
  const boundW = frameW * cos + frameH * sin;
  const boundH = frameW * sin + frameH * cos;
  const slackX = Math.max(0, cell.width - boundW);
  const slackY = Math.max(0, cell.height - boundH);
  const cx = cell.x + cell.width / 2 + (random() - 0.5) * slackX;
  const cy = cell.y + cell.height / 2 + (random() - 0.5) * slackY;
  const frame = { x: cx - frameW / 2, y: cy - frameH / 2, width: frameW, height: frameH };
  return { frame, photo: inset(frame, b), crop: full(source), rotation };
}

/**
 * Where every photo goes, in the order given. Throws a `ToolError` for too few or too many photos,
 * or when spacing, margin and border leave a photo no room.
 */
export function planCollage(sizes: readonly Size[], options: PlanOptions): CollagePlan {
  if (sizes.length < MIN_PHOTOS) throw new ToolError(s.tooFew);
  if (sizes.length > MAX_PHOTOS) throw new ToolError(s.tooMany(MAX_PHOTOS));
  const clean: PlanOptions = {
    ...options,
    width: whole(options.width, 1, 100_000),
    spacing: whole(options.spacing, 0, 100_000),
    margin: whole(options.margin, 0, 100_000),
    border: whole(options.border, 0, 100_000),
    columns: whole(options.columns, 0, MAX_PHOTOS),
  };
  let plan: CollagePlan;
  if (clean.layout === 'mosaic') {
    plan = planMosaic(sizes, clean);
  } else {
    const width = clean.width;
    const height = Math.max(1, Math.round(width / shapeRatio(clean.shape)));
    const area: Rect = {
      x: clean.margin,
      y: clean.margin,
      width: width - 2 * clean.margin,
      height: height - 2 * clean.margin,
    };
    if (!(area.width > 0 && area.height > 0)) throw new ToolError(s.tooCrowded(sizes.length));
    let placements: Placement[];
    if (clean.layout === 'feature') {
      placements = planFeature(sizes, area, clean);
    } else {
      const columns = columnsFor(clean, sizes.length, area, sizes);
      const cells = gridCells(area, sizes.length, columns, clean.spacing);
      if (clean.layout === 'scatter') {
        const random = seededRandom(whole(clean.seed, 1, 9999));
        placements = sizes.map((size, i) => scatterPlacement(size, cells[i]!, clean, random));
      } else {
        placements = sizes.map((size, i) => placeInCell(size, cells[i]!, clean.fit, clean.border));
      }
    }
    plan = { width, height, placements };
  }
  if (plan.placements.some((place) => !(place.photo.width >= 1 && place.photo.height >= 1))) {
    throw new ToolError(s.tooCrowded(sizes.length));
  }
  return plan;
}

const TYPES: Record<Options['format'], EncodeType> = { jpeg: 'image/jpeg', png: 'image/png' };

export function outputType(format: Options['format']): EncodeType {
  return TYPES[format];
}

/** The colour to fill first, or null to keep transparency. JPEG has no alpha, so always fills. */
export function backgroundFor(
  options: Pick<Options, 'format' | 'transparent' | 'background'>,
): string | null {
  if (options.format === 'png' && options.transparent) return null;
  return options.background;
}

export function outputName(options: Pick<Options, 'layout' | 'format'>): string {
  return code`collage-${options.layout}.${ENCODE_INFO[outputType(options.format)].extension}`;
}
