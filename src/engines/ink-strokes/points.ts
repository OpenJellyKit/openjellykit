import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type Vec = { readonly x: number; readonly y: number };

/** One sample of a stroke. `pressure` is 0 to 1 where the device reports it. */
export type InkPoint = {
  readonly x: number;
  readonly y: number;
  readonly pressure?: number;
  readonly time: number;
};

export type InkStroke = readonly InkPoint[];

/** A point of the smoothed centre line with the full width of the line there. */
export type WidePoint = Vec & { readonly width: number };

export type InkBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** Refuses a stroke with a position, time or pressure that is NaN or infinite. */
export function checkStroke(points: InkStroke): void {
  points.forEach((point, index) => {
    const pressureBad = point.pressure !== undefined && !Number.isFinite(point.pressure);
    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      !Number.isFinite(point.time) ||
      pressureBad
    ) {
      throw new ToolError(s.badPoint(index + 1));
    }
  });
}
