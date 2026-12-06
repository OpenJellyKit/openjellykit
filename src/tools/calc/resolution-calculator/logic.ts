import {
  CM_PER_INCH,
  nearestNamedRatio,
  pixelsPerInch,
  reduceRatio,
  screenSize,
} from '@/engines/pixel-geometry';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Largest side accepted: well past any screen or camera, and safe for exact arithmetic. */
export const MAX_SIDE = 1_000_000;

/** One arcminute, the smallest detail typical (20/20) eyesight resolves. */
const ARCMINUTE = Math.PI / (180 * 60);

export type Resolution = {
  ppi: number;
  totalPixels: number;
  megapixels: number;
  ratio: { a: number; b: number };
  named: ReturnType<typeof nearestNamedRatio>;
  pitchMm: number;
  sizeInches: { width: number; height: number };
  diagonalPixels: number;
  /** Viewing distance, in inches, beyond which single pixels cannot be told apart. */
  blendInches: number;
};

export function resolve(inputs: Inputs): Resolution {
  const { width, height } = inputs;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new ToolError(s.enterPixels);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height)) throw new ToolError(s.wholePixels);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new ToolError(s.tooManyPixels(formatNumber(MAX_SIDE)));
  }
  if (!Number.isFinite(inputs.diagonal) || inputs.diagonal <= 0) {
    throw new ToolError(s.enterDiagonal);
  }
  const diagonalInches = inputs.unit === 'cm' ? inputs.diagonal / CM_PER_INCH : inputs.diagonal;
  const ppi = pixelsPerInch(width, height, diagonalInches);
  const totalPixels = width * height;
  return {
    ppi,
    totalPixels,
    megapixels: totalPixels / 1_000_000,
    ratio: reduceRatio(width, height),
    named: nearestNamedRatio(width, height),
    pitchMm: (CM_PER_INCH * 10) / ppi,
    sizeInches: screenSize(width, height, diagonalInches),
    diagonalPixels: Math.hypot(width, height),
    blendInches: 1 / (ppi * Math.tan(ARCMINUTE)),
  };
}

function ratioHint(named: Resolution['named']): string {
  if (!named) return s.noCommonName;
  return named.exact ? s.exactly(named.label) : s.closeTo(named.label);
}

export function calculate(inputs: Inputs): Readout {
  const r = resolve(inputs);
  const { width, height } = r.sizeInches;
  return {
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.ppi, value: s.ppiValue(formatNumber(r.ppi, 2)) },
          { label: s.megapixels, value: s.megapixelsValue(formatNumber(r.megapixels, 2)) },
          { label: s.ratio, value: `${r.ratio.a}:${r.ratio.b}`, hint: ratioHint(r.named) },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.totalPixels, value: formatNumber(r.totalPixels, 0), mono: true, copy: true },
          { label: s.pixelPitch, value: s.millimetres(formatNumber(r.pitchMm, 4)), mono: true },
          {
            label: s.physicalSize,
            value: s.inchesSize(formatNumber(width, 2), formatNumber(height, 2)),
            hint: s.cmSize(
              formatNumber(width * CM_PER_INCH, 2),
              formatNumber(height * CM_PER_INCH, 2),
            ),
            mono: true,
          },
          {
            label: s.diagonalPixels,
            value: s.pixelsValue(formatNumber(r.diagonalPixels, 2)),
            mono: true,
          },
          {
            label: s.distance,
            value: s.distanceValue(
              formatNumber(r.blendInches, 1),
              formatNumber(r.blendInches * CM_PER_INCH, 0),
            ),
            hint: s.distanceHint,
          },
        ],
      },
      { kind: 'note', tone: 'info', text: s.squareNote },
    ],
  };
}
