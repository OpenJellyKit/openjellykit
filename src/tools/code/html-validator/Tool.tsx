'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import type { HtmlWorkerApi } from './html.worker';
import { activeRules, lintReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

const TIME_LIMIT_MS = 10_000;

const worker = createWorkerClient<HtmlWorkerApi>(
  () => new Worker(new URL('./html.worker.ts', import.meta.url), { type: 'module' }),
);

export default function HtmlValidator() {
  return (
    <InspectorShell
      fields={fields}
      source="both"
      optionsPlacement="side"
      input={{ label: s.inputLabel, placeholder: s.placeholder, sample: s.sample, rows: 14 }}
      file={{ title: s.dropTitle }}
      resultTitle={s.resultTitle}
      emptyHint={s.emptyHint}
      inspect={async ({ text, file }, options, { signal }) => {
        const html = file ? await file.text() : text;
        signal.throwIfAborted();
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          const result = await worker.run((api) => api.lintHtml(html, activeRules(options)), limit);
          return lintReadout(result);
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
