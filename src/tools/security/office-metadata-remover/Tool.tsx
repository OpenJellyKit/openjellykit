'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob, mimeFromName } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { CleanWorkerApi } from './clean.worker';
import { fields } from './options';
import { s } from './strings';

const cleaner = createWorkerClient<CleanWorkerApi>(
  () => new Worker(new URL('./clean.worker.ts', import.meta.url), { type: 'module' }),
);
// A second worker, so that listing a newly added file never waits for, or is ended with, a clean.
const reader = createWorkerClient<CleanWorkerApi>(
  () => new Worker(new URL('./clean.worker.ts', import.meta.url), { type: 'module' }),
);

export default function OfficeMetadataRemover() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.actionLabel}
      zipName="documents-without-metadata.zip"
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      describe={async (file) => {
        const outcome = await reader.run((api) => api.describe(file));
        return outcome.failure ? outcome.failure.message : (outcome.text ?? '');
      }}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.cleaning);
        try {
          // Cancelling ends the worker, which is the only way to stop it part-way through a file.
          const outcome = await cleaner.run((api) => api.clean(file, options), signal);
          if (outcome.failure || !outcome.bytes) {
            throw new ToolError(outcome.failure?.message ?? s.damaged, {
              detail: outcome.failure?.detail,
            });
          }
          // Same name and format: the document is the same, minus what it said about its authors.
          return {
            name: file.name,
            blob: bytesToBlob(outcome.bytes, file.type || mimeFromName(file.name)),
          };
        } finally {
          // An idle worker would go on holding the document it read.
          cleaner.terminate();
        }
      }}
    />
  );
}
