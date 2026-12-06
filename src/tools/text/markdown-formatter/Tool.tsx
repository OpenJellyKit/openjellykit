'use client';

import { TextTransformShell } from '@/shells';
import { createWorkerClient } from '@/lib/worker';
import type { FormatWorkerApi } from './format.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<FormatWorkerApi>(
  () => new Worker(new URL('./format.worker.ts', import.meta.url), { type: 'module' }),
);

export default function MarkdownFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'formatted.md', mime: 'text/markdown' }}
      delayMs={300}
      transform={async (input, options, signal) => {
        const result = await worker.run((api) => api.formatMarkdown(input, options), signal);
        if (!result.changed) {
          return { output: result.output, notice: { tone: 'info', text: s.unchanged } };
        }
        return result.output;
      }}
    />
  );
}
