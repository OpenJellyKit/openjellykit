import type { Effect } from '@/engines/pixel-effects';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Added to the file name: "beach.jpg" becomes "beach-solarized.jpg". */
export const SUFFIX = code`solarized`;

/** Saved in the input's format where the browser writes it, otherwise PNG. */
export const KEEP_FORMAT = true;

export function effectOf(options: Options): Effect {
  return { kind: 'solarize', threshold: options.threshold };
}
