'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import { fields } from './options';
import type { SqlOutcome, SqlWorkerApi } from './sql.worker';
import { s } from './strings';

const worker = createWorkerClient<SqlWorkerApi>(
  () => new Worker(new URL('./sql.worker.ts', import.meta.url), { type: 'module' }),
);

export default function SqlFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => (options.mode === 'minify' ? 'query.min.sql' : 'query.sql'),
        mime: 'application/sql',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<SqlOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, summary } = outcome;
        return summary ? { output, notice: { tone: 'ok', text: summary } } : output;
      }}
    />
  );
}
