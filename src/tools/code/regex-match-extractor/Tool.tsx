'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { ExtractWorkerApi } from './extract.worker';
import { MATCH_LIMIT, prepare } from './logic';
import { fields } from './options';
import { s } from './strings';

const TIME_LIMIT_MS = 3000;

const worker = createWorkerClient<ExtractWorkerApi>(
  () => new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' }),
);

export default function RegexMatchExtractor() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.format === 'json'
            ? 'matches.json'
            : options.format === 'csv'
              ? 'matches.csv'
              : 'matches.txt',
        mime: 'text/plain',
      }}
      transform={async (input, options, signal) => {
        // Pattern and group errors are raised here, where their detail survives.
        prepare(options);
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          const result = await worker.run((api) => api.extract(input, options), limit);
          if (result.count === 0) {
            return { output: '', notice: { tone: 'warn', text: s.noMatches } };
          }
          if (result.truncated) {
            return {
              output: result.output,
              notice: { tone: 'warn', text: s.truncated(MATCH_LIMIT) },
            };
          }
          const text = options.unique
            ? s.extractedUnique(result.count, result.unique)
            : s.extracted(result.count);
          return { output: result.output, notice: { tone: 'info', text } };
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
