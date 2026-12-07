'use client';

import { withTimeoutSignal } from '@/lib/abort';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import { checkPattern } from './logic';
import { fields } from './options';
import type { SplitWorkerApi } from './split.worker';
import { s } from './strings';

const TIME_LIMIT_MS = 3000;

const worker = createWorkerClient<SplitWorkerApi>(
  () => new Worker(new URL('./split.worker.ts', import.meta.url), { type: 'module' }),
);

export default function RegexSplitter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.format === 'json' ? 'pieces.json' : 'pieces.txt'),
      }}
      transform={async (input, options, signal) => {
        // A syntax error is raised here, where its detail survives.
        checkPattern(options);
        const { signal: limit, dispose } = withTimeoutSignal(signal, TIME_LIMIT_MS);
        try {
          const result = await worker.run((api) => api.splitText(input, options), limit);
          if (!result.matched) {
            return { output: result.output, notice: { tone: 'warn', text: s.noSplit } };
          }
          const text =
            result.dropped > 0
              ? s.piecesDropped(result.pieces, result.dropped)
              : s.pieces(result.pieces);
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
