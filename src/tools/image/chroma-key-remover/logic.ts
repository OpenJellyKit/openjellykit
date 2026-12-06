import {
  chromaKey,
  parseHexColor,
  toHexColor,
  type KeyStats,
  type Rgb,
} from '@/engines/image-keying';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Standard chroma-key paint colours: the usual studio green and blue. */
export const SCREEN_COLORS = { green: '#00b140', blue: '#0047bb' } as const;

export function keyColor(options: Pick<Options, 'screen' | 'color'>): Rgb {
  return parseHexColor(options.screen === 'custom' ? options.color : SCREEN_COLORS[options.screen]);
}

/**
 * Keys the screen out in place. Throws a `ToolError` when no pixel became even partly
 * transparent, which almost always means the wrong screen colour.
 */
export function removeScreen(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  options: Options,
): KeyStats {
  const key = keyColor(options);
  let alreadyClear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] === 0) alreadyClear++;
  const stats = chromaKey(data, width, height, {
    key,
    tolerance: options.tolerance,
    softness: options.softness,
    spill: options.spill,
  });
  if (stats.softened === 0 && stats.cleared === alreadyClear) {
    throw new ToolError(s.nothingRemoved(toHexColor(key)), { detail: s.nothingRemovedDetail });
  }
  return stats;
}

/** "take 3.MOV.jpg" -> "take 3.MOV-keyed.png": always PNG, which keeps transparency. */
export function outputName(inputName: string): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-keyed.png`;
}
