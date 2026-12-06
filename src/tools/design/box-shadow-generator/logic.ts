import { shadowList, withAlpha, type ShadowLayer } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

type LayerKey = 1 | 2 | 3;

function layer(options: Options, n: LayerKey): ShadowLayer {
  const pick = {
    1: [
      options.x1,
      options.y1,
      options.blur1,
      options.spread1,
      options.color1,
      options.opacity1,
      options.inset1,
    ],
    2: [
      options.x2,
      options.y2,
      options.blur2,
      options.spread2,
      options.color2,
      options.opacity2,
      options.inset2,
    ],
    3: [
      options.x3,
      options.y3,
      options.blur3,
      options.spread3,
      options.color3,
      options.opacity3,
      options.inset3,
    ],
  } as const;
  const [x, y, blur, spread, color, opacity, inset] = pick[n];
  return { x, y, blur, spread, color: withAlpha(color, opacity / 100), inset };
}

/** The layers in use, front first, as the CSS lists them. */
export function shadowLayers(options: Options): ShadowLayer[] {
  const count = Math.min(3, Math.max(1, Number(options.layers) || 1)) as LayerKey;
  const layers: ShadowLayer[] = [];
  for (let n = 1; n <= count; n += 1) layers.push(layer(options, n as LayerKey));
  return layers;
}

/** The value of the box-shadow property. */
export function shadowValue(options: Options): string {
  return shadowList(shadowLayers(options));
}

/** A ready-to-paste declaration block. */
export function buildCss(options: Options): string {
  return code`box-shadow: ${shadowValue(options)};`;
}
