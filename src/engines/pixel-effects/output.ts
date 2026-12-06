import {
  ENCODE_INFO,
  ENCODE_TYPES,
  type EncodeType,
  type ImageFormat,
} from '@/engines/image-canvas';
import { baseName } from '@/lib/files';
import { code } from '@/lib/strings';

/**
 * The format to save an effect's result in. With `keepFormat`, the input's format when this
 * browser writes it; otherwise, and for flat-colour results that JPEG would smear, PNG.
 */
export function effectOutputType(
  format: ImageFormat | null,
  writable: readonly EncodeType[],
  keepFormat: boolean,
): EncodeType {
  if (!keepFormat) return 'image/png';
  const type = ENCODE_TYPES.find((candidate) => candidate === `image/${format}`);
  return type && writable.includes(type) ? type : 'image/png';
}

/** ("Beach.JPG", "sepia", "jpg") -> "Beach-sepia.jpg". */
export function effectOutputName(inputName: string, suffix: string, extension: string): string {
  const stem = baseName(inputName.trim()) || code`image`;
  return code`${stem}-${suffix}.${extension}`;
}

export function extensionFor(type: EncodeType): string {
  return ENCODE_INFO[type].extension;
}
