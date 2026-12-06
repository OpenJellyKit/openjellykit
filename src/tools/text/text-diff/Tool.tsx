'use client';

import { ArrowLeftRight, Eraser, GitCompareArrows, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  ProgressBar,
  Readout,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import type { DiffWorkerApi } from './diff.worker';
import { fields } from './options';
import { s } from './strings';

/*
 * This tool needs two inputs, which none of the shells provide, so it is
 * composed directly from the UI kit. Use it as the reference for building a
 * custom layout: ToolLayout for rhythm, Pane for surfaces, FieldsForm for
 * options, useLiveResult for debounced async work, Readout for the result.
 *
 * A custom layout also does for itself what a shell would do for it:
 * useFieldValues gives it the starting values of a preset route, and
 * useInputLimits applies the limits declared in meta.ts to everything that
 * can put text into it.
 *
 * The comparison runs in a worker. How long it takes depends on how different
 * the texts are, not only on how long they are, so it cannot be left on the
 * thread that handles typing.
 */

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

// Most comparisons finish at once; only one that takes longer than this is announced.
const SLOW_AFTER_MS = 400;

export default function TextDiff() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [original, setOriginal] = useState('');
  const [changed, setChanged] = useState('');
  const [slow, setSlow] = useState(false);

  const job = useMemo(() => ({ original, changed, values }), [original, changed, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        if (!current.original && !current.changed) return null;
        // With the signal, an edit made while this is still running terminates
        // it instead of leaving it to finish behind the next comparison.
        return await worker.run(
          (api) => api.compareTexts(current.original, current.changed, current.values),
          signal,
        );
      } finally {
        clearTimeout(announce);
        if (!signal.aborted) setSlow(false);
      }
    },
    200,
  );

  const hasInput = Boolean(original || changed);

  /** Takes a text unless it is over the limit in meta.ts, and says so when it is. */
  function take(next: string, set: (value: string) => void) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) set(next);
  }

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSampleTexts}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setOriginal(s.sampleOriginal);
              setChanged(s.sampleChanged);
            }}
          />
          <IconButton
            label={s.swapOriginalAndChanged}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal(changed);
              setChanged(original);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.clearBothTexts}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal('');
              setChanged('');
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.original} flush>
          <TextArea
            label={s.originalText}
            hideLabel
            bare
            value={original}
            onChange={(next) => take(next, setOriginal)}
            placeholder={s.pasteTheOriginalVersion}
            className="h-56 lg:h-72"
          />
        </Pane>
        <Pane title={s.changed} flush>
          <TextArea
            label={s.changedText}
            hideLabel
            bare
            value={changed}
            onChange={(next) => take(next, setChanged)}
            placeholder={s.pasteTheNewVersion}
            className="h-56 lg:h-72"
          />
        </Pane>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane title={s.differences}>
        {slow && pending && hasInput ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.comparingTheTexts} />
            <span className="shrink-0 text-xs text-ink-faint">{s.comparing}</span>
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : outcome?.ok && outcome.value && hasInput ? (
          <Readout data={outcome.value} />
        ) : (
          <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.nothingToCompareYet}>
            {s.pasteATextOn}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
