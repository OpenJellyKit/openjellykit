'use client';

import type { Readout } from '@/lib/readout';
import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { CountWorkerApi } from './count.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<CountWorkerApi>(
  () => new Worker(new URL('./count.worker.ts', import.meta.url), { type: 'module' }),
);

export default function FrequencyCounter() {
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
      inspect={async ({ text, file }, options, { signal, progress }) => {
        let input = text;
        if (file) {
          progress(null, s.readingFile);
          input = await file.text();
          signal.throwIfAborted();
        }
        progress(null, s.counting);
        return worker.run(
          (api): Promise<Readout> => api.inspectFrequencies(input, options),
          signal,
        );
      }}
    />
  );
}
