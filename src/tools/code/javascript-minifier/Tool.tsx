'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import { MAP_NAME, OUTPUT_NAME } from './logic';
import type { MinifyOutcome, MinifyWorkerApi } from './minify.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<MinifyWorkerApi>(
  () => new Worker(new URL('./minify.worker.ts', import.meta.url), { type: 'module' }),
);

export default function JavascriptMinifier() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.sourceMap === 'file' ? MAP_NAME : OUTPUT_NAME),
        mime: 'text/javascript',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<MinifyOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, summary, note } = outcome;
        if (note) return { output, notice: { tone: 'info', text: note } };
        return summary ? { output, notice: { tone: 'ok', text: summary } } : output;
      }}
    />
  );
}
