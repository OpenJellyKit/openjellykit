import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/image-output', {
  cannotWrite: (format: string) => `This browser cannot save ${format} images.`,
  cannotWriteDetail: 'Choose JPEG or PNG, which every browser can save.',
  badTarget: 'Enter a target size of at least 1 KB.',
  targetTooSmall: (smallest: number, target: number) =>
    `Even at the lowest quality this image is ${formatBytes(smallest)}, over the ${formatBytes(target)} target.`,
  targetTooSmallHelp: 'Lower the longest side, or raise the target size.',
});
