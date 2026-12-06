import {
  detectBackground,
  parseHexColor,
  removeBackground,
  toHexColor,
  type KeyStats,
  type Rgb,
} from '@/engines/image-keying';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type SolidResult = { color: Rgb; stats: KeyStats };

/**
 * Removes the background in place: the colour found on the border, or the one chosen. Throws a
 * `ToolError` when nothing new would become transparent, rather than hand back the same picture.
 */
export function removeSolid(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: Options,
): SolidResult {
  const color =
    options.pick === 'custom'
      ? parseHexColor(options.color)
      : detectBackground(data, width, height);
  let alreadyClear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) alreadyClear++;
  const stats = removeBackground(data, width, height, {
    color,
    mode: options.mode,
    tolerance: options.tolerance,
    softness: options.softness,
  });
  let nowClear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) nowClear++;
  if (stats.softened === 0 && nowClear === alreadyClear) {
    throw new ToolError(s.nothingRemoved(toHexColor(color)), { detail: s.nothingRemovedDetail });
  }
  return { color, stats };
}

/** "logo.JPG" -> "logo-transparent.png": the output is always PNG, which keeps transparency. */
export function outputName(inputName: string): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-transparent.png`;
}
