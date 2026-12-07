'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import { compileFind } from './logic';
import { fields } from './options';
import type { ReplaceWorkerApi } from './replace.worker';
import { s } from './strings';

const TIME_LIMIT_MS = 3000;

const worker = createWorkerClient<ReplaceWorkerApi>(
  () => new Worker(new URL('./replace.worker.ts', import.meta.url), { type: 'module' }),
);

export default function FindAndReplace() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'replaced.txt' }}
      transform={async (input, options, signal) => {
        if (options.find === '') {
          return { output: input, notice: { tone: 'info', text: s.enterFind } };
        }
        // Syntax errors are caught here, where their detail is not lost.
        compileFind(options);
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          const result = await worker.run((api) => api.findAndReplace(input, options), limit);
          return {
            output: result.output,
            notice:
              result.count === 0
                ? { tone: 'warn', text: s.noMatches }
                : { tone: 'info', text: s.replaced(result.count) },
          };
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
