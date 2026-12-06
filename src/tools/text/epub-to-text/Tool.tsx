'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { EpubWorkerApi } from './epub.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<EpubWorkerApi>(
  () => new Worker(new URL('./epub.worker.ts', import.meta.url), { type: 'module' }),
);

export default function EpubToText() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      zipName="epub-text.zip"
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        try {
          const outcome = await worker.run((api) => api.convert(file, file.name, options), signal);
          if (outcome.failure) {
            throw new ToolError(outcome.failure.message, { detail: outcome.failure.detail });
          }
          const type =
            options.format === 'markdown'
              ? 'text/markdown;charset=utf-8'
              : 'text/plain;charset=utf-8';
          return outcome.files.map((entry) => ({
            name: entry.name,
            blob: new Blob([entry.text], { type }),
          }));
        } finally {
          // An idle worker would go on holding the book it read.
          worker.terminate();
        }
      }}
    />
  );
}
