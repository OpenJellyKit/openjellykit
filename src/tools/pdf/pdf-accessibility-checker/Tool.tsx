'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { CheckWorkerApi } from './check.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<CheckWorkerApi>(
  () => new Worker(new URL('./check.worker.ts', import.meta.url), { type: 'module' }),
);

export default function PdfAccessibilityChecker() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      layout="stack"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, _options, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.readingFile);
        return worker.run((api) => api.check(file, file.name), signal);
      }}
    />
  );
}
