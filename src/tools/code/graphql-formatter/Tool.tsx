'use client';

import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import type { GraphqlOutcome, GraphqlWorkerApi } from './graphql.worker';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<GraphqlWorkerApi>(
  () => new Worker(new URL('./graphql.worker.ts', import.meta.url), { type: 'module' }),
);

export default function GraphqlFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.indent === 'compact' ? 'compact.graphql' : 'formatted.graphql',
        mime: 'application/graphql',
      }}
      transform={async (input, options, signal) => {
        const outcome = await worker.run<GraphqlOutcome>((api) => api.run(input, options), signal);
        if (!outcome.ok) throw new ToolError(outcome.message, { detail: outcome.detail });
        const { output, summary, warnings } = outcome;
        return warnings.length > 0
          ? { output, notice: { tone: 'warn', text: [summary, ...warnings].join(' ') } }
          : { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
