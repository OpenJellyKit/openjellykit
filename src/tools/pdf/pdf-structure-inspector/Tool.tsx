'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { StructureWorkerApi } from './structure.worker';
import { s } from './strings';

const worker = createWorkerClient<StructureWorkerApi>(
  () => new Worker(new URL('./structure.worker.ts', import.meta.url), { type: 'module' }),
);

export default function PdfStructureInspector() {
  return (
    <InspectorShell
      source="file"
      layout="stack"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.readingFile);
        return worker.run((api) => api.inspect(file), signal);
      }}
    />
  );
}
