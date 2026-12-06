import type { Effect } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Added to the file name: "beach.jpg" becomes "beach-posterized.jpg". */
export const SUFFIX = code`posterized`;

/** Always PNG: flat colours and hard edges are what JPEG compresses worst. */
export const KEEP_FORMAT = false;

export function effectOf(options: Options): Effect {
  return { kind: 'posterize', levels: options.levels };
}
