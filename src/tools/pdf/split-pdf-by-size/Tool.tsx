'use client';

import { ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { countPages } from './logic';
import { fields } from './options';
import type { SplitReply, SplitWorkerApi } from './split.worker';
import { s } from './strings';

const worker = createWorkerClient<SplitWorkerApi>(
  () => new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' }),
);

export default function SplitPdfBySize() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      zipName={s.zipName}
      dropTitle={s.dropTitle}
      describe={async (file) => s.pageCount(await countPages(await readBytes(file)))}
      convert={async (file, options, { signal, progress }) => {
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        const result = await worker.run<SplitReply>(
          (api) =>
            api.split(
              transfer(data, [data.buffer]),
              file.name,
              options,
              workerCallback((done: number, total: number) =>
                progress(done / total, s.measuring(Math.min(done + 1, total), total)),
              ),
            ),
          signal,
        );
        if (!result.ok) {
          if (result.error.expected) {
            throw new ToolError(result.error.message, { detail: result.error.detail });
          }
          throw new Error(result.error.detail ?? result.error.message);
        }
        return result.parts.map((part) => ({
          name: part.name,
          blob: bytesToBlob(part.data, 'application/pdf'),
        }));
      }}
    />
  );
}
