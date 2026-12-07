'use client';

import { FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ImageWeights, PageImage } from '@/engines/pdf-recompress';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { bytesToBlob, readBytes } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import type { openPdf } from '@/lib/vendor/pdfjs';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  buildSamplePdf,
  chosen,
  describeStep,
  explain,
  KB,
  MAX_ATTEMPTS,
  outputName,
  PICTURE_LADDER,
  pictureWeights,
  picturePixels,
  resultReadout,
  searchAsPictures,
  shouldTryPictures,
  targetBytes,
  targetLabel,
  type Search,
  type Setting,
  type Trial,
} from './logic';
import { fields } from './options';
import type { Refusal, SearchProgress, SearchWorkerApi } from './search.worker';
import { s } from './strings';

/*
 * No shell shows a report beside the file it made, so this tool is composed
 * from the UI kit. The text-keeping search (pdf-lib and the image codec) runs
 * in a worker on one parse of the file; drawing pages as pictures, the last
 * resort, uses pdf.js on the page, and only when the person allowed it.
 */

const worker = createWorkerClient<SearchWorkerApi>(
  () => new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' }),
);

/** Targets people are most often given, in KB. */
const QUICK_TARGETS = [100, 200, 500, 1024, 2048, 5120, 10240] as const;

type Reply<K extends keyof SearchWorkerApi> = Awaited<ReturnType<SearchWorkerApi[K]>>;
type Source = { blob: Blob; name: string; warning: string | null };
type Progress = { fraction: number | null; label: string };
type Offer = {
  bytes: Uint8Array | null;
  weights: ImageWeights;
  recompressed: number;
  downscaled: number;
};
type Result = { readout: ReadoutData; output: Blob | null; name: string; fits: boolean };

function unwrap<T extends object>(reply: T): Exclude<T, Refusal> {
  if ('refused' in reply) {
    const { refused } = reply as Refusal;
    throw new ToolError(refused.message, { detail: refused.detail });
  }
  return reply as Exclude<T, Refusal>;
}

function describeProgress({ attempt, step, event }: SearchProgress): Progress {
  if (attempt === 0) {
    return { fraction: null, label: event.stage === 'reading' ? s.reading : s.cleaning };
  }
  if (event.stage === 'images' && event.total) {
    const done = event.done ?? 0;
    return {
      fraction: done / event.total,
      label: s.imageOf(attempt, MAX_ATTEMPTS, Math.min(done + 1, event.total), event.total),
    };
  }
  if (event.stage === 'saving' || event.stage === 'checking') {
    return { fraction: null, label: s.saving(attempt, MAX_ATTEMPTS) };
  }
  return {
    fraction: null,
    label: s.attemptOf(attempt, MAX_ATTEMPTS, step ? describeStep(step) : s.stepLossless),
  };
}

/** Draws every page as a JPEG at `setting`, one page at a time. */
async function drawPages(
  pdf: Awaited<ReturnType<typeof openPdf>>,
  setting: Setting,
  signal: AbortSignal,
  progress: (page: number, total: number) => void,
): Promise<PageImage[]> {
  const { canvasToBlob, releaseCanvas } = await import('@/lib/files');
  signal.throwIfAborted();
  const pages: PageImage[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    signal.throwIfAborted();
    progress(number, pdf.numPages);
    const page = await pdf.getPage(number);
    let canvas: HTMLCanvasElement | null = null;
    try {
      signal.throwIfAborted();
      const base = page.getViewport({ scale: 1 });
      const size = picturePixels(base.width, base.height, setting.dpi);
      const viewport = page.getViewport({ scale: size.width / base.width });
      canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new ToolError(s.noDrawingSurface);
      // A PDF page has no background of its own: paper is white.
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
      const blob = await canvasToBlob(canvas, 'image/jpeg', setting.quality);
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
}

export default function CompressPdfToSize() {
  const runtime = useToolRuntime();
  const { checkFile, warnFile } = useInputLimits();
  const { values, set } = useFieldValues(fields);
  const [source, setSource] = useState<Source | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<Result | null>(null);
  const job = useRef<AbortController | null>(null);
  const sampleTicket = useRef(0);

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
    setProgress({ fraction: null, label: s.reading });
    const picturesAllowed = values.pictures;
    try {
      const target = targetBytes(values.targetKb);
      const data = await readBytes(source.blob);
      if (job.current !== controller || signal.aborted) return;
      setProgress({ fraction: null, label: s.loadingEngine });
      const reply = unwrap(
        await worker.run<Reply<'searchKeepingText'>>(
          (api) =>
            api.searchKeepingText(
              transfer(data, [data.buffer]),
              target,
              workerCallback((state: SearchProgress) => {
                if (job.current === controller && !signal.aborted) {
                  setProgress(describeProgress(state));
                }
              }),
            ),
          signal,
        ),
      );
      if (job.current !== controller || signal.aborted) return;
      const search: Search<Offer> = reply.search;

      if (shouldTryPictures(search, picturesAllowed, reply.pageCount)) {
        setProgress({ fraction: null, label: s.loadingEngine });
        const [{ openPdf }, original] = await Promise.all([
          import('@/lib/vendor/pdfjs'),
          readBytes(source.blob),
        ]);
        if (job.current !== controller || signal.aborted) return;
        // pdf.js may hand its copy to its own worker, so it gets one of its own.
        const pdf = await openPdf(original.slice());
        try {
          signal.throwIfAborted();
          await searchAsPictures(
            search,
            async (step): Promise<Trial<Offer>> => {
              const attempt = search.attempts.length + 1;
              const setting = step.kind === 'pictures' ? PICTURE_LADDER[step.index] : undefined;
              if (!setting) throw new ToolError(s.noDrawingSurface);
              const pages = await drawPages(pdf, setting, signal, (page, total) => {
                if (job.current === controller && !signal.aborted) {
                  setProgress({
                    fraction: (page - 1) / total,
                    label: s.drawingPage(attempt, MAX_ATTEMPTS, page, total),
                  });
                }
              });
              signal.throwIfAborted();
              const sizes = pages.map((page) => page.jpeg.length);
              if (job.current === controller && !signal.aborted) {
                setProgress({ fraction: null, label: s.building(attempt, MAX_ATTEMPTS) });
              }
              const built = unwrap(
                await worker.run<Reply<'fromPictures'>>(
                  (api) =>
                    api.fromPictures(
                      transfer(
                        pages,
                        pages.map((page) => page.jpeg.buffer as ArrayBuffer),
                      ),
                      original.slice(),
                    ),
                  signal,
                ),
              );
              return {
                size: built.size,
                payload: {
                  bytes: built.bytes,
                  weights: pictureWeights(sizes),
                  recompressed: 0,
                  downscaled: 0,
                },
              };
            },
            signal,
          );
        } finally {
          await pdf.loadingTask.destroy();
        }
      }

      if (job.current !== controller || signal.aborted) return;
      const offered = chosen(search);
      const readout = resultReadout({
        search,
        pageCount: reply.pageCount,
        imageCount: reply.imageCount,
        signed: reply.signed,
        picturesAllowed,
        before: reply.before,
        after: offered ? offered.payload.weights : null,
        images:
          offered?.step.kind === 'images'
            ? {
                recompressed: offered.payload.recompressed,
                downscaled: offered.payload.downscaled,
              }
            : null,
        floor: reply.floor,
      });
      const bytes = offered?.payload.bytes ?? null;
      setResult({
        readout,
        output: bytes ? bytesToBlob(bytes, 'application/pdf') : null,
        name: outputName(source.name, target, Boolean(search.fit)),
        fits: Boolean(search.fit),
      });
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
  let targetLine: string | null = null;
  let alreadyFits: string | null = null;
  try {
    const target = targetBytes(values.targetKb);
    targetLine = s.targetNow(targetLabel(target), target.toLocaleString('en'));
    if (source && source.blob.size <= target) {
      alreadyFits = s.alreadyBeforeRun(formatBytes(source.blob.size), targetLabel(target));
    }
  } catch {
    // The field keeps its value in range; an empty box only shows no line.
  }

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
        <div className="flex flex-col gap-4">
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          <div role="group" aria-label={s.quickTargets} className="flex flex-wrap gap-2">
            {QUICK_TARGETS.map((kb) => (
              <Button
                key={kb}
                size="sm"
                aria-pressed={values.targetKb === kb}
                disabled={running}
                onClick={() => set('targetKb', kb)}
              >
                {targetLabel(kb * KB)}
              </Button>
            ))}
          </div>
          {targetLine ? <p className="text-sm text-ink-soft">{targetLine}</p> : null}
        </div>
      </Card>
      {alreadyFits ? <Notice tone="info">{alreadyFits}</Notice> : null}
      <Notice tone={values.pictures ? 'warn' : 'info'}>
        {notes.map((note) => (
          <p key={note} className="[&+&]:mt-2">
            {note}
          </p>
        ))}
      </Notice>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!source || running} onClick={() => void run()}>
          {s.run}
        </Button>
        {running ? <Button onClick={cancel}>{s.cancel}</Button> : null}
      </div>
      {progress ? <ProgressBar value={progress.fraction} label={progress.label} /> : null}
      {error ? <ErrorNotice error={error} /> : null}

      <Pane title={s.resultTitle}>
        {result ? (
          <div className="flex flex-col gap-4">
            <div role="status">
              <Readout data={result.readout} />
            </div>
            {result.output ? (
              <div>
                <DownloadButton
                  filename={result.name}
                  content={result.output}
                  label={
                    result.fits
                      ? s.downloadFits(formatBytes(result.output.size))
                      : s.downloadOver(formatBytes(result.output.size))
                  }
                  variant={result.fits ? 'primary' : 'secondary'}
                />
              </div>
            ) : null}
          </div>
        ) : (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
