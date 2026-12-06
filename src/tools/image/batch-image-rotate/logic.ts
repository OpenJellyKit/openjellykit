import type { EncodeType, RenderGeometry, Size } from '@/engines/image-canvas';
import { outputName } from '@/engines/image-output';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** The same turn and mirrors for every file, as the image-canvas engine draws them. */
export function rotationGeometry(options: Pick<Options, 'turn' | 'flipH' | 'flipV'>) {
  const rotate = Number(options.turn);
  if (rotate === 0 && !options.flipH && !options.flipV) throw new ToolError(s.nothingToDo);
  return {
    rotate,
    flipH: options.flipH,
    flipV: options.flipV,
  } satisfies RenderGeometry;
}

/** "IMG_0042.HEIC" turned and saved as PNG -> "IMG_0042-rotated.png". */
export function rotatedName(inputName: string, type: EncodeType): string {
  return outputName(inputName, type, '-rotated');
}

/** The note shown beside each file in the queue. */
export function describeSource(size: Size, animated: boolean): string {
  return animated ? s.animated(size.width, size.height) : s.dimensions(size.width, size.height);
}
