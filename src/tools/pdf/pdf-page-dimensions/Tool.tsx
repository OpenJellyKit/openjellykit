'use client';

import type { PdfGeometry } from '@/engines/pdf-geometry';
import { isAbortError, ToolError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import { InspectorShell, type InspectorContext } from '@/shells';
import type { GeometryReply, GeometryWorkerApi } from './geometry.worker';
import { dimensionsReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<GeometryWorkerApi>(
  () => new Worker(new URL('./geometry.worker.ts', import.meta.url), { type: 'module' }),
);

// Switching the box unit rebuilds the report without reading the PDF again.
const read = new WeakMap<File, Promise<PdfGeometry>>();

async function geometryOf(
  file: File,
  { signal, progress }: InspectorContext,
): Promise<PdfGeometry> {
  for (;;) {
    let geometry = read.get(file);
    if (!geometry) {
      progress(null, s.reading);
      geometry = (async () => {
        const data = await readBytes(file);
        const result = await worker.run<GeometryReply>(
          (api) => api.read(transfer(data, [data.buffer])),
          signal,
        );
        if (result.ok) return result.geometry;
        if (result.error.expected) {
          throw new ToolError(result.error.message, { detail: result.error.detail });
        }
        throw new Error(result.error.detail ?? result.error.message);
      })();
      read.set(file, geometry);
    }
    try {
      return await geometry;
    } catch (error) {
      if (read.get(file) === geometry) read.delete(file);
      // A read cancelled for an earlier run is started again for this one.
      if (signal.aborted || !isAbortError(error)) throw error;
    }
  }
}

export default function PdfPageDimensions() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      layout="stack"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      // With source="file", the shell only calls this once a file is chosen.
      inspect={async ({ file }, options, context) =>
        dimensionsReadout(await geometryOf(file as File, context), options)
      }
    />
  );
}
