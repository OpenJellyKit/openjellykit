import { ENCODE_INFO, type EncodeType } from '@/engines/image-canvas';
import { planComposite, type CompositePlan, type Size } from '@/engines/image-layout';
import { code } from '@/lib/strings';
import type { Options } from './options';

const TYPES = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;

export function outputType(format: Options['format']): EncodeType {
  return TYPES[format];
}

/** The colour to fill first, or undefined to keep transparency. JPEG has no alpha, so always fills. */
export function backgroundFor(options: Pick<Options, 'format' | 'transparent' | 'background'>) {
  if (options.format !== 'jpeg' && options.transparent) return undefined;
  return options.background;
}

/** Where each picture goes, from the tool's options. */
export function planFor(sizes: readonly Size[], options: Options): CompositePlan {
  return planComposite(sizes, {
    layout: options.layout,
    columns: options.columns,
    match: options.match,
    alignX: options.alignX,
    alignY: options.alignY,
    spacing: options.spacing,
    padding: options.padding,
  });
}

/** "combined-side-by-side.png", "combined-grid.jpg"… */
export function outputName(layout: Options['layout'], format: Options['format']): string {
  const shape =
    layout === 'horizontal'
      ? code`side-by-side`
      : layout === 'vertical'
        ? code`top-to-bottom`
        : code`grid`;
  return code`combined-${shape}.${ENCODE_INFO[outputType(format)].extension}`;
}
