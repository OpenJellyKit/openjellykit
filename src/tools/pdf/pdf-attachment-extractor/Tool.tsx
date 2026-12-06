'use client';

import { bytesToBlob, mimeFromName, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { countAttachments, extractAttachments, outputPath } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfAttachmentExtractor() {
  return (
    <FileConverterShell
      fields={fields}
      autoRun
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => s.count(await countAttachments(await readBytes(file)))}
      convert={async (file, _options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        progress(null, s.finding);
        const attachments = await extractAttachments(data, {
          name: file.name,
          signal,
          progress: (done, total) => progress(done / total, s.extracting(done + 1, total)),
        });
        return attachments.map((attachment) => ({
          name: outputPath(file.name, attachment.name),
          blob: bytesToBlob(attachment.bytes, mimeFromName(attachment.name)),
        }));
      }}
    />
  );
}
