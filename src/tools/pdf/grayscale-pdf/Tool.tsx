'use client';

import { rasterizePdf } from '@/engines/pdf-page-raster';
import { ToolError } from '@/lib/errors';
import { bytesToBlob, readBytes } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import type { GrayReply, GrayWorkerApi } from './gray.worker';
import { outputName, planFor } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<GrayWorkerApi>(
  () => new Worker(new URL('./gray.worker.ts', import.meta.url), { type: 'module' }),
);

export default function GrayscalePdf() {
  return (
    <FileConverterShell
      fields={fields}
      actionLabel={s.action}
      dropTitle={s.dropTitle}
      dropHint={s.dropHint}
      zipName={s.zipName}
      convert={async (file, options, { signal, progress }) => {
        const plan = planFor(options);
        progress(null, s.reading);
        const data = await readBytes(file);
        signal.throwIfAborted();
        let bytes: Uint8Array<ArrayBuffer>;
        if (plan.method === 'overlay') {
          const reply = await worker.run<GrayReply>(
            (api) =>
              api.overlay(
                transfer(data, [data.buffer]),
                workerCallback((done: number, total: number) =>
                  progress(done / total, s.pageOf(done, total)),
                ),
              ),
            signal,
          );
          if (!reply.ok) {
            if (reply.error.expected) {
              throw new ToolError(reply.error.message, { detail: reply.error.detail });
            }
            throw new Error(reply.error.detail ?? reply.error.message);
          }
          bytes = reply.bytes;
        } else {
          const result = await rasterizePdf(data, {
            dpi: plan.dpi,
            encoding: { kind: 'gray' },
            signal,
            onProgress: (event) => {
              if (event.stage === 'loading') progress(null, s.loading);
              else if (event.stage === 'page') {
                progress((event.page - 1) / event.pages, s.pageOf(event.page, event.pages));
              } else progress(null, s.saving);
            },
          });
          bytes = result.bytes;
        }
        return { name: outputName(file.name), blob: bytesToBlob(bytes, 'application/pdf') };
      }}
    />
  );
}
