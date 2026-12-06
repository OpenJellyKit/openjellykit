'use client';

import { useMemo } from 'react';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  ErrorNotice,
  FieldsForm,
  Pane,
  Readout,
  Spinner,
  ToolLayout,
  useFieldValues,
  useLiveResult,
} from '@/ui';
import type { FilterWorkerApi } from './filter.worker';
import { chainCss, filterReadout, type Found } from './readout';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<FilterWorkerApi>(
  () => new Worker(new URL('./filter.worker.ts', import.meta.url), { type: 'module' }),
);

function Comparison({ found, fromAnyColor }: { found: Found; fromAnyColor: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {/* The colors and the filter are the tool's output, so they are inline styles. */}
      <figure className="flex flex-col gap-1">
        <div
          role="img"
          aria-label={s.targetSwatch(found.target)}
          className="h-20 rounded-md border border-line"
          style={{ background: found.target }}
        />
        <figcaption className="text-sm text-ink-soft">{s.target}</figcaption>
      </figure>
      <figure className="flex flex-col gap-1">
        <div
          role="img"
          aria-label={s.filteredSwatch}
          className="h-20 rounded-md border border-line"
          style={{
            background: '#000000',
            filter: chainCss(found.solution.chain, fromAnyColor),
          }}
        />
        <figcaption className="text-sm text-ink-soft">{s.filtered}</figcaption>
      </figure>
    </div>
  );
}

export default function CssFilterFromColor() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const request = useMemo(
    () => ({ color: values.color, attempt: values.attempt }),
    [values.color, values.attempt],
  );
  const live = useLiveResult(
    request,
    (input, signal) => worker.run((api) => api.solveColor(input.color, input.attempt), signal),
    150,
  );
  const found = live.outcome?.ok ? live.outcome.value : null;
  const error = live.outcome && !live.outcome.ok ? live.outcome.error : null;
  const busy = live.pending || !live.outcome;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Card className="flex flex-col gap-4 p-4">
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Card>
        <Pane title={s.resultTitle}>
          <div className="flex flex-col gap-4">
            <div role="status" aria-live="polite" className="min-h-6 text-sm text-ink-soft">
              {busy ? (
                <span className="inline-flex items-center gap-2">
                  <Spinner />
                  {s.searching}
                </span>
              ) : null}
            </div>
            {error ? <ErrorNotice error={error} /> : null}
            {found && !error ? (
              <>
                <Comparison found={found} fromAnyColor={values.fromAnyColor} />
                <Readout data={filterReadout(found, values.fromAnyColor)} />
              </>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
