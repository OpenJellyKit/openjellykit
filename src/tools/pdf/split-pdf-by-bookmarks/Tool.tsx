'use client';

import { bytesToBlob, readBytes } from '@/lib/files';
import { FileConverterShell } from '@/shells';
import { splitByBookmarks, summarize } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SplitPdfByBookmarks() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => {
        const { pages, topLevel } = await summarize(await readBytes(file));
        return s.summary(pages, topLevel);
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const files = await splitByBookmarks(await readBytes(file), options, {
          signal,
          onProgress: (done, total) => progress(done / total, s.fileOf(done + 1, total)),
        });
        return files.map((part) => ({
          name: part.name,
          blob: bytesToBlob(part.data, 'application/pdf'),
        }));
      }}
    />
  );
}
