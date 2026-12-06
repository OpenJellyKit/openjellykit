'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { AnalyzeWorkerApi } from './analyze.worker';
import { buildReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<AnalyzeWorkerApi>(
  () => new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' }),
);

export default function CsvAnalyzer() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 10 }}
      file={{ title: s.fileTitle, hint: s.fileHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      layout="stack"
      inspect={async ({ text, file }, options, { signal, progress }) => {
        progress(0, s.reading);
        const analysis = await worker.run((api) => api.analyze(file ?? text, options), signal);
        return buildReadout(analysis);
      }}
    />
  );
}
