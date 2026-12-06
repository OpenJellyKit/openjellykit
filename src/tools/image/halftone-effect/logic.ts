import type { HalftoneFileOptions } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Added to the file name: "beach.jpg" becomes "beach-halftone.png". */
export const SUFFIX = code`halftone`;

export function halftoneOptionsOf(options: Options): HalftoneFileOptions {
  return {
    cell: options.cell,
    angle: options.angle,
    ink: options.ink,
    paper: options.transparent ? null : options.paper,
    format: options.format,
  };
}
