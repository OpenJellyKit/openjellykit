import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Output resolution: the usual figure for photo prints. */
export const DPI = 300;
export const MM_PER_INCH = 25.4;

/**
 * A photo rule, in millimetres. `chin` is where the guide puts the chin, measured up from the bottom
 * edge; the top of the head then belongs between `chin + headMin` and `chin + headMax`. `eyes`, where
 * a rule states one, is the band the eyes must fall in, also measured from the bottom.
 */
export type Spec = {
  width: number;
  height: number;
  headMin: number;
  headMax: number;
  chin: number;
  eyes?: [number, number];
};

const inch = (n: number) => n * MM_PER_INCH;

/**
 * Sizes as commonly published. The chin line is placed so that any head size within the rule leaves
 * the top of the head inside the photo with the margins the rule asks for.
 */
export const SPECS: Record<Exclude<Options['spec'], 'custom'>, Spec> = {
  // 2 × 2 in; head 1 to 1 3/8 in; eyes 1 1/8 to 1 3/8 in from the bottom.
  us: {
    width: inch(2),
    height: inch(2),
    headMin: inch(1),
    headMax: inch(1.375),
    chin: 14,
    eyes: [inch(1.125), inch(1.375)],
  },
  uk: { width: 35, height: 45, headMin: 29, headMax: 34, chin: 6 },
  eu: { width: 35, height: 45, headMin: 32, headMax: 36, chin: 5 },
  ca: { width: 50, height: 70, headMin: 31, headMax: 36, chin: 18 },
  au: { width: 35, height: 45, headMin: 32, headMax: 36, chin: 5 },
  cn: { width: 33, height: 48, headMin: 28, headMax: 33, chin: 11 },
  jp: { width: 35, height: 45, headMin: 32, headMax: 36, chin: 6 },
};

export type Paper = { width: number; height: number };

/** Paper sizes in millimetres, portrait. */
export const PAPERS: Record<Options['paper'], Paper> = {
  '4x6': { width: inch(4), height: inch(6) },
  '5x7': { width: inch(5), height: inch(7) },
  a4: { width: 210, height: 297 },
  letter: { width: inch(8.5), height: inch(11) },
};

/** Space left at the paper's edge, which many printers cannot reach, and between photos. */
export const SHEET_MARGIN = 4;
export const SHEET_GAP = 2;

export const mmToPx = (mm: number) => Math.round((mm / MM_PER_INCH) * DPI);
export const mmToPt = (mm: number) => (mm / MM_PER_INCH) * 72;

/** The rule the options choose. A custom one is checked, and its chin line placed for it. */
export function specOf(options: Options): Spec {
  if (options.spec !== 'custom') return SPECS[options.spec];
  const width = clamp(options.customWidth, 15, 100);
  const height = clamp(options.customHeight, 15, 100);
  const headMin = clamp(options.customHeadMin, 5, 95);
  const headMax = clamp(options.customHeadMax, 5, 95);
  if (headMin > headMax) throw new ToolError(s.headOrder);
  if (headMax >= height) throw new ToolError(s.headTooBig);
  // Of the room the largest head leaves, two fifths below the chin and three fifths above the head.
  return { width, height, headMin, headMax, chin: ((height - headMax) * 2) / 5 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
}

/** The photo's size in pixels at 300 DPI. */
export function photoPixels(spec: Spec): { width: number; height: number } {
  return { width: mmToPx(spec.width), height: mmToPx(spec.height) };
}

export type Placement = { x: number; y: number; scale: number; angle: number };

/**
 * Where the source image goes in a frame: its centre (x, y), its scale and its rotation in radians.
 * At 100 % zoom the image just covers the frame; the moves shift it by a share of the frame's size.
 */
export function placeImage(
  source: { width: number; height: number },
  frame: { width: number; height: number },
  options: Pick<Options, 'zoom' | 'moveX' | 'moveY' | 'rotate'>,
): Placement {
  const cover =
    source.width > 0 && source.height > 0
      ? Math.max(frame.width / source.width, frame.height / source.height)
      : 1;
  return {
    x: frame.width / 2 + (clamp(options.moveX, -50, 50) / 100) * frame.width,
    y: frame.height / 2 + (clamp(options.moveY, -50, 50) / 100) * frame.height,
    scale: cover * (clamp(options.zoom, 50, 400) / 100),
    angle: (clamp(options.rotate, -15, 15) * Math.PI) / 180,
  };
}

export type Guides = {
  /** All in pixels from the top of the photo. */
  chin: number;
  crownTop: number;
  crownBottom: number;
  centre: number;
  eyes: [number, number] | null;
};

/** The guide lines for a rule, in pixels of a photo drawn at 300 DPI. */
export function guidesFor(spec: Spec): Guides {
  const fromBottom = (mm: number) => mmToPx(spec.height - mm);
  return {
    chin: fromBottom(spec.chin),
    crownTop: fromBottom(spec.chin + spec.headMax),
    crownBottom: fromBottom(spec.chin + spec.headMin),
    centre: mmToPx(spec.width) / 2,
    eyes: spec.eyes ? [fromBottom(spec.eyes[1]), fromBottom(spec.eyes[0])] : null,
  };
}

export type Sheet = {
  /** Paper size in millimetres, turned whichever way fits more photos. */
  width: number;
  height: number;
  cols: number;
  rows: number;
  /** Top-left corner of each photo, in millimetres from the paper's top-left corner. */
  cells: { x: number; y: number }[];
};

function grid(paper: Paper, photo: { width: number; height: number }) {
  const fit = (room: number, size: number) =>
    Math.max(0, Math.floor((room - 2 * SHEET_MARGIN + SHEET_GAP) / (size + SHEET_GAP)));
  return { cols: fit(paper.width, photo.width), rows: fit(paper.height, photo.height) };
}

/** How many photos fit on a sheet, and where, centred on the paper. Portrait wins a tie. */
export function sheetLayout(paper: Paper, photo: { width: number; height: number }): Sheet {
  const portrait = grid(paper, photo);
  const turned = { width: paper.height, height: paper.width };
  const landscape = grid(turned, photo);
  const useTurned = landscape.cols * landscape.rows > portrait.cols * portrait.rows;
  const page = useTurned ? turned : paper;
  const { cols, rows } = useTurned ? landscape : portrait;
  const usedW = cols * photo.width + Math.max(0, cols - 1) * SHEET_GAP;
  const usedH = rows * photo.height + Math.max(0, rows - 1) * SHEET_GAP;
  const left = (page.width - usedW) / 2;
  const top = (page.height - usedH) / 2;
  const cells: Sheet['cells'] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      cells.push({
        x: left + c * (photo.width + SHEET_GAP),
        y: top + r * (photo.height + SHEET_GAP),
      });
  return { width: page.width, height: page.height, cols, rows, cells };
}

/** "35", "50.8": a millimetre figure for a sentence. */
export function formatMm(mm: number): string {
  return String(Math.round(mm * 10) / 10);
}

/** Download names. */
export function fileName(options: Options): string {
  return options.layout === 'sheet'
    ? code`passport-photos-${options.spec}-${options.paper}`
    : code`passport-photo-${options.spec}`;
}
