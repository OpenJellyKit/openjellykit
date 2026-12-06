'use client';

import { ArrowLeftRight, Eraser, Merge, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { readText } from '@/lib/files';
import { createWorkerClient } from '@/lib/worker';
import {
  Card,
  CopyButton,
  DownloadButton,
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
import type { JoinWorkerApi } from './join.worker';
import { describeJoin, type JoinOutcome } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * Two tables need two inputs, which no shell provides, so this follows the custom layout of
 * data/json-diff. The join runs in a worker so a pair of large tables never blocks typing.
 */

const worker = createWorkerClient<JoinWorkerApi>(
  () => new Worker(new URL('./join.worker.ts', import.meta.url), { type: 'module' }),
);

const SLOW_AFTER_MS = 400;

export default function CsvJoin() {
  const { values, set } = useFieldValues(fields);
  const { checkText, checkTextFile, admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [refusals, setRefusals] = useState<string[]>([]);
  const [error, setError] = useState<ToolError | null>(null);
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [slow, setSlow] = useState(false);

  const job = useMemo(() => ({ left, right, values }), [left, right, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      if (!current.left.trim() || !current.right.trim()) return null;
      const announce = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
      try {
        const result = await worker.run<JoinOutcome>(
          (api) => api.joinOutcome(current.left, current.right, current.values),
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

  const hasInput = Boolean(left || right);
  const joined = outcome?.ok && outcome.value ? outcome.value : null;
  const filename = joined?.delimiter === '\t' ? 'joined.tsv' : 'joined.csv';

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
      setLeft(first);
      setRight(second);
    } else if (first !== undefined) {
      if (!left) setLeft(first);
      else setRight(first);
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
              setLeft(s.sampleLeft);
              setRight(s.sampleRight);
              setError(null);
            }}
          />
          <IconButton
            label={s.swap}
            icon={<ArrowLeftRight aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setLeft(right);
              setRight(left);
            }}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!hasInput}
            onClick={() => {
              setLeft('');
              setRight('');
              setError(null);
              setRefusals([]);
            }}
          />
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.left} flush>
          <TextArea
            label={s.leftCsv}
            hideLabel
            bare
            value={left}
            onChange={(next) => take(next, setLeft)}
            placeholder={s.pasteLeft}
            className="h-48 lg:h-64"
          />
        </Pane>
        <Pane title={s.right} flush>
          <TextArea
            label={s.rightCsv}
            hideLabel
            bare
            value={right}
            onChange={(next) => take(next, setRight)}
            placeholder={s.pasteRight}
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
        title={s.result}
        flush={Boolean(joined)}
        actions={
          joined ? (
            <>
              <CopyButton text={joined.output} what={s.resultCsv} />
              <DownloadButton
                filename={filename}
                content={joined.output}
                type={joined.delimiter === '\t' ? 'text/tab-separated-values' : 'text/csv'}
              />
            </>
          ) : null
        }
      >
        {slow && pending ? (
          <div className="m-4 flex items-center gap-3">
            <ProgressBar label={s.joiningTables} />
            <span className="shrink-0 text-xs text-ink-faint">{s.joining}</span>
          </div>
        ) : null}
        {outcome && !outcome.ok ? (
          <div className="p-4">
            <ErrorNotice error={outcome.error} />
          </div>
        ) : joined ? (
          <div className="flex flex-col">
            <TextArea
              label={s.resultCsv}
              hideLabel
              bare
              readOnly
              value={joined.output}
              className="h-56 lg:h-72"
            />
            <div className="border-t border-line p-3">
              <Notice tone="ok" role="status">
                {describeJoin(joined.stats).join(' ')}
              </Notice>
            </div>
          </div>
        ) : (
          <EmptyState icon={<Merge aria-hidden="true" />} title={s.nothingYet}>
            {s.pasteBoth}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
