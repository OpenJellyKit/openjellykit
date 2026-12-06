'use client';

import { extractPdfText } from '@/engines/pdf-text';
import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { documentHtml, documentTitle, htmlFileName } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfToHtml() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-html.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        const { title, pages } = await extractPdfText(await readBytes(file), {
          signal,
          onPage: (done, total) => progress(done / total, s.pageOf(done + 1, total)),
        });
        const html = documentHtml(pages, documentTitle(title, file.name), options);
        return {
          name: htmlFileName(file.name),
          blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
        };
      }}
    />
  );
}
