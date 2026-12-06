'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { BuildWorkerApi } from './build.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<BuildWorkerApi>(
  () => new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }),
);

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function CsvToXlsx() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      zipName="workbooks.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      combine={async (files, options, { signal, progress }) => {
        progress(null, s.working);
        try {
          const outcome = await worker.run(
            (api) =>
              api.build(
                files.map((file) => ({ name: file.name, blob: file })),
                options,
              ),
            signal,
          );
          if (outcome.failure) {
            throw new ToolError(outcome.failure.message, { detail: outcome.failure.detail });
          }
          return outcome.files.map((entry) => ({
            name: entry.name,
            blob: bytesToBlob(entry.bytes, XLSX_TYPE),
          }));
        } finally {
          worker.terminate();
        }
      }}
    />
  );
}
