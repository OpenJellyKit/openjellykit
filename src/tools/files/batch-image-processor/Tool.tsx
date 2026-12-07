'use client';

import { useEffect } from 'react';
import { supportedEncodeTypes } from '@/engines/image-canvas';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import type { ImageWorkerApi } from './image.worker';
import { archiveName, checkOptions, PREFERRED, runPool, TYPE_OF, zipOutputs } from './logic';
import { fields } from './options';
import { canDrawOffMainThread, processImage } from './process';
import { s } from './strings';

const spawn = () => new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' });
// Decoding and encoding are the slow part; a few at once keeps every core busy without
// holding dozens of full-size bitmaps in memory.
const LANES = 4;
const pool = Array.from({ length: LANES }, () => createWorkerClient<ImageWorkerApi>(spawn));

function lanes(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, Math.min(LANES, cores - 1));
}

export default function BatchImageProcessor() {
  const format = useWritableFormat(fields, 'format', TYPE_OF, PREFERRED);
  useEffect(
    () => () => {
      for (const client of pool) client.terminate();
    },
    [],
  );
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <FileConverterShell
        mode="combine"
        fields={format.fields}
        thumbnails
        actionLabel={s.processAll}
        dropTitle={s.dropTitle}
        dropHint={s.dropHint}
        combine={async (files, { name, ...options }, { signal, progress }) => {
          checkOptions(options);
          const writable = await supportedEncodeTypes();
          const offThread = canDrawOffMainThread();
          let done = 0;
          progress(0, s.processing(0, files.length));
          const outputs = await runPool(
            files.length,
            offThread ? lanes() : 1,
            async (index, lane) => {
              const file = files[index] as File;
              try {
                const client = pool[lane];
                const result =
                  offThread && client
                    ? await client.run((api) => api.processImage(file, options, writable), signal)
                    : await processImage(file, options, writable, signal);
                signal.throwIfAborted();
                done++;
                progress(done / (files.length + 1), s.processing(done, files.length));
                return { name: result.name, data: new Uint8Array(await result.blob.arrayBuffer()) };
              } catch (error) {
                if (isAbortError(error) || signal.aborted) throw error;
                const reason = error instanceof Error ? error.message : String(error);
                throw new ToolError(s.couldNotProcess(file.name, reason), { cause: error });
              }
            },
            signal,
          );
          progress(files.length / (files.length + 1), s.zipping);
          const zip = await zipOutputs(outputs, signal);
          return { name: archiveName(name), blob: bytesToBlob(zip, 'application/zip') };
        }}
      />
    </div>
  );
}
