'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { JsonPathWorkerApi } from './jsonpath.worker';
import { checkPath } from './logic';
import { fields } from './options';
import { s } from './strings';

const TIME_LIMIT_MS = 10_000;

const worker = createWorkerClient<JsonPathWorkerApi>(
  () => new Worker(new URL('./jsonpath.worker.ts', import.meta.url), { type: 'module' }),
);

export default function JsonpathTester() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, sample: s.sample, rows: 14 }}
      file={{ title: s.orChooseFile }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options, { signal }) => {
        // Path errors are raised here, where their detail survives; the worker would drop it.
        checkPath(options.path);
        const source = file ? await file.text() : text;
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          return await worker.run((api) => api.runQuery(source, options), limit);
        } catch (error) {
          if (limit.aborted && !signal.aborted) {
            throw new ToolError(s.tooLong, { detail: s.tooLongDetail });
          }
          throw error;
        } finally {
          dispose();
        }
      }}
    />
  );
}
