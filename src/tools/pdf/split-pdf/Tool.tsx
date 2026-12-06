'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { splitPdf } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function SplitPdf() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.splitPdf}
      zipName="split-pages.zip"
      dropTitle={s.dropAPdfHere}
      headline={({ inputs, outputs }) => s.splitInto(inputs.length, outputs.length)}
      describe={async (file) => {
        // pdf-lib is loaded here, on first use, not when the page opens.
        const { PDFDocument } = await import('pdf-lib');
        const pages = (
          await PDFDocument.load(await readBytes(file), { updateMetadata: false })
        ).getPageCount();
        return s.pageCount(pages);
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.readingPdf);
        const outputs = await splitPdf(await readBytes(file), file.name, options, {
          signal,
          onProgress: (done, total) => progress(done / total, s.fileOf(done + 1, total)),
        });
        return outputs.map((output) => ({
          name: output.name,
          blob: bytesToBlob(output.data, 'application/pdf'),
        }));
      }}
    />
  );
}
