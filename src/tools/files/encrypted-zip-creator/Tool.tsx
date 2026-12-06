'use client';

import { createWorkerClient, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { ZipWorkerApi } from './zip.worker';
import { archiveFileName, checkPassword } from './logic';
import { fields } from './options';
import { s } from './strings';

// Encryption and deflate run in a worker, so a large batch neither freezes the
// page nor outlives a cancel: aborting ends the worker.
const worker = createWorkerClient<ZipWorkerApi>(
  () => new Worker(new URL('./zip.worker.ts', import.meta.url), { type: 'module' }),
);

export default function EncryptedZipCreator() {
  return (
    <FileConverterShell
      mode="combine"
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      combine={async (files, options, { signal, progress }) => {
        // Checked here as well, so the message arrives before any work starts.
        checkPassword(options.password);
        const entries = files.map((file) => ({
          name: file.name,
          blob: file,
          lastModified: file.lastModified,
        }));
        const blob = await worker.run(
          (api) =>
            api.buildEncryptedZip(
              entries,
              {
                password: options.password,
                hideNames: options.hideNames,
                compression: options.compression,
              },
              workerCallback(progress),
            ),
          signal,
        );
        return { name: archiveFileName(options.name), blob };
      }}
    />
  );
}
