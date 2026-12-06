'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { InspectWorkerApi } from './inspect.worker';
import { reportFromOutcome, reportReadout, type AnalyzeOutcome } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<InspectWorkerApi>(
  () => new Worker(new URL('./inspect.worker.ts', import.meta.url), { type: 'module' }),
);

export default function SvgInspector() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        rows: 12,
      }}
      file={{ title: s.dropFile, hint: s.dropHint }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, _options, { signal, progress }) => {
        let markup = text ?? '';
        if (file) {
          progress(null, s.readingFile);
          markup = await file.text();
          signal.throwIfAborted();
        }
        progress(null, s.analysing);
        const outcome = await worker.run(
          (api): Promise<AnalyzeOutcome> => api.analyze(markup),
          signal,
        );
        return reportReadout(reportFromOutcome(outcome));
      }}
    />
  );
}
