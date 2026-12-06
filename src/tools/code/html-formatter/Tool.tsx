'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { HtmlOutcome, HtmlWorkerApi } from './html.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<HtmlWorkerApi>(
  () => new Worker(new URL('./html.worker.ts', import.meta.url), { type: 'module' }),
);

export default function HtmlFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'minify' ? 'page.min.html' : 'page.html'),
        mime: 'text/html',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<HtmlOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, summary, warnings } = outcome;
        if (warnings.length > 0) {
          return { output, notice: { tone: 'warn', text: [summary, ...warnings].join(' ') } };
        }
        return summary ? { output, notice: { tone: 'ok', text: summary } } : output;
      }}
    />
  );
}
