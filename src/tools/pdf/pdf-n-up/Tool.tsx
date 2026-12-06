'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { countPages, nUpPdf } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfNUp() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      describe={async (file) => s.pageCount(await countPages(await readBytes(file)))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        const output = await nUpPdf(data, file.name, options, {
          signal,
          onProgress: (done, total) => progress(done / total, s.placing(done, total)),
        });
        progress(null, s.saving);
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
