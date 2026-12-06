'use client';

import { canvasTextRasterizer } from '@/engines/pdf-stamp';
import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { addPageNumbers, countPages } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function AddPdfPageNumbers() {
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
        const output = await addPageNumbers(data, file.name, options, {
          rasterize: canvasTextRasterizer(),
          signal,
          onProgress: (done, total) => progress(done / total, s.stamping(done, total)),
        });
        progress(null, s.saving);
        return { name: output.name, blob: bytesToBlob(output.data, 'application/pdf') };
      }}
    />
  );
}
