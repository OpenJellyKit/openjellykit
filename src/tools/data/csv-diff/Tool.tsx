'use client';

import { ArrowLeftRight, Eraser, GitCompareArrows, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  DownloadButton,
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
import type { DiffOutcome } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Two tables need two inputs, which no shell provides, so this follows the custom layout of
 * data/json-diff. The comparison runs in a worker so large tables never block typing.
 */

const worker = createWorkerClient<DiffWorkerApi>(
  () => new Worker(new URL('./diff.worker.ts', import.meta.url), { type: 'module' }),
);

const SLOW_AFTER_MS = 400;

export default function CsvDiff() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile, admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusals, setRefusals] = useState<string[]>([]);
  const [error, setError] = useState<ToolError | null>(null);
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [slow, setSlow] = useState(false);

  const job = useMemo(() => ({ before, after, values }), [before, after, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.before.trim() || !current.after.trim()) return null;
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        const result = await worker.run<DiffOutcome>(
          (api) => api.compareTables(current.before, current.after, current.values),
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

  const hasInput = Boolean(before || after);
  const compared = outcome?.ok && outcome.value ? outcome.value : null;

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
      setBefore(first);
      setAfter(second);
    } else if (first !== undefined) {
      if (!before) setBefore(first);
      else setAfter(first);
    }
  }

  return (
    <ToolLayout>
      <Card className="flex flex-col gap-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
        <div className="flex items-center justify-end gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => {
              setBefore(s.sampleBefore);
              setAfter(s.sampleAfter);
              set('key', 'id');
              setError(null);
            }}
          />
          <IconButton
            label={s.swap}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setBefore(after);
              setAfter(before);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setBefore('');
              setAfter('');
              setError(null);
              setRefusals([]);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.before} flush>
          <TextArea
            label={s.beforeCsv}
            hideLabel
            bare
            value={before}
            onChange={(next) => take(next, setBefore)}
            placeholder={s.pasteBefore}
            className="h-48 lg:h-64"
          />
        </Pane>
        <Pane title={s.after} flush>
          <TextArea
            label={s.afterCsv}
            hideLabel
            bare
            value={after}
            onChange={(next) => take(next, setAfter)}
            placeholder={s.pasteAfter}
            className="h-48 lg:h-64"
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

      <Pane
        title={s.differences}
        actions={
          compared?.report ? (
            <DownloadButton
              filename="csv-differences.csv"
              content={compared.report}
              type="text/csv"
              label={s.downloadReport}
            />
          ) : null
        }
      >
        {slow && pending ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.comparingTables} />
            <span className="shrink-0 text-xs text-ink-faint">{s.comparing}</span>
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : compared ? (
          <Readout data={compared.readout} />
        ) : (
          <EmptyState icon={<GitCompareArrows aria-hidden="true" />} title={s.nothingYet}>
            {s.pasteBoth}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
