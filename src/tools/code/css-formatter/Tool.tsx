'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { CssOutcome, CssWorkerApi } from './css.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<CssWorkerApi>(
  () => new Worker(new URL('./css.worker.ts', import.meta.url), { type: 'module' }),
);

export default function CssFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'minify' ? 'styles.min.css' : 'styles.css'),
        mime: 'text/css',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<CssOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, summary } = outcome;
        return summary ? { output, notice: { tone: 'ok', text: summary } } : output;
      }}
    />
  );
}
