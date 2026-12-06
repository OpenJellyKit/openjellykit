'use client';

import { extractPdfText } from '@/engines/pdf-text';
import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { documentText, textFileName } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfToText() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-text.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        const { pages } = await extractPdfText(await readBytes(file), {
          signal,
          onPage: (done, total) => progress(done / total, s.pageOf(done + 1, total)),
        });
        const text = documentText(pages, options);
        return {
          name: textFileName(file.name),
          blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
        };
      }}
    />
  );
}
