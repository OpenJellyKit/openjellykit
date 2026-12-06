'use client';

import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import { fields } from './options';
import { s } from './strings';
import type { ValidateWorkerApi } from './validate.worker';

const worker = createWorkerClient<ValidateWorkerApi>(
  () => new Worker(new URL('./validate.worker.ts', import.meta.url), { type: 'module' }),
);

export default function JsonValidator() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 14 }}
      file={{ title: s.dropFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, _options, { signal, progress }) => {
        progress(null, s.checking);
        const source = file ? await file.text() : text;
        signal.throwIfAborted();
        return worker.run((api) => api.validateJson(source), signal);
      }}
    />
  );
}
