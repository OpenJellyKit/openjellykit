'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import { sizeReadout } from './logic';
import { fields } from './options';
import type { SizeWorkerApi } from './size.worker';
import { s } from './strings';

const worker = createWorkerClient<SizeWorkerApi>(
  () => new Worker(new URL('./size.worker.ts', import.meta.url), { type: 'module' }),
);

export default function PdfSizeAnalyzer() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.analyzing);
        return sizeReadout(await worker.run((api) => api.analyze(file), signal));
      }}
    />
  );
}
