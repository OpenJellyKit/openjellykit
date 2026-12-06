'use client';

import { ArrowLeftRight, Eraser, GitCompareArrows, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { DiffWorkerApi } from './diff.worker';
import type { CompareOutcome } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Two documents need two inputs, which no shell provides, so this follows the
 * custom layout of text/text-diff. The comparison runs in a worker so that a
 * large pair of documents never blocks typing and an edit can cancel it.
 */

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

const SLOW_AFTER_MS = 400;

export default function JsonDiff() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile, admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusals, setRefusals] = useState<string[]>([]);
  const [error, setError] = useState<ToolError | null>(null);
  const [original, setOriginal] = useState('');
  const [changed, setChanged] = useState('');
  const [slow, setSlow] = useState(false);

  const job = useMemo(() => ({ original, changed, values }), [original, changed, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.original.trim() || !current.changed.trim()) return null;
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        const result = await worker.run<CompareOutcome>(
          (api) => api.compareDocuments(current.original, current.changed, current.values),
          signal,
        );
        if (!result.ok) throw new ToolError(result.message, { detail: result.detail });
        return result.readout;
      } finally {
        clearTimeout(announce);
        if (!signal.aborted) setSlow(false);
      }
    },
    200,
  );

  const hasInput = Boolean(original || changed);

  function take(next: string, assign: (value: string) => void) {
    const tooLarge = checkText(next);
    setError(tooLarge);
    if (!tooLarge) assign(next);
  }

  async function openFiles(files: File[]) {
    const { accepted, refused } = admit(files.slice(0, 2));
    const reasons = [...refused];
    const texts: string[] = [];
    for (const file of accepted) {
      const tooLarge = checkTextFile(file);
      if (tooLarge) reasons.push(tooLarge.message);
      else texts.push(await readText(file));
    }
    setRefusals(reasons);
    setError(null);
    const [first, second] = texts;
    if (first !== undefined && second !== undefined) {
      setOriginal(first);
      setChanged(second);
    } else if (first !== undefined) {
      if (!original) setOriginal(first);
      else setChanged(first);
    }
  }

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setOriginal(s.sampleOriginal);
              setChanged(s.sampleChanged);
              setError(null);
            }}
          />
          <IconButton
            label={s.swap}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal(changed);
              setChanged(original);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal('');
              setChanged('');
              setError(null);
              setRefusals([]);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.original} flush>
          <TextArea
            label={s.originalJson}
            hideLabel
            bare
            mono
            value={original}
            onChange={(next) => take(next, setOriginal)}
            placeholder={s.pasteOriginal}
            className="h-56 lg:h-72"
          />
        </Pane>
        <Pane title={s.changed} flush>
          <TextArea
            label={s.changedJson}
            hideLabel
            bare
            mono
            value={changed}
            onChange={(next) => take(next, setChanged)}
            placeholder={s.pasteChanged}
            className="h-56 lg:h-72"
          />
        </Pane>
      </div>

      <Dropzone
        compact
        paste={false}
        accept={runtime?.files?.accept}
        multiple
        title={s.openFiles}
        hint={s.openFilesHint}
        onFiles={(files) => void openFiles(files)}
      />

      {error ? <ErrorNotice error={error} /> : null}
      {refusals.length > 0 ? (
        <Notice tone="warn" role="alert">
          {refusals.join(' ')}
        </Notice>
      ) : null}

      <Pane title={s.differences}>
        {slow && pending ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.comparingDocuments} />
            <span className="shrink-0 text-xs text-ink-faint">{s.comparing}</span>
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : outcome?.ok && outcome.value ? (
          <Readout data={outcome.value} />
        ) : (
          <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.nothingYet}>
            {s.pasteBoth}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
