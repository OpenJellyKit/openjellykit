import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('pdf/split-pdf-by-size', {
  size: 'Largest part',
  sizeHelp: 'Each part is kept at or under this size, unless a single page is larger.',
  unit: 'Unit',
  kb: 'KB',
  mb: 'MB',
  action: 'Split by size',
  zipName: 'pdf-parts.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  measuring: (done: number, total: number) => `Measuring parts: page ${done} of ${total}`,
  pageCount: (count: number) => pluralize(count, 'page'),
  partSuffix: (index: number, total: number) => `part-${index}-of-${total}`,
  oversizeSuffix: (index: number, total: number) => `part-${index}-of-${total}-over-limit`,
  sizeRange: 'Choose a size from 20 KB to 2,000 MB.',
  alreadySmall: (limit: number) => `This PDF is already under ${formatBytes(limit)}.`,
  alreadySmallDetail: (size: number) => `At ${formatBytes(size)}, it fits as it is.`,
});
