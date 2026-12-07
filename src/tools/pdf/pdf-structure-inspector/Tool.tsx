'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { InspectWorkerApi } from './inspect.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<InspectWorkerApi>(
  () => new Worker(new URL('./inspect.worker.ts', import.meta.url), { type: 'module' }),
);

// A number for each file the page is handed. The worker keeps the inspection of the file it read
// last under its number, so switching the report shows the same file again without reading it twice.
const tokens = new WeakMap<File, number>();
let lastToken = 0;

function tokenFor(file: File): number {
  let token = tokens.get(file);
  if (token === undefined) {
    token = ++lastToken;
    tokens.set(file, token);
  }
  return token;
}

export default function PdfStructureInspector() {
  return (
    <InspectorShell
      fields={fields}
      source="file"
      layout="stack"
      file={{ title: s.dropTitle, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ file }, { view }, { signal, progress }) => {
        if (!file) return { sections: [] };
        progress(null, s.readingFile);
        const token = tokenFor(file);
        return worker.run((api) => api.inspect(file, token, view), signal);
      }}
    />
  );
}
