'use client';

import { rasterizeWithCanvas } from '@/engines/pdf-text-overlay';
import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { addHeaderFooter, countPages } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfHeaderFooter() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => s.pageCount(await countPages(await readBytes(file)))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        const output = await addHeaderFooter(data, file.name, options, {
          signal,
          rasterize: rasterizeWithCanvas,
          onProgress: (done, total) => progress(done / total, s.stamping(done, total)),
        });
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
