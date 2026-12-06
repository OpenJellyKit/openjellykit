import {
  ENCODE_INFO,
  ENCODE_TYPES,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';
import type { Options } from './options';

/** Re-encoding quality for JPEG, WebP and AVIF: high, so one more save costs little. */
export const QUALITY = 92;

export function flips(direction: Options['direction']): { flipH: boolean; flipV: boolean } {
  return {
    flipH: direction === 'horizontal' || direction === 'both',
    flipV: direction === 'vertical' || direction === 'both',
  };
}

/** Keep the input's format when this browser can write it; otherwise PNG, which all can. */
export function outputType(
  format: ImageFormat | null,
  writable: readonly EncodeType[],
): EncodeType {
  const type = ENCODE_TYPES.find((candidate) => candidate === `image/${format}`);
  return type && writable.includes(type) ? type : 'image/png';
}

/** "beach.JPG" mirrored left to right as JPEG -> "beach-mirrored.jpg". */
export function outputName(
  inputName: string,
  direction: Options['direction'],
  type: EncodeType,
): string {
  const stem = baseName(inputName.trim()) || code`image`;
  const suffix =
    direction === 'horizontal'
      ? code`mirrored`
      : direction === 'vertical'
        ? code`flipped`
        : code`mirrored-flipped`;
  return code`${stem}-${suffix}.${ENCODE_INFO[type].extension}`;
}
