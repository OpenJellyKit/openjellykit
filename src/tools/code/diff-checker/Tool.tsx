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
  TextArea,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { DiffOutcome, DiffWorkerApi } from './diff.worker';
import { DiffView } from './DiffView';
import { fields } from './options';
import { s } from './strings';

/*
 * Two inputs and a table of rows, which no shell provides, so this is composed
 * from the UI kit in the way text/text-diff is. The comparison itself runs in
 * a worker: its cost depends on how different the texts are.
 */

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

const SLOW_AFTER_MS = 400;

export default function DiffChecker() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const [original, setOriginal] = useState('');
  const [changed, setChanged] = useState('');
  const [slow, setSlow] = useState(false);

  const job = useMemo(() => ({ original, changed, options: values }), [original, changed, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.original && !current.changed) return null;
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        const result = await worker.run<DiffOutcome>(
          (api) => api.run(current.original, current.changed, current.options),
          signal,
        );
        if (!result.ok) throw new ToolError(result.message, { detail: result.detail });
        return result;
      } finally {
        clearTimeout(announce);
        if (!signal.aborted) setSlow(false);
      }
    },
    200,
  );

  const hasInput = Boolean(original || changed);

  function take(next: string, apply: (value: string) => void) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) apply(next);
  }

  async function openFiles(files: File[]) {
    const picked = files.slice(0, 2);
    for (const file of picked) {
      const tooLarge = checkTextFile(file);
      if (tooLarge) {
        setRefusal(tooLarge);
        return;
      }
    }
    try {
      const texts = await Promise.all(picked.map((file) => readText(file)));
      setRefusal(null);
      if (texts.length === 2) {
        setOriginal(texts[0] ?? '');
        setChanged(texts[1] ?? '');
      } else if (texts[0] !== undefined) {
        if (!original) setOriginal(texts[0]);
        else setChanged(texts[0]);
      }
    } catch {
      setRefusal(new ToolError(s.fileRefused(picked.map((file) => file.name).join(', '))));
    }
  }

  const result = outcome?.ok ? outcome.value : null;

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
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.swap}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setOriginal(changed);
              setChanged(original);
              setRefusal(null);
            }}
          />
          <IconButton
            label={s.clear}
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

      <Dropzone
        compact
        multiple
        accept={runtime?.files?.accept}
        title={s.openFiles}
        hint={s.openFilesHint}
        onFiles={(files) => void openFiles(files)}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.original} flush>
          <TextArea
            label={s.originalText}
            hideLabel
            bare
            mono
            value={original}
            onChange={(next) => take(next, setOriginal)}
            placeholder={s.originalPlaceholder}
            className="h-48 lg:h-64"
          />
        </Pane>
        <Pane title={s.changed} flush>
          <TextArea
            label={s.changedText}
            hideLabel
            bare
            mono
            value={changed}
            onChange={(next) => take(next, setChanged)}
            placeholder={s.changedPlaceholder}
            className="h-48 lg:h-64"
          />
        </Pane>
      </div>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Pane title={s.differences}>
        {slow && pending && hasInput ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.comparingLabel} />
            <span className="shrink-0 text-xs text-ink-faint">{s.comparing}</span>
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : result && hasInput ? (
          <div className="flex flex-col gap-3">
            <Notice tone={result.identical ? 'ok' : 'info'} role="status">
              {result.identical
                ? original === changed
                  ? s.identical
                  : s.identicalIgnoring
                : s.summary(result.added, result.removed, result.changed)}
            </Notice>
            {result.rows.length > 0 ? <DiffView rows={result.rows} view={values.view} /> : null}
            {result.total > result.rows.length ? (
              <Notice tone="warn">{s.truncated(result.rows.length, result.total)}</Notice>
            ) : null}
          </div>
        ) : (
          <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.nothingYet}>
            {s.nothingYetHint}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
