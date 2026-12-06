'use client';

import { rasterizePdf } from '@/engines/pdf-page-raster';
import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { outputName, planFor } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function InvertPdfColors() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName={s.zipName}
      convert={async (file, options, { signal, progress }) => {
        const plan = planFor(options);
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        const result = await rasterizePdf(data, {
          ...plan,
          signal,
          onProgress: (event) => {
            if (event.stage === 'loading') progress(null, s.loading);
            else if (event.stage === 'page') {
              progress((event.page - 1) / event.pages, s.pageOf(event.page, event.pages));
            } else progress(null, s.saving);
          },
        });
        return { name: outputName(file.name), blob: bytesToBlob(result.bytes, 'application/pdf') };
      }}
    />
  );
}
