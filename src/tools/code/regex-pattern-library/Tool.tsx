'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { LibraryWorkerApi } from './library.worker';
import { fields } from './options';
import { s } from './strings';

const TIME_LIMIT_MS = 5000;

const worker = createWorkerClient<LibraryWorkerApi>(
  () => new Worker(new URL('./library.worker.ts', import.meta.url), { type: 'module' }),
);

export default function RegexPatternLibrary() {
  return (
    <InspectorShell
      fields={fields}
      input={{
        label: s.inputLabel,
        placeholder: s.inputPlaceholder,
        sample: s.sample,
        rows: 8,
      }}
      resultTitle={s.pattern}
      emptyHint={s.emptyHint}
      inspect={async ({ text }, options, { signal }) => {
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          return await worker.run((api) => api.inspectText(text, options), limit);
        } catch (error) {
          if (limit.aborted && !signal.aborted) {
            throw new ToolError(s.tooSlow, { detail: s.tooSlowDetail });
          }
          throw error;
        } finally {
          dispose();
        }
      }}
    />
  );
}
