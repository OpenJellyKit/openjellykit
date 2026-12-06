import { code } from '@/lib/strings';
import type { Options } from './options';

export type Size = { width: number; height: number };
export type Rect = { x: number; y: number; width: number; height: number };

export type FramePlan = {
  width: number;
  height: number;
  /** The frame: the photo plus the border band. Filled with the border color, casts the shadow. */
  frame: Rect;
  frameRadius: number;
  /**
   * False with no border and no shadow: the frame would only sit under the photo, showing through
   * its transparent pixels and as a fringe round its rounded corners.
   */
  fillFrame: boolean;
  /** Where the photo is drawn, at its own size. */
  photo: Rect;
  photoRadius: number;
  shadow: { blur: number; offsetY: number; color: string } | null;
};

const share = (value: number, unit: number) =>
  (Number.isFinite(value) ? Math.max(0, value) : 0) * unit;

/** Lays out the framed picture. Every option is a share of the photo's shorter side. */
export function planFrame(source: Size, options: Options): FramePlan {
  const unit = Math.min(source.width, source.height) / 100;
  const border = Math.round(share(options.border, unit));
  const space = Math.round(share(options.space, unit));
  const frame = {
    x: space,
    y: space,
    width: source.width + 2 * border,
    height: source.height + 2 * border,
  };
  const frameRadius = Math.min(share(options.radius, unit), frame.width / 2, frame.height / 2);
  const photo = { x: space + border, y: space + border, ...source };
  const photoRadius = Math.min(
    Math.max(0, frameRadius - border),
    source.width / 2,
    source.height / 2,
  );
  const blur = share(options.shadow, unit);
  const opacity = Math.min(1, Math.max(0, options.shadowOpacity / 100));
  const hasShadow = blur > 0 && opacity > 0;
  return {
    width: frame.width + 2 * space,
    height: frame.height + 2 * space,
    frame,
    frameRadius,
    fillFrame: border > 0 || hasShadow,
    photo,
    photoRadius,
    shadow: hasShadow
      ? {
          blur,
          offsetY: share(options.shadowOffset, unit),
          color: code`rgba(0, 0, 0, ${Math.round(opacity * 100) / 100})`,
        }
      : null,
  };
}

/** The parts of a canvas path used to trace a rounded rectangle. */
export type PathLike = {
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
};

/**
 * Traces a rectangle with round corners. Written with `arcTo` rather than `roundRect`, which older
 * Safari and Firefox releases lack. The radius is clamped to half the shorter side.
 */
export function traceRoundedRect(path: PathLike, rect: Rect, radius: number): void {
  const { x, y, width, height } = rect;
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  path.beginPath();
  if (r === 0) {
    path.moveTo(x, y);
    path.lineTo(x + width, y);
    path.lineTo(x + width, y + height);
    path.lineTo(x, y + height);
    path.closePath();
    return;
  }
  path.moveTo(x + r, y);
  path.arcTo(x + width, y, x + width, y + height, r);
  path.arcTo(x + width, y + height, x, y + height, r);
  path.arcTo(x, y + height, x, y, r);
  path.arcTo(x, y, x + width, y, r);
  path.closePath();
}

export const FILE_NAME = code`image-framed`;
