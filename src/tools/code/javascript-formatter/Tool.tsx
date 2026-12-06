'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { FormatOutcome, FormatWorkerApi } from './format.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<FormatWorkerApi>(
  () => new Worker(new URL('./format.worker.ts', import.meta.url), { type: 'module' }),
);

export default function JavascriptFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.language === 'typescript' ? 'formatted.ts' : 'formatted.js',
        mime: 'text/javascript',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<FormatOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        return outcome.output;
      }}
    />
  );
}
