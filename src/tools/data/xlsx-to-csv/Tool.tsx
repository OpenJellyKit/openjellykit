'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ConvertWorkerApi } from './convert.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ConvertWorkerApi>(
  () => new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' }),
);

export default function XlsxToCsv() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName="sheets.zip"
      dropTitle={s.dropTitle}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        try {
          const outcome = await worker.run((api) => api.convert(file, file.name, options), signal);
          if (outcome.failure) {
            throw new ToolError(outcome.failure.message, { detail: outcome.failure.detail });
          }
          return outcome.files.map((entry) => ({
            name: entry.name,
            blob: bytesToBlob(entry.bytes, 'text/csv'),
          }));
        } finally {
          // An idle worker would go on holding the workbook it read.
          worker.terminate();
        }
      }}
    />
  );
}
