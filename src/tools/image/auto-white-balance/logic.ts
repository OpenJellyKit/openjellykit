import type { Balance } from '@/engines/image-tone';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Added to the file name: "beach.jpg" becomes "beach-balanced.jpg". */
export const SUFFIX = code`balanced`;

/** Saved in the input's format where the browser writes it, otherwise PNG. */
export const KEEP_FORMAT = true;

export function balanceOf(options: Options): Balance {
  const raw = Number.isFinite(options.strength) ? options.strength : 100;
  const strength = Math.min(100, Math.max(0, raw)) / 100;
  if (options.method === 'neutral') return { method: 'neutral', color: options.color, strength };
  return { method: options.method, strength };
}
