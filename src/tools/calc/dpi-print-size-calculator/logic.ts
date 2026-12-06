import { CM_PER_INCH, effectiveDpi, pixelsForPrint, printInches } from '@/engines/pixel-geometry';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export const MAX_SIDE = 1_000_000;
export const MAX_DPI = 10_000;
/** Print sides outside this range give pixel counts or resolutions no one can use. */
export const MIN_PRINT_INCHES = 0.01;
export const MAX_PRINT_INCHES = 10_000;

/** Proportions further apart than this are worth a warning about cropping. */
const PROPORTION_TOLERANCE = 0.01;

type Size = { width: number; height: number };

/** Paper sizes people print photos and documents on. ISO sizes are exact in millimetres. */
const INCH_SIZES: readonly [number, number][] = [
  [4, 6],
  [5, 7],
  [8, 10],
  [8.5, 11],
  [11, 14],
  [12, 18],
  [16, 20],
  [20, 30],
  [24, 36],
];
const ISO_SIZES: readonly [string, number, number][] = [
  ['A6', 105, 148],
  ['A5', 148, 210],
  ['A4', 210, 297],
  ['A3', 297, 420],
  ['A2', 420, 594],
  ['A1', 594, 841],
];

export function verdict(dpi: number): string {
  if (dpi >= 300) return s.verdictSharp;
  if (dpi >= 200) return s.verdictGood;
  if (dpi >= 150) return s.verdictFair;
  return s.verdictSoft;
}

function readPixels(inputs: Inputs): Size {
  const { pixelWidth: width, pixelHeight: height } = inputs;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ToolError(s.enterPixels);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new ToolError(s.wholePixels);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ToolError(s.tooManyPixels(formatNumber(MAX_SIDE)));
  }
  return { width, height };
}

function readDpi(inputs: Inputs): number {
  if (!Number.isFinite(inputs.dpi) || inputs.dpi < 1 || inputs.dpi > MAX_DPI) {
    throw new ToolError(s.enterDpi(formatNumber(MAX_DPI)));
  }
  return inputs.dpi;
}

/** The print size in inches, whatever unit it was entered in. */
function readPrint(inputs: Inputs): Size {
  const { printWidth: width, printHeight: height } = inputs;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ToolError(s.enterPrint);
  }
  const factor = inputs.unit === 'cm' ? 1 / CM_PER_INCH : 1;
  const print = { width: width * factor, height: height * factor };
  for (const side of [print.width, print.height]) {
    if (side < MIN_PRINT_INCHES || side > MAX_PRINT_INCHES) {
      throw new ToolError(
        s.printRange(formatNumber(MIN_PRINT_INCHES, 2), formatNumber(MAX_PRINT_INCHES)),
      );
    }
  }
  return print;
}

/** Print size in inches for an image at a resolution. */
export function printSize(pixels: Size, dpi: number): Size {
  return { width: printInches(pixels.width, dpi), height: printInches(pixels.height, dpi) };
}

/** Whole pixels needed to print a size, in inches, at a resolution. */
export function pixelsNeeded(print: Size, dpi: number): Size {
  return { width: pixelsForPrint(print.width, dpi), height: pixelsForPrint(print.height, dpi) };
}

export type PrintResolution = {
  across: number;
  down: number;
  /** The lower of the two: what limits sharpness. */
  dpi: number;
  /** True when image and print differ in proportion, so something is cropped or bordered. */
  mismatched: boolean;
  /** The resolution with the print turned through 90°, when that is better. */
  rotated: number | null;
};

export function printResolution(pixels: Size, print: Size): PrintResolution {
  const across = effectiveDpi(pixels.width, print.width);
  const down = effectiveDpi(pixels.height, print.height);
  const dpi = Math.min(across, down);
  const turned = Math.min(
    effectiveDpi(pixels.width, print.height),
    effectiveDpi(pixels.height, print.width),
  );
  const proportions = pixels.width / pixels.height / (print.width / print.height);
  return {
    across,
    down,
    dpi,
    mismatched: Math.abs(proportions - 1) > PROPORTION_TOLERANCE,
    rotated: turned > dpi * (1 + 1e-9) ? turned : null,
  };
}

/** The resolution of the whole image fitted inside a paper size, turned to match it. */
export function fitDpi(pixels: Size, paper: Size): number {
  const long = Math.max(pixels.width, pixels.height);
  const short = Math.min(pixels.width, pixels.height);
  const paperLong = Math.max(paper.width, paper.height);
  const paperShort = Math.min(paper.width, paper.height);
  return Math.min(long / paperLong, short / paperShort);
}

export type PaperRow = { label: string; dpi: number };

export function commonSizes(pixels: Size): PaperRow[] {
  const inch = INCH_SIZES.map(([width, height]) => ({
    label: s.inchPaper(formatNumber(width, 1), formatNumber(height, 1)),
    dpi: fitDpi(pixels, { width, height }),
  }));
  const iso = ISO_SIZES.map(([name, width, height]) => ({
    label: s.isoPaper(name, String(width), String(height)),
    dpi: fitDpi(pixels, { width: width / 25.4, height: height / 25.4 }),
  }));
  return [...inch, ...iso];
}

function sizesTable(pixels: Size): ReadoutSection[] {
  return [
    {
      kind: 'table',
      title: s.commonSizes,
      columns: [s.sizeColumn, s.dpiColumn, s.verdictColumn],
      rows: commonSizes(pixels).map((row) => [
        row.label,
        formatNumber(row.dpi, 0),
        verdict(row.dpi),
      ]),
      numeric: [1],
    },
    { kind: 'note', tone: 'info', text: s.commonSizesNote },
  ];
}

const inchText = (size: Size) =>
  s.inchesSize(formatNumber(size.width, 2), formatNumber(size.height, 2));
const cmText = (size: Size) =>
  s.cmSize(formatNumber(size.width * CM_PER_INCH, 2), formatNumber(size.height * CM_PER_INCH, 2));

export function calculate(inputs: Inputs): Readout {
  switch (inputs.mode) {
    case 'size': {
      const pixels = readPixels(inputs);
      const dpi = readDpi(inputs);
      const size = printSize(pixels, dpi);
      return {
        sections: [
          {
            kind: 'stats',
            stats: [
              { label: s.printSize, value: inchText(size), hint: cmText(size) },
              { label: s.quality, value: verdict(dpi) },
            ],
          },
          ...sizesTable(pixels),
        ],
      };
    }
    case 'pixels': {
      const dpi = readDpi(inputs);
      const print = readPrint(inputs);
      const needed = pixelsNeeded(print, dpi);
      return {
        sections: [
          {
            kind: 'stats',
            stats: [
              {
                label: s.pixelsNeeded,
                value: s.pixelsSize(formatNumber(needed.width, 0), formatNumber(needed.height, 0)),
                hint: s.megapixels(formatNumber((needed.width * needed.height) / 1e6, 1)),
              },
              { label: s.printSize, value: inchText(print), hint: cmText(print) },
            ],
          },
        ],
      };
    }
    case 'dpi': {
      const pixels = readPixels(inputs);
      const print = readPrint(inputs);
      const result = printResolution(pixels, print);
      const notes: ReadoutSection[] = [];
      if (result.mismatched) notes.push({ kind: 'note', tone: 'warn', text: s.proportionsDiffer });
      if (result.rotated !== null) {
        notes.push({
          kind: 'note',
          tone: 'info',
          text: s.rotateBetter(formatNumber(result.rotated, 0)),
        });
      }
      return {
        sections: [
          {
            kind: 'stats',
            stats: [
              {
                label: s.effectiveDpi,
                value: s.dpiValue(formatNumber(result.dpi, 0)),
                hint: s.limitedBy,
              },
              { label: s.quality, value: verdict(result.dpi) },
              {
                label: s.eachDirection,
                value: s.perSide(formatNumber(result.across, 0), formatNumber(result.down, 0)),
              },
            ],
          },
          ...notes,
          ...sizesTable(pixels),
        ],
      };
    }
  }
}
