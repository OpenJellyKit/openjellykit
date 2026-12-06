import {
  normalizeAngle,
  planRender,
  type RenderGeometry,
  type RenderPlan,
  type Size,
} from '@/engines/image-canvas';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** The clockwise angle in degrees, the quarter turn plus the fine adjustment, in (-180, 180]. */
export function totalAngle(options: Pick<Options, 'turn' | 'straighten'>): number {
  const fine = Number.isFinite(options.straighten) ? options.straighten : 0;
  // Tenths of a degree are the finest step offered; rounding keeps 0.1 + 0.2 from drifting.
  return normalizeAngle(Math.round((Number(options.turn) + fine) * 10) / 10);
}

export function geometry(options: Options): RenderGeometry {
  return {
    rotate: totalAngle(options),
    crop: options.corners === 'crop' ? 'inscribed' : 'expand',
    flipH: options.flipH,
    flipV: options.flipV,
  };
}

/** Output size and transform for this source. */
export function plan(source: Size, options: Options): RenderPlan {
  return planRender(source, geometry(options));
}

/** Only a fill with empty corners needs a background; otherwise transparency is kept. */
export function backgroundFor(options: Options): string | undefined {
  return options.straighten !== 0 && options.corners === 'fill' ? options.background : undefined;
}

/** Download name without extension: "image-rotated-90", "image-rotated-minus-2.5-mirrored". */
export function fileName(options: Options): string {
  const angle = totalAngle(options);
  const sign = angle < 0 ? code`minus-` : '';
  const turned = angle === 0 ? '' : code`-rotated-${sign}${formatNumber(Math.abs(angle), 1)}`;
  const flips = (options.flipH ? code`-mirrored` : '') + (options.flipV ? code`-flipped` : '');
  return code`image${turned}${flips}`;
}
