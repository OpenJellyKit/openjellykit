'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { ConvertOutcome, ConvertWorkerApi } from './convert.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ConvertWorkerApi>(
  () => new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' }),
);

export default function TypeScriptToJavaScript() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.jsx === 'preserve'
            ? 'converted.jsx'
            : options.modules === 'commonjs'
              ? 'converted.cjs'
              : 'converted.js',
        mime: 'text/javascript',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<ConvertOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, notes } = outcome;
        if (notes.length === 0) return { output, notice: { tone: 'ok', text: s.converted } };
        const text = (output === '' ? notes : [s.converted, ...notes]).join(' ');
        return { output, notice: { tone: 'warn', text } };
      }}
    />
  );
}
