'use client';

import { FileSpreadsheet, FileText, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { readBytes } from '@/lib/files';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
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
  ReadoutStatus,
  Spinner,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { BookSummary } from './logic';
import { fileReadout, pdfName, resultReadout } from './report';
import { fields } from './options';
import type { SheetWorkerApi } from './sheet.worker';
import { s } from './strings';

/*
 * One file in, a summary of what it holds, the options, then the PDF with a report of what was
 * done. No shell has that shape. Reading and laying out run in a worker, which keeps the file
 * it read so making the PDF does not read it twice.
 */

const worker = createWorkerClient<SheetWorkerApi>(
  () => new Worker(new URL('./sheet.worker.ts', import.meta.url), { type: 'module' }),
);

type Chosen = { key: string; file: File; bytes: Uint8Array };
/** What the worker said about a file, read with a delimiter; `of` names both. */
type Inspection =
  | { of: string; state: 'done'; summary: BookSummary }
  | { of: string; state: 'error'; error: unknown };
type Built = {
  bytes: Uint8Array;
  name: string;
  readout: ReturnType<typeof resultReadout>;
  inputs: object;
};
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null; label: string }
  | { state: 'done'; built: Built }
  | { state: 'error'; error: unknown };

let counter = 0;

export default function ExcelToPdf() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [inspected, setInspected] = useState<Inspection | null>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const controller = useRef<AbortController | null>(null);

  const inputs = useMemo(() => ({ chosen, values }), [chosen, values]);
  const textOnly = !(runtime?.files?.accept ?? []).some((type) => type === '.xlsx');
  const delimiter = values.delimiter;
  const wanted = chosen ? `${chosen.key} ${delimiter}` : null;
  // Until the worker answers for this file and delimiter, the file is being read.
  const inspection =
    wanted === null
      ? { state: 'idle' as const }
      : inspected?.of === wanted
        ? inspected
        : { state: 'reading' as const };

  useEffect(() => {
    if (!chosen || wanted === null) return;
    let current = true;
    worker
      .run((api) => api.inspect(chosen.key, chosen.bytes, chosen.file.name, delimiter))
      .then(
        (summary) => {
          if (current) setInspected({ of: wanted, state: 'done', summary });
        },
        (error: unknown) => {
          if (current && !isAbortError(error)) setInspected({ of: wanted, state: 'error', error });
        },
      );
    return () => {
      current = false;
    };
  }, [chosen, delimiter, wanted]);

  async function choose(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setJob({ state: 'idle' });
    counter += 1;
    setChosen({ key: String(counter), file, bytes: await readBytes(file) });
  }

  function remove() {
    controller.current?.abort();
    setChosen(null);
    setInspected(null);
    setJob({ state: 'idle' });
    setRefusal(null);
  }

  async function make() {
    if (!chosen) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const startedWith = inputs;
    setJob({ state: 'running', progress: null, label: s.layingOut });
    try {
      const result = await worker.run(
        (api) =>
          api.convert(
            chosen.key,
            chosen.bytes,
            chosen.file.name,
            values,
            // Progress can arrive after the result in some browsers: only a running job takes it.
            workerCallback((fraction: number) => {
              if (controller.current !== abort) return;
              setJob((now) =>
                now.state === 'running'
                  ? { state: 'running', progress: fraction, label: s.layingOut }
                  : now,
              );
            }),
          ),
        abort.signal,
      );
      setJob({
        state: 'done',
        built: {
          bytes: result.bytes,
          name: pdfName(chosen.file.name),
          // The summary may not have arrived yet when Make is pressed: the result says it too.
          readout: resultReadout(result, result.extras),
          inputs: startedWith,
        },
      });
    } catch (error) {
      setJob(isAbortError(error) ? { state: 'idle' } : { state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  const running = job.state === 'running';
  const built = job.state === 'done' ? job.built : null;
  const about = inspection.state === 'done' ? fileReadout(inspection.summary) : null;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {chosen ? (
            <Pane
              title={s.fileTitle}
              actions={
                <IconButton
                  label={s.removeFile}
                  icon={<X aria-hidden="true" />}
                  disabled={running}
                  onClick={remove}
                />
              }
            >
              <div className="flex flex-col gap-3">
                <p className="flex min-w-0 items-center gap-2 text-sm">
                  <FileSpreadsheet aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
                  <span className="min-w-0 truncate font-medium">{chosen.file.name}</span>
                  <span className="shrink-0 text-ink-soft">{formatBytes(chosen.file.size)}</span>
                </p>
                {inspection.state === 'reading' ? (
                  <p className="flex items-center gap-2 text-sm text-ink-soft">
                    <Spinner />
                    {s.reading}
                  </p>
                ) : null}
                {inspection.state === 'error' ? <ErrorNotice error={inspection.error} /> : null}
                <ReadoutStatus summary={about?.summary} />
                {about ? <Readout data={{ ...about, summary: undefined }} /> : null}
              </div>
            </Pane>
          ) : null}
          <Dropzone
            compact={chosen !== null}
            multiple={false}
            accept={runtime?.files?.accept}
            title={s.dropTitle}
            hint={textOnly ? s.dropHintText : s.dropHint}
            disabled={running}
            onFiles={(files) => void choose(files)}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.optionsTitle}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          </Pane>
          <Pane
            title={s.resultTitle}
            actions={
              built ? (
                <DownloadButton
                  label={s.download}
                  variant="primary"
                  filename={built.name}
                  content={() =>
                    new Blob([built.bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })
                  }
                />
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={built ? 'secondary' : 'primary'}
                  icon={<FileText aria-hidden="true" />}
                  disabled={running || !chosen || inspection.state === 'error'}
                  onClick={() => void make()}
                >
                  {s.makePdf}
                </Button>
                {running ? (
                  <Button variant="ghost" onClick={() => controller.current?.abort()}>
                    {s.cancel}
                  </Button>
                ) : null}
              </div>
              {job.state === 'running' ? (
                <ProgressBar value={job.progress} label={job.label} />
              ) : null}
              {job.state === 'error' ? <ErrorNotice error={job.error} /> : null}
              <ReadoutStatus summary={built?.readout.summary} />
              {built ? (
                <>
                  {built.inputs !== inputs ? <Notice tone="warn">{s.stale}</Notice> : null}
                  <Readout data={{ ...built.readout, summary: undefined }} />
                </>
              ) : job.state === 'idle' ? (
                <EmptyState icon={<FileText aria-hidden="true" />} title={s.emptyTitle}>
                  {s.emptyHint}
                </EmptyState>
              ) : null}
            </div>
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
