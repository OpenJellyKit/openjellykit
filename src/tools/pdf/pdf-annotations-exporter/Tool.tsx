'use client';

import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { exportAnnotations, readAnnotations } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfAnnotationsExporter() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-annotations.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        // pdf.js and its worker are fetched here, on first use.
        const list = await readAnnotations(await readBytes(file), {
          signal,
          onPage: (page, total) => progress((page - 1) / total, s.pageOf(page, total)),
        });
        const output = exportAnnotations(file.name, list, options);
        return {
          name: output.name,
          blob: new Blob([output.text], { type: `${output.mime};charset=utf-8` }),
        };
      }}
    />
  );
}
