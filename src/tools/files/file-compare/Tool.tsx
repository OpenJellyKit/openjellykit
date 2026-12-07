'use client';

import { ArrowLeftRight, FileSearch, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatBytes } from '@/lib/format';
import { createWorkerClient, workerCallback } from '@/lib/worker';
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
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useToolRuntime,
} from '@/ui';
import type { CompareWorkerApi } from './compare.worker';
import { comparisonReadout } from './readout';
import { fields } from './options';
import { s } from './strings';

/*
 * Two file inputs, which no shell provides, so the layout is composed from the
 * kit. The comparison runs in a worker: it reads both files in full, and
 * terminating the worker is the only way to stop that part of the way through.
 */
const worker = createWorkerClient<CompareWorkerApi>(
  () => new Worker(new URL('./compare.worker.ts', import.meta.url), { type: 'module' }),
);

type Side = 'a' | 'b';

export default function FileCompare() {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [files, setFiles] = useState<{ a: File | null; b: File | null }>({ a: null, b: null });
  const [refused, setRefused] = useState<string[]>([]);
  const [fraction, setFraction] = useState<number | null>(null);

  function take(side: Side, incoming: File[]) {
    // Two files dropped on one side fill both sides, which is what was meant.
    const intake = admit(incoming.slice(0, 2));
    setRefused(intake.refused);
    const [first, second] = intake.accepted;
    if (!first) return;
    setFiles((current) => (second ? { a: first, b: second } : { ...current, [side]: first }));
  }

  const job = useMemo(() => ({ ...files, values }), [files, values]);
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) => {
      const { a, b } = current;
      if (!a || !b) return null;
      setFraction(0);
      const result = await worker.run(
        (api) =>
          api.compareFiles(
            a,
            b,
            { hashes: current.values.hashes },
            workerCallback((value: number) => setFraction(value)),
          ),
        signal,
      );
      return comparisonReadout(result, { a: a.name, b: b.name });
    },
    50,
  );

  function sidePane(side: Side) {
    const file = files[side];
    const title = side === 'a' ? s.firstFile : s.secondFile;
    return (
      <Pane
        title={title}
        actions={
          file ? (
            <IconButton
              label={s.removeFile(file.name)}
              icon={<X aria-hidden="true" />}
              onClick={() => setFiles((current) => ({ ...current, [side]: null }))}
            />
          ) : null
        }
      >
        {file ? (
          <p className="mb-3 text-sm break-all">
            <span className="font-medium text-ink">{file.name}</span>{' '}
            <span className="text-ink-soft">{formatBytes(file.size)}</span>
          </p>
        ) : null}
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={!file}
          compact={Boolean(file)}
          title={file ? s.replaceFile(file.name) : side === 'a' ? s.dropFirst : s.dropSecond}
          hint={s.anyType}
          onFiles={(incoming) => take(side, incoming)}
        />
      </Pane>
    );
  }

  const both = Boolean(files.a && files.b);

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <IconButton
          label={s.swapFiles}
          icon={<ArrowLeftRight aria-hidden="true" />}
          disabled={!files.a && !files.b}
          onClick={() => setFiles((current) => ({ a: current.b, b: current.a }))}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {sidePane('a')}
        {sidePane('b')}
      </div>

      {refused.length ? (
        <Notice tone="warn" role="alert">
          {refused.join(' ')}
        </Notice>
      ) : null}

      <Pane title={s.result}>
        {both && pending ? (
          <div className="mb-4 flex items-center gap-3">
            <ProgressBar label={s.comparing} value={fraction} />
            <span className="shrink-0 text-xs text-ink-faint">
              {s.percent(Math.round((fraction ?? 0) * 100))}
            </span>
          </div>
        ) : null}
        {both && outcome && !outcome.ok ? (
          <ErrorNotice error={outcome.error} />
        ) : both && outcome?.ok && outcome.value && !pending ? (
          <Readout data={outcome.value} />
        ) : !both ? (
          <EmptyState icon={<FileSearch aria-hidden="true" />} title={s.nothingYet}>
            {s.addTwoFiles}
          </EmptyState>
        ) : null}
      </Pane>
    </ToolLayout>
  );
}
