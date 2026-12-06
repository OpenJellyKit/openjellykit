import { formatBytes, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/pdf-attachment-extractor', {
  action: 'Save attachments',
  zipName: 'pdf-attachments.zip',
  dropTitle: 'Drop PDFs here',
  reading: 'Reading PDF',
  finding: 'Looking for attached files',
  extracting: (done: number, total: number) => `Extracting file ${done} of ${total}`,
  count: (count: number) => (count === 0 ? 'No attached files' : pluralize(count, 'attached file')),
  none: 'This PDF has no attached files.',
  noneDetail:
    'Nothing is listed in its attachments panel and none of its pages has a file attachment note.',
  unnamed: (index: number) => `attachment-${index}`,
  undecodable: (name: string) =>
    `The attached file “${name}” is stored in a way this tool cannot unpack.`,
  undecodableDetail: (filter: string) => `It is compressed with ${filter}.`,
  tooLarge: (limit: number) =>
    `The attached files unpack to more than ${formatBytes(limit)}, which is more than this tool can hold in memory.`,
});
