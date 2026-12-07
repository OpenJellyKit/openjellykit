'use client';

import { FileText, Presentation, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import { readBytes, releaseCanvas } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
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
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { ConvertWorkerApi } from './convert.worker';
import type { Conversion } from './logic';
import { fields } from './options';
import { renderFirstPage } from './preview';
import { pdfName, reportReadout } from './report';
import { s } from './strings';

/*
 * One file in, a PDF and a report out, with a preview: no shell shows a
 * report after converting, so the layout is composed here. Unpacking,
 * reading, laying out and drawing all run in a worker.
 */

const worker = createWorkerClient<ConvertWorkerApi>(
  () => new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' }),
);

const PREVIEW_WIDTH = 480;

type Done = { conversion: Conversion; name: string; inputs: object };
type Job =
  | { state: 'idle' }
  | { state: 'running'; progress: number | null; label: string }
  | { state: 'done'; done: Done }
  | { state: 'error'; error: unknown };

export default function PptxToPdf() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ state: 'idle' });
  const [previewFailed, setPreviewFailed] = useState<Done | null>(null);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const canvas = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      controller.current = null;
    };
  }, []);

  // A new object whenever the file or an option changes: a PDF made from an older one is out of date.
  const inputs = useMemo(() => ({ file, values }), [file, values]);

  const done = job.state === 'done' ? job.done : null;
  const report = useMemo(() => (done ? reportReadout(done.conversion) : null), [done]);
  useEffect(() => {
    if (!done || !canvas.current) return;
    const abort = new AbortController();
    const target = canvas.current;
    renderFirstPage(done.conversion.bytes, target, PREVIEW_WIDTH, abort.signal).catch(
      (error: unknown) => {
        if (!abort.signal.aborted && !isAbortError(error)) setPreviewFailed(done);
      },
    );
    return () => {
      abort.abort();
      releaseCanvas(target);
    };
  }, [done]);

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setFile(next);
    setJob({ state: 'idle' });
  }

  async function loadSample() {
    try {
      const { samplePresentation } = await import('./sample');
      const sample = await samplePresentation();
      if (!mounted.current) return;
      take([sample]);
    } catch (error) {
      if (mounted.current) setRefusal(error);
    }
  }

  async function convert() {
    if (!file) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const startedWith = inputs;
    setJob({ state: 'running', progress: null, label: s.reading });
    try {
      const bytes = await readBytes(file);
      abort.signal.throwIfAborted();
      const conversion = await worker.run(
        (api) =>
          api.convert(
            transfer(bytes, [bytes.buffer as ArrayBuffer]),
            values,
            // Progress travels on its own channel and can arrive after the result
            // (Firefox, Safari): it only ever updates a job that is still running.
            workerCallback((fraction: number, drawn: number, total: number) => {
              if (controller.current !== abort || abort.signal.aborted || !mounted.current) return;
              setJob((current) =>
                current.state === 'running'
                  ? {
                      state: 'running',
                      progress: fraction,
                      label: s.drawing(Math.min(total, drawn + 1), total),
                    }
                  : current,
              );
            }),
          ),
        abort.signal,
      );
      if (abort.signal.aborted || !mounted.current) return;
      setJob({
        state: 'done',
        done: { conversion, name: pdfName(file.name), inputs: startedWith },
      });
    } catch (error) {
      if (!mounted.current) return;
      if (abort.signal.aborted || isAbortError(error)) {
        if (controller.current === abort) setJob({ state: 'idle' });
        return;
      }
      setJob({ state: 'error', error });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }

  const running = job.state === 'running';
  const previewError = done !== null && previewFailed === done;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.presentation}
            actions={
              <IconButton
                label={s.loadSample}
                icon={<Sparkles aria-hidden="true" />}
                disabled={running}
                onClick={() => void loadSample()}
              />
            }
          >
            {file ? (
              <div className="flex items-center gap-3">
                <Presentation aria-hidden="true" className="size-5 shrink-0 text-ink-soft" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">{file.name}</p>
                  <p className="font-mono text-xs text-ink-faint tabular">
                    {formatBytes(file.size)}
                  </p>
                </div>
                <IconButton
                  label={s.removeFile}
                  icon={<X aria-hidden="true" />}
                  disabled={running}
                  onClick={() => {
                    setFile(null);
                    setJob({ state: 'idle' });
                  }}
                />
              </div>
            ) : (
              <Dropzone
                multiple={false}
                accept={runtime?.files?.accept}
                title={s.dropTitle}
                hint={s.dropHint}
                onFiles={take}
              />
            )}
          </Pane>
          {refusal ? <ErrorNotice error={refusal} /> : null}
          <Pane title={s.options}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
          </Pane>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Pane
            title={s.result}
            actions={
              done ? (
                <DownloadButton
                  label={s.download}
                  variant="primary"
                  filename={done.name}
                  type="application/pdf"
                  content={() =>
                    new Blob([done.conversion.bytes as Uint8Array<ArrayBuffer>], {
                      type: 'application/pdf',
                    })
                  }
                />
              ) : null
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={done ? 'secondary' : 'primary'}
                  icon={<FileText aria-hidden="true" />}
                  disabled={running || !file}
                  onClick={() => void convert()}
                >
                  {s.convert}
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
              {done && report ? (
                <>
                  {done.inputs !== inputs ? <Notice tone="warn">{s.stale}</Notice> : null}
                  <Readout data={report} />
                  {previewError ? (
                    <Notice>{s.previewFailed}</Notice>
                  ) : (
                    <canvas
                      ref={canvas}
                      role="img"
                      aria-label={s.previewAlt(done.conversion.pages)}
                      className="h-auto w-full rounded-sm border border-line bg-surface shadow-sm"
                    />
                  )}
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
