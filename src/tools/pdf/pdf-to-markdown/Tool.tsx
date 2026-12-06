'use client';

import { extractPdfText } from '@/engines/pdf-text';
import { readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { documentMarkdown, markdownFileName } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PdfToMarkdown() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="pdf-markdown.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.loadingEngine);
        const { pages } = await extractPdfText(await readBytes(file), {
          signal,
          onPage: (done, total) => progress(done / total, s.pageOf(done + 1, total)),
        });
        const markdown = documentMarkdown(pages, options);
        return {
          name: markdownFileName(file.name),
          blob: new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
        };
      }}
    />
  );
}
