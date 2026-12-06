import { px } from '@/engines/css-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

type Four = readonly [string, string, string, string];

/**
 * The shortest CSS list for four corner values, in CSS order (top-left,
 * top-right, bottom-right, bottom-left), using the same omission rules as the
 * margin shorthand: a missing bottom-left copies top-right, and so on.
 */
export function shortest([a, b, c, d]: Four): string {
  if (b !== d) return `${a} ${b} ${c} ${d}`;
  if (a !== c) return `${a} ${b} ${c}`;
  if (a !== b) return `${a} ${b}`;
  return a;
}

const size = (value: number, unit: string) => px(Math.max(0, value), unit);

function horizontal(options: Options): Four {
  return [options.tl, options.tr, options.br, options.bl].map((v) =>
    size(v, options.unit),
  ) as unknown as Four;
}

function vertical(options: Options): Four {
  if (!options.elliptical) return horizontal(options);
  return [options.tlV, options.trV, options.brV, options.blV].map((v) =>
    size(v, options.unit),
  ) as unknown as Four;
}

/** The value of the border-radius shorthand. */
export function radiusValue(options: Options): string {
  const h = horizontal(options);
  const v = vertical(options);
  const same = h.every((value, index) => value === v[index]);
  return same ? shortest(h) : code`${shortest(h)} / ${shortest(v)}`;
}

export function buildCss(options: Options): string {
  return code`border-radius: ${radiusValue(options)};`;
}

/** One declaration per corner, for code that sets corners separately. */
export function buildLonghand(options: Options): string {
  const h = horizontal(options);
  const v = vertical(options);
  const names = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const;
  return names
    .map((name, index) => {
      const x = h[index] ?? '0';
      const y = v[index] ?? '0';
      return code`border-${name}-radius: ${x === y ? x : `${x} ${y}`};`;
    })
    .join('\n');
}
