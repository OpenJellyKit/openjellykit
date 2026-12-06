import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** What a shell says when it turns input away. See src/lib/limits.ts. */
export const limitStrings = defineStrings('lib/limits', {
  textTooLarge: (size: number, limit: number) =>
    `That is ${formatBytes(size)} of text. This tool works on up to ${formatBytes(limit)}.`,
  textTooLargeDetail: 'Nothing was changed. Try a smaller piece, or split the text first.',
  fileTooLarge: (name: string, size: number, limit: number) =>
    `${name} is ${formatBytes(size)}. This tool takes files up to ${formatBytes(limit)}.`,
  tooManyFiles: (limit: number, left: number) =>
    limit === 1
      ? `This tool works on one file at a time. ${pluralize(left, 'file')} left out.`
      : `This tool takes up to ${pluralize(limit, 'file')} at a time. ${pluralize(left, 'file')} left out.`,
  totalTooLarge: (name: string, limit: number) =>
    `${name} was left out: together the files would be more than ${formatBytes(limit)}, the most this tool takes at once.`,
  largeFileWarning: (name: string, size: number) =>
    `${name} is ${formatBytes(size)}. It may be slow, or more than this device has memory for.`,
  refusedTitle: (count: number) =>
    count === 1 ? 'One file was not added' : `${count} files were not added`,
  warningTitle: 'This may take a while',
});
