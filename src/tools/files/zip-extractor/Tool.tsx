'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob, mimeFromName } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ExtractWorkerApi } from './extract.worker';

const worker = createWorkerClient<ExtractWorkerApi>(
  () => new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' }),
);
import { s } from './strings';

export default function ZipExtractor() {
  return (
    <FileConverterShell
      autoRun
      thumbnails
      actionLabel={s.extractAgain}
      zipName="extracted.zip"
      dropTitle={s.dropAZipArchiveHere}
      convert={async (file, _options, { signal, progress }) => {
        progress(null, s.unpacking);
        try {
          // Cancelling ends the worker, which is the only way to stop it part-way through a file.
          const outcome = await worker.run((api) => api.extract(file), signal);
          if (outcome.failure) {
            throw new ToolError(outcome.failure.message, { detail: outcome.failure.detail });
          }
          return outcome.files.map((entry) => ({
            name: entry.path,
            blob: bytesToBlob(entry.data, mimeFromName(entry.path)),
          }));
        } finally {
          // An idle worker would go on holding the archive it read.
          worker.terminate();
        }
      }}
    />
  );
}
