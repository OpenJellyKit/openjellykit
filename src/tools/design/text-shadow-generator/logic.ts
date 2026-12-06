import { shadowList, withAlpha, type ShadowLayer } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

const MAX_DEPTH = 80;
const MAX_GLOW = 5;

const round = (value: number) => Math.round(value * 100) / 100;

/** One-pixel steps along a direction: 0° is right, 90° is down, as on screen. */
function longLayers(options: Options): ShadowLayer[] {
  const depth = Math.min(MAX_DEPTH, Math.max(1, Math.round(options.depth)));
  const radians = (options.angle * Math.PI) / 180;
  const dx = Math.cos(radians);
  const dy = Math.sin(radians);
  const layers: ShadowLayer[] = [];
  for (let step = 1; step <= depth; step += 1) {
    const alpha = options.fade ? (depth - step + 1) / depth : 1;
    layers.push({
      x: round(dx * step),
      y: round(dy * step),
      blur: 0,
      color: withAlpha(options.color, alpha),
    });
  }
  return layers;
}

function glowLayers(options: Options): ShadowLayer[] {
  const count = Math.min(MAX_GLOW, Math.max(1, Math.round(options.strength)));
  const color = withAlpha(options.color, options.opacity / 100);
  // Each layer doubles the reach of the one before, so the glow has a bright core and a soft halo.
  return Array.from({ length: count }, (_, index) => ({
    x: 0,
    y: 0,
    blur: Math.max(1, options.blur) * 2 ** index,
    color,
  }));
}

export function textShadowLayers(options: Options): ShadowLayer[] {
  switch (options.style) {
    case 'hard':
      return [{ x: options.x, y: options.y, blur: 0, color: withAlpha(options.color, 1) }];
    case 'long':
      return longLayers(options);
    case 'glow':
      return glowLayers(options);
    case 'custom': {
      const layers: ShadowLayer[] = [
        {
          x: options.x,
          y: options.y,
          blur: options.blur,
          color: withAlpha(options.color, options.opacity / 100),
        },
      ];
      if (options.second) {
        layers.push({
          x: options.x2,
          y: options.y2,
          blur: options.blur2,
          color: withAlpha(options.color2, options.opacity2 / 100),
        });
      }
      return layers;
    }
  }
}

export function shadowValue(options: Options): string {
  return shadowList(textShadowLayers(options), 'text');
}

export function buildCss(options: Options): string {
  return code`text-shadow: ${shadowValue(options)};`;
}
