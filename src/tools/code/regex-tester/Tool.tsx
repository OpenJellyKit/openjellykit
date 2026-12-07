'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { InspectorShell } from '@/shells';
import { compileRegex, regexReadout } from './logic';
import type { RegexWorkerApi } from './regex.worker';
import { s } from './strings';
import { fields } from './options';

const SAMPLE = s.contactsForTheLisbon;

const TIME_LIMIT_MS = 3000;

const worker = createWorkerClient<RegexWorkerApi>(
  () => new Worker(new URL('./regex.worker.ts', import.meta.url), { type: 'module' }),
);

export default function RegexTester() {
  return (
    <InspectorShell
      fields={fields}
      input={{ label: s.testText, placeholder: s.textToSearch, sample: SAMPLE, rows: 10 }}
      resultTitle={s.matches}
      emptyHint={s.enterSomeTestText}
      inspect={async ({ text }, options, { signal }) => {
        // Syntax errors are caught here, where their detail is not lost.
        compileRegex(options);
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          const result = await worker.run((api) => api.runRegex(text, options), limit);
          return regexReadout(text, result);
        } catch (error) {
          if (limit.aborted && !signal.aborted) {
            throw new ToolError(s.thisPatternTookToo, {
              detail: s.nestedOrOverlappingQuantifiers,
            });
          }
          throw error;
        } finally {
          dispose();
        }
      }}
    />
  );
}
