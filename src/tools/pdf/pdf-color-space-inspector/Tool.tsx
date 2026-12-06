'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { ColorsWorkerApi } from './colors.worker';
import { s } from './strings';

const worker = createWorkerClient<ColorsWorkerApi>(
  () => new Worker(new URL('./colors.worker.ts', import.meta.url), { type: 'module' }),
);

export default function PdfColorSpaceInspector() {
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
