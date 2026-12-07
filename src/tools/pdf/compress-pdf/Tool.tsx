'use client';

import { FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PageImage, ProgressEvent } from '@/engines/pdf-recompress';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { bytesToBlob, readBytes } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  Card,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import type { CompressWorkerApi, Refusal } from './compress.worker';
import {
  buildSamplePdf,
  explain,
  flattenPixels,
  flattenReadout,
  optimizeReadout,
  outputName,
  planFor,
  type FlattenPlan,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * No shell shows a report beside the file it made, so this tool is composed
 * from the UI kit. pdf-lib work (reading, rewriting, checking) runs in a
 * worker; flattening draws pages with pdf.js on the page, as pdf-to-images does.
 *
 * Compress, then Cancel, then Save are in one spot: the run button gives way
 * to the result bar while the work runs and while there is a file to save.
 */

const worker = createWorkerClient<CompressWorkerApi>(
  () => new Worker(new URL('./compress.worker.ts', import.meta.url), { type: 'module' }),
);

type Reply<K extends keyof CompressWorkerApi> = Awaited<ReturnType<CompressWorkerApi[K]>>;
type Source = { blob: Blob; name: string; warning: string | null };
type Progress = { fraction: number | null; label: string };
type Result = { readout: ReadoutData; output: Blob | null; name: string; before: number };

function unwrap<T extends object>(reply: T): Exclude<T, Refusal> {
  if ('refused' in reply) {
    const { refused } = reply as Refusal;
    throw new ToolError(refused.message, { detail: refused.detail });
  }
  return reply as Exclude<T, Refusal>;
}

function describeProgress(event: ProgressEvent): Progress {
  switch (event.stage) {
    case 'reading':
      return { fraction: null, label: s.reading };
    case 'cleaning':
      return { fraction: null, label: s.cleaning };
    case 'images': {
      const total = event.total ?? 0;
      const done = event.done ?? 0;
      return {
        fraction: total > 0 ? done / total : null,
        label: s.imageOf(Math.min(done + 1, total), total),
      };
    }
    case 'saving':
      return { fraction: null, label: s.saving };
    case 'checking':
      return { fraction: null, label: s.checking };
  }
}

/** Draws every page as a JPEG with pdf.js, at the plan's resolution. */
async function drawPages(
  data: Uint8Array,
  plan: FlattenPlan,
  signal: AbortSignal,
  progress: (state: Progress) => void,
): Promise<PageImage[]> {
  progress({ fraction: null, label: s.loadingEngine });
  const [{ openPdf }, { canvasToBlob, releaseCanvas }] = await Promise.all([
    import('@/lib/vendor/pdfjs'),
    import('@/lib/files'),
  ]);
  signal.throwIfAborted();
  // pdf.js may hand its copy to its own worker, so give it one of its own.
  const pdf = await openPdf(data.slice());
  try {
    signal.throwIfAborted();
    const pages: PageImage[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal.throwIfAborted();
      progress({
        fraction: (number - 1) / pdf.numPages,
        label: s.drawingPage(number, pdf.numPages),
      });
      const page = await pdf.getPage(number);
      let canvas: HTMLCanvasElement | null = null;
      try {
        signal.throwIfAborted();
        const base = page.getViewport({ scale: 1 });
        const size = flattenPixels(number, base.width, base.height, plan.dpi);
        const viewport = page.getViewport({ scale: size.width / base.width });
        canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        const context = canvas.getContext('2d');
        if (!context) throw new ToolError(s.noDrawingSurface);
        // PDF pages have no background of their own; paper is white.
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size.width, size.height);
        const task = page.render({ canvas, canvasContext: context, viewport });
        const cancelRender = () => task.cancel();
        signal.addEventListener('abort', cancelRender, { once: true });
        try {
          await task.promise;
        } catch (cause) {
          signal.throwIfAborted();
          throw cause;
        } finally {
          signal.removeEventListener('abort', cancelRender);
        }
        signal.throwIfAborted();
        const blob = await canvasToBlob(canvas, 'image/jpeg', plan.quality);
        signal.throwIfAborted();
        const jpeg = new Uint8Array(await blob.arrayBuffer());
        signal.throwIfAborted();
        pages.push({
          width: base.width,
          height: base.height,
          jpeg,
        });
      } finally {
        page.cleanup();
        releaseCanvas(canvas);
      }
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

export default function CompressPdf() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [source, setSource] = useState<Source | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<Result | null>(null);
  // The options the last run used: a result made with others is marked as such.
  const [ranWith, setRanWith] = useState<string | null>(null);
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const job = useRef<AbortController | null>(null);
  const sampleTicket = useRef(0);
  const runButton = useRef<HTMLButtonElement>(null);
  const hadBar = useRef(false);

  useEffect(
    () => () => {
      sampleTicket.current += 1;
      job.current?.abort();
      job.current = null;
    },
    [],
  );

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  function take(blob: Blob, name: string) {
    sampleTicket.current += 1;
    cancel();
    setResult(null);
    const refusal = checkFile({ name, size: blob.size });
    if (refusal) {
      setError(refusal);
      return;
    }
    setError(null);
    setSource({ blob, name, warning: warnFile({ name, size: blob.size }) });
    // A file is in: a result is likely, so the bar that will hold it is fetched now.
    preloadResultBar();
  }

  function clear() {
    sampleTicket.current += 1;
    cancel();
    setSource(null);
    setResult(null);
    setError(null);
  }

  async function loadSample() {
    const ticket = (sampleTicket.current += 1);
    try {
      const sample = bytesToBlob(await buildSamplePdf(), 'application/pdf');
      if (sampleTicket.current !== ticket) return;
      take(sample, s.sampleName);
    } catch (caught) {
      if (sampleTicket.current === ticket) setError(caught);
    }
  }

  async function run() {
    if (!source) return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setResult(null);
    setRanWith(JSON.stringify(values));
    setProgress({ fraction: null, label: s.reading });
    const plan = planFor(values);
    const name = outputName(source.name);
    const before = source.blob.size;
    try {
      const data = await readBytes(source.blob);
      if (job.current !== controller || signal.aborted) return;
      if (plan.kind === 'optimize') {
        setProgress({ fraction: null, label: s.loadingEngine });
        const reply = unwrap(
          await worker.run<Reply<'compress'>>(
            (api) =>
              api.compress(
                transfer(data, [data.buffer]),
                plan,
                // Progress travels on its own channel and can arrive after the result
                // (Firefox, Safari): it only ever updates the job that is still running.
                workerCallback((event: ProgressEvent) => {
                  if (job.current === controller && !signal.aborted) {
                    setProgress(describeProgress(event));
                  }
                }),
              ),
            signal,
          ),
        );
        if (job.current !== controller || signal.aborted) return;
        setResult({
          readout: optimizeReadout(reply.report, plan),
          output:
            reply.report.outcome === 'smaller' ? bytesToBlob(reply.bytes, 'application/pdf') : null,
          name,
          before,
        });
      } else {
        const facts = unwrap(
          await worker.run<Reply<'inspect'>>((api) => api.inspect(data.slice()), signal),
        );
        if (job.current !== controller || signal.aborted) return;
        const pages = await drawPages(data, plan, signal, (state) => {
          if (job.current === controller && !signal.aborted) setProgress(state);
        });
        if (job.current !== controller || signal.aborted) return;
        setProgress({ fraction: null, label: s.building });
        const reply = unwrap(
          await worker.run<Reply<'flatten'>>(
            (api) =>
              api.flatten(
                transfer(
                  pages,
                  pages.map((page) => page.jpeg.buffer),
                ),
                transfer(data, [data.buffer]),
              ),
            signal,
          ),
        );
        if (job.current !== controller || signal.aborted) return;
        setResult({
          readout: flattenReadout(reply.report, facts.signed),
          output:
            reply.report.outcome === 'smaller' ? bytesToBlob(reply.bytes, 'application/pdf') : null,
          name,
          before,
        });
      }
    } catch (caught) {
      if (job.current !== controller || signal.aborted || isAbortError(caught)) return;
      setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress(null);
      }
    }
  }

  const running = progress !== null;
  const notes = explain(values);
  const output = result?.output ?? null;
  const outputs = useMemo(
    () => (result?.output ? [{ name: result.name, blob: result.output }] : []),
    [result],
  );
  const showBar = running || output !== null;
  const stale = ranWith !== null && ranWith !== JSON.stringify(values);
  const percent =
    result && output && result.before > 0
      ? Math.round(((result.before - output.size) / result.before) * 100)
      : 0;
  const runKeys = useRunShortcut(
    source && !running
      ? () => {
          setStartedWithFocus(false);
          void run();
        }
      : undefined,
  );
  // When the bar goes away with nothing to save (cancelled, failed, already
  // compact), a keyboard that was on it is put on the run button.
  useEffect(() => {
    const had = hadBar.current;
    hadBar.current = showBar;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (had && !showBar && lost) runButton.current?.focus();
  }, [showBar]);

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact={Boolean(source)}
        disabled={running}
        title={s.dropTitle}
        onFiles={(files) => {
          const [file] = files;
          if (file) take(file, file.name);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          icon={<Sparkles aria-hidden="true" />}
          disabled={running}
          onClick={() => void loadSample()}
        >
          {s.loadSample}
        </Button>
        {source ? (
          <Button size="sm" variant="ghost" icon={<X aria-hidden="true" />} onClick={clear}>
            {s.clear}
          </Button>
        ) : null}
      </div>
      {source ? (
        <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
          <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
          <span className="min-w-0 break-all">
            {s.selectedFile(source.name, formatBytes(source.blob.size))}
          </span>
        </p>
      ) : null}
      {source?.warning ? <Notice tone="warn">{source.warning}</Notice> : null}

      <Card>
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Card>
      <Notice tone={values.method === 'flatten' ? 'warn' : 'info'}>
        {notes.map((note) => (
          <p key={note} className="[&+&]:mt-2">
            {note}
          </p>
        ))}
      </Notice>

      {showBar ? (
        <LazyResultBar
          region
          status={running ? 'working' : stale ? 'stale' : 'done'}
          headline={s.madeSmaller(percent)}
          detail={
            result && output
              ? s.sizeFromTo(formatBytes(result.before), formatBytes(output.size))
              : undefined
          }
          outputs={outputs}
          progress={progress?.fraction ?? null}
          progressLabel={progress?.label}
          onCancel={cancel}
          onRunAgain={source && !running ? () => void run() : undefined}
          runAgainLabel={s.compressAgain}
          runShortcut={runKeys}
          takeFocus={startedWithFocus}
          next={runtime?.next}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={runButton}
            variant="primary"
            size="lg"
            disabled={!source || running}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            title={runKeys ? s.withShortcut(s.compress, runKeys) : undefined}
            onClick={(event) => {
              // The button gives way to the bar: if the keyboard was on it, Cancel takes it over.
              setStartedWithFocus(document.activeElement === event.currentTarget);
              void run();
            }}
          >
            {s.compress}
          </Button>
        </div>
      )}
      {error ? <ErrorNotice error={error} /> : null}

      <Pane title={s.resultTitle}>
        {result ? (
          <div className="flex flex-col gap-4">
            <div role="status">
              <Readout data={result.readout} />
            </div>
          </div>
        ) : (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
