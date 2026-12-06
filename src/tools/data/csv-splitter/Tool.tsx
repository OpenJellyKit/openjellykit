'use client';

import { FileConverterShell } from '@/shells';
import { splitCsv } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CsvSplitter() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="split-csv.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      convert={async (file, options, { signal, progress }) => {
        progress(0, s.reading);
        const parts = await splitCsv(file, file.name, options, {
          signal,
          onProgress: (fraction) => progress(fraction, s.readPercent(Math.round(fraction * 100))),
        });
        const type = file.name.toLowerCase().endsWith('.tsv')
          ? 'text/tab-separated-values'
          : 'text/csv';
        return parts.map((part) => ({ name: part.name, blob: new Blob(part.chunks, { type }) }));
      }}
    />
  );
}
