import {
  inkBounds,
  shapePath,
  strokeShape,
  type InkBox,
  type InkDrawing,
  type InkPoint,
  type StrokeShape,
  type StrokeStyle,
} from '@/engines/ink-strokes';
import { num } from '@/engines/svg-shape';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/**
 * The drawing's own units. The surface keeps this shape at every size on
 * screen, so a drawing survives a resize or a turned phone unchanged.
 */
export const SURFACE = { width: 1000, height: 400 } as const;
/** Clear space kept around the ink in an export, in drawing units. */
export const MARGIN = 12;
/** Widest export: a canvas any phone can draw. */
export const MOST_PIXELS_ACROSS = 4096;
/** Points kept in one stroke; a stroke held down for minutes stops growing. */
export const MOST_POINTS = 20_000;
/** Decimals kept in path coordinates: 1/100 of a unit, well under a pixel at the widest export. */
const DIGITS = 2;

const INK = { blue: '#1b2a6b', black: '#000000' } as const;

/** The ink as `#rrggbb`; a color that is not in that form falls back to dark blue. */
export function inkColor(values: Pick<Options, 'ink' | 'color'>): string {
  if (values.ink !== 'other') return INK[values.ink];
  return /^#[0-9a-f]{6}$/i.test(values.color) ? values.color.toLowerCase() : INK.blue;
}

/** The pen for the chosen thickness (1 to 10): 2.5 to 16 drawing units at its widest. */
export function penStyle(values: Pick<Options, 'thickness' | 'vary'>): StrokeStyle {
  const level = Math.min(10, Math.max(1, Math.round(values.thickness)));
  return {
    size: 1 + 1.5 * level,
    thinnest: 0.35,
    widthFrom: values.vary ? 'auto' : 'constant',
    // About three surface widths a second: a quick flourish thins the line well.
    fastSpeed: 2.5,
  };
}

export type ScreenRect = { left: number; top: number; width: number; height: number };

/**
 * A pointer position on screen as a point of the drawing, held to the
 * surface so nothing is drawn where it cannot be seen. Null when the surface
 * has no size (hidden) or the position is not a number.
 */
export function surfacePoint(
  clientX: number,
  clientY: number,
  rect: ScreenRect,
  time: number,
  pressure?: number,
): InkPoint | null {
  if (!(rect.width > 0) || !(rect.height > 0)) return null;
  if (![clientX, clientY, time].every(Number.isFinite)) return null;
  const x = ((clientX - rect.left) / rect.width) * SURFACE.width;
  const y = ((clientY - rect.top) / rect.height) * SURFACE.height;
  const point = {
    x: Math.min(SURFACE.width, Math.max(0, x)),
    y: Math.min(SURFACE.height, Math.max(0, y)),
    time,
  };
  return pressure !== undefined && Number.isFinite(pressure) ? { ...point, pressure } : point;
}

/**
 * The point where the pen leaves the surface. A pointerup reports a pressure
 * of 0 by definition (nothing is pressed any more); taken as it is, it would
 * make the constant 0.5 of a mouse look like a pressure that varies. The
 * point keeps the pressure of the last point of the stroke instead.
 */
export function liftPoint(
  clientX: number,
  clientY: number,
  rect: ScreenRect,
  time: number,
  stroke: readonly InkPoint[],
): InkPoint | null {
  return surfacePoint(clientX, clientY, rect, time, stroke[stroke.length - 1]?.pressure);
}

export function drawingShapes(drawing: InkDrawing, style: StrokeStyle): StrokeShape[] {
  return drawing.map((stroke) => strokeShape(stroke, style));
}

export type ExportSize = { width: number; height: number; scale: number; narrowed: boolean };

/**
 * Pixel size of an export of the box at the chosen height, keeping its
 * proportions; narrowed (and so less tall) when it would be wider than
 * `mostAcross`.
 */
export function exportSize(
  box: InkBox,
  wantedHeight: number,
  mostAcross = MOST_PIXELS_ACROSS,
): ExportSize {
  let scale = wantedHeight / box.height;
  const narrowed = box.width * scale > mostAcross;
  if (narrowed) scale = mostAcross / box.width;
  return {
    width: Math.max(1, Math.round(box.width * scale)),
    height: Math.max(1, Math.round(box.height * scale)),
    scale,
    narrowed,
  };
}

export type ExportPlan = ExportSize & {
  /** The part of the drawing exported: the ink plus the margin. */
  box: InkBox;
  color: string;
  /** SVG path data for each stroke, in drawing units. */
  paths: string[];
};

/** What an export of the drawing holds, or a ToolError when nothing is drawn. */
export function exportPlan(
  drawing: InkDrawing,
  values: Pick<Options, 'ink' | 'color' | 'thickness' | 'vary' | 'pngHeight'>,
): ExportPlan {
  const shapes = drawingShapes(drawing, penStyle(values));
  const box = inkBounds(shapes, MARGIN);
  if (!box) throw new ToolError(s.nothingDrawn);
  return {
    ...exportSize(box, Number(values.pngHeight)),
    box,
    color: inkColor(values),
    paths: shapes.map((shape) => shapePath(shape, DIGITS)).filter(Boolean),
  };
}

/** A standalone SVG of the signature: one filled path per stroke, transparent around it. */
export function signatureSvg(plan: ExportPlan): string {
  const { box } = plan;
  const viewBox = [box.x, box.y, box.width, box.height]
    .map((value) => num(value, DIGITS))
    .join(' ');
  const paths = plan.paths.map((d) => code`<path fill="${plan.color}" d="${d}"/>`).join('\n');
  return code`<svg xmlns="http://www.w3.org/2000/svg" width="${plan.width}" height="${plan.height}" viewBox="${viewBox}">
${paths}
</svg>
`;
}
