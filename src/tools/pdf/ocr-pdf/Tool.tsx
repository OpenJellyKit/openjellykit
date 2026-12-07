'use client';

import { FileText, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { abortError, isAbortError, ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { bytesToBlob, canvasToBlob, readBytes, releaseCanvas } from '@/lib/files';
import type { Readout as ReadoutData } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { PDFPageProxy } from '@/lib/vendor/pdfjs';
import type { OcrWorker } from '@/lib/vendor/tesseract';
import { createWorkerClient, transfer } from '@/lib/worker';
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
  checkFoundWords,
  checkPageCount,
  choosePages,
  outputName,
  overallProgress,
  pageView,
  placeWords,
  readRecognition,
  renderPlan,
  resultReadout,
  textLayerCharacters,
  type ImageSize,
  type PageView,
  type RunSummary,
} from './logic';
import type { OcrPdfWorkerApi, Refusal } from './ocr-pdf.worker';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * No shell shows a report beside the file it made, so this tool is composed
 * from the UI kit. Three things run off the page: pdf.js parses in its
 * worker, Tesseract recognises in its worker, and pdf-lib opens and writes
 * the file in this tool's worker. The page only draws one page at a time to a
 * canvas, hands its picture to the recogniser and lets it go, so memory stays
 * level however long the document is.
 */

const worker = createWorkerClient<OcrPdfWorkerApi>(
  () => new Worker(new URL('./ocr-pdf.worker.ts', import.meta.url), { type: 'module' }),
  { idleMs: 0 },
);

type Source = { blob: Blob; name: string; warning: string | null };
type Progress = { fraction: number | null; label: string };
type Result = { readout: ReadoutData; output: Blob; name: string };
type Report = (progress: Progress) => void;
type Reply<K extends keyof OcrPdfWorkerApi> = Awaited<ReturnType<OcrPdfWorkerApi[K]>>;

function unwrap<T extends object>(reply: T): Exclude<T, Refusal> {
  if ('refused' in reply) {
    const { refused } = reply as Refusal;
    throw new ToolError(refused.message, { detail: refused.detail });
  }
  return reply as Exclude<T, Refusal>;
}

/** Settles with `work`, or rejects with an AbortError as soon as `signal` fires. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(abortError());
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/*
 * The recogniser takes a moment to start, so one is kept for the visit and
 * reused. Its progress goes to whichever run is current.
 */
let engine: Promise<OcrWorker> | null = null;
let listener: (fraction: number, label: string) => void = () => undefined;

function startEngine(): Promise<OcrWorker> {
  if (engine) return engine;
  const pending = import('@/lib/vendor/tesseract')
    .then(({ createOcrWorker }) =>
      createOcrWorker({
        onProgress: (fraction, label) => listener(fraction, label),
      }),
    )
    .catch((error: unknown) => {
      if (engine === pending) engine = null;
      throw error;
    });
  engine = pending;
  return pending;
}

/** A recogniser cannot drop an image part-way: stopping it is the only way to stop a page. */
function stopEngine(ocr: OcrWorker, pending: Promise<OcrWorker>): void {
  if (engine === pending) engine = null;
  void ocr.terminate();
}

function terminateEngine(): void {
  listener = () => undefined;
  if (engine) {
    const pending = engine;
    engine = null;
    void pending.then((ocr) => ocr.terminate()).catch(() => {});
  }
}

async function recognise(
  ocr: OcrWorker,
  pending: Promise<OcrWorker>,
  image: Uint8Array,
  pageNumber: number,
  signal: AbortSignal,
): Promise<unknown> {
  const stop = () => stopEngine(ocr, pending);
  signal.addEventListener('abort', stop, { once: true });
  try {
    // Bytes, which the engine's types know by their Node name, go to its worker at once.
    const { data } = await untilAborted(
      ocr.recognize(image as Buffer, {}, { blocks: true, text: false }),
      signal,
    );
    return data;
  } catch (cause) {
    if (signal.aborted || isAbortError(cause)) throw cause;
    stopEngine(ocr, pending);
    throw new ToolError(s.recogniseFailed(pageNumber), { detail: s.recogniseFailedHelp, cause });
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

/** Draws one page as a PNG for the recogniser, and says how its pixels map onto the page. */
async function drawPage(
  page: PDFPageProxy,
  pageNumber: number,
  signal: AbortSignal,
): Promise<{ png: Uint8Array; size: ImageSize; view: PageView }> {
  signal.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const plan = renderPlan(base.width, base.height, pageNumber);
  const viewport = page.getViewport({ scale: plan.scale });
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new ToolError(s.noCanvas, { detail: s.noCanvasHelp });
    // PDF pages have no background of their own; paper is white.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, plan.width, plan.height);
    const task = page.render({ canvas, canvasContext: context, viewport });
    const cancel = () => task.cancel();
    signal.addEventListener('abort', cancel, { once: true });
    try {
      await task.promise;
    } catch (cause) {
      signal.throwIfAborted();
      throw new ToolError(s.drawFailed(pageNumber), { detail: s.drawFailedHelp, cause });
    } finally {
      signal.removeEventListener('abort', cancel);
    }
    signal.throwIfAborted();
    const blob = await canvasToBlob(canvas, 'image/png');
    signal.throwIfAborted();
    const png = await readBytes(blob);
    signal.throwIfAborted();
    return {
      png,
      size: { width: plan.width, height: plan.height },
      view: pageView(page.view, page.rotate, viewport.width),
    };
  } finally {
    // Release the pixels at once; a page at 300 DPI holds about 35 MB.
    releaseCanvas(canvas);
  }
}

async function makeSearchable(
  source: Source,
  options: Options,
  signal: AbortSignal,
  report: Report,
): Promise<Result> {
  report({ fraction: null, label: s.reading });
  const bytes = await readBytes(source.blob);
  signal.throwIfAborted();
  // pdf.js takes its copy over, and the worker gets the other: one is never shared.
  const forReading = bytes.slice();
  const { pageCount, signed } = unwrap(
    await worker.run<Reply<'open'>>((api) => api.open(transfer(bytes, [bytes.buffer])), signal),
  );
  checkPageCount(pageCount);

  report({ fraction: null, label: s.loadingPdfEngine });
  const { openPdf } = await import('@/lib/vendor/pdfjs');
  signal.throwIfAborted();
  const pdf = await openPdf(forReading);
  try {
    signal.throwIfAborted();
    const characters: number[] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      signal.throwIfAborted();
      report({
        fraction: (number - 1) / pdf.numPages,
        label: s.checkingPage(number, pdf.numPages),
      });
      const page = await pdf.getPage(number);
      try {
        signal.throwIfAborted();
        const content = await page.getTextContent();
        signal.throwIfAborted();
        characters.push(
          textLayerCharacters(content.items.map((item) => ('str' in item ? item.str : ''))),
        );
      } finally {
        page.cleanup();
      }
    }
    const plan = choosePages(characters, options.pagesWithText);

    report({ fraction: null, label: s.loadingOcrEngine });
    listener = (_fraction, label) => {
      if (!signal.aborted) report({ fraction: null, label });
    };
    const enginePromise = startEngine();
    const ocr = await untilAborted(enginePromise, signal);

    const summary: RunSummary = {
      pageCount,
      kept: plan.kept.map((index) => index + 1),
      read: [],
      leftOut: 0,
      characters: [],
      signed,
    };
    const total = plan.read.length;
    for (const [done, index] of plan.read.entries()) {
      signal.throwIfAborted();
      const number = index + 1;
      report({
        fraction: overallProgress(done, total, 0),
        label: s.drawingPage(number, done + 1, total),
      });
      const page = await pdf.getPage(number);
      try {
        signal.throwIfAborted();
        const drawn = await drawPage(page, number, signal);
        const reading = s.readingPage(number, done + 1, total);
        report({ fraction: overallProgress(done, total, 0), label: reading });
        listener = (fraction) => {
          if (!signal.aborted)
            report({ fraction: overallProgress(done, total, fraction), label: reading });
        };
        const data = await recognise(ocr, enginePromise, drawn.png, number, signal);
        const words = placeWords(readRecognition(data, drawn.size), drawn.view);
        const written = await worker.run((api) => api.write(index, words), signal);
        summary.read.push({ page: number, words: written.written });
        summary.leftOut += written.leftOut;
        for (const character of written.characters) {
          if (!summary.characters.includes(character)) summary.characters.push(character);
        }
      } finally {
        page.cleanup();
      }
    }
    checkFoundWords(summary);

    report({ fraction: null, label: s.saving });
    const output = await worker.run((api) => api.save(), signal);
    return {
      readout: resultReadout(summary),
      output: bytesToBlob(output, 'application/pdf'),
      name: outputName(source.name),
    };
  } finally {
    listener = () => undefined;
    await pdf.loadingTask.destroy();
  }
}

/** A typed page, drawn slightly askew and at 150 DPI, the way a desk scanner captures one. */
async function samplePdf(): Promise<Blob> {
  const width = 1275;
  const height = 1650;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new ToolError(s.noCanvas, { detail: s.noCanvasHelp });
    context.fillStyle = '#fbfaf6';
    context.fillRect(0, 0, width, height);
    context.translate(width / 2, height / 2);
    context.rotate(0.004);
    context.translate(-width / 2, -height / 2);
    context.fillStyle = '#1f1f1f';
    context.textBaseline = 'alphabetic';
    s.sampleLines.split('\n').forEach((line, index) => {
      context.font =
        index === 0
          ? code`bold 40px Georgia, 'Times New Roman', serif`
          : code`31px Georgia, 'Times New Roman', serif`;
      context.fillText(line, 150, 220 + index * 52);
    });
    const png = await readBytes(await canvasToBlob(canvas, 'image/png'));
    const bytes = await worker.run((api) => api.sample(transfer(png, [png.buffer]), 612, 792));
    return bytesToBlob(bytes, 'application/pdf');
  } finally {
    releaseCanvas(canvas);
  }
}

export default function OcrPdf() {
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
      worker.terminate();
      terminateEngine();
    },
    [],
  );

  function cancel() {
    const active = job.current;
    job.current = null;
    if (active) {
      active.abort();
      worker.terminate();
    }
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
    let blob: Blob;
    try {
      blob = await samplePdf();
    } catch (caught) {
      if (sampleTicket.current === ticket) setError(caught);
      return;
    } finally {
      if (sampleTicket.current === ticket && job.current === null) worker.terminate();
    }
    if (sampleTicket.current !== ticket) return;
    take(blob, s.sampleName);
  }

  async function run() {
    if (!source) return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setResult(null);
    try {
      const made = await makeSearchable(source, values, signal, (state) => {
        if (job.current !== controller || signal.aborted) return;
        setProgress(state);
      });
      if (job.current !== controller || signal.aborted) return;
      setResult(made);
    } catch (caught) {
      if (job.current !== controller || signal.aborted || isAbortError(caught)) return;
      setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress(null);
        // The saved PDF bytes are already back on the page; stop the idle worker to free memory.
        worker.terminate();
      }
    }
  }

  const running = progress !== null;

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
      <Notice tone="info">{s.languageNote}</Notice>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={!source || running} onClick={() => void run()}>
          {s.run}
        </Button>
        {running ? <Button onClick={cancel}>{s.cancel}</Button> : null}
      </div>
      {progress ? (
        <div role="status" className="flex flex-col gap-1.5 text-sm text-ink-soft">
          {progress.label}
          <ProgressBar value={progress.fraction} label={progress.label} />
        </div>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}

      <Pane title={s.resultTitle}>
        {result ? (
          <div className="flex flex-col gap-4">
            <div role="status">
              <Readout data={result.readout} />
            </div>
            <div>
              <DownloadButton
                filename={result.name}
                content={result.output}
                label={s.download}
                variant="primary"
              />
            </div>
          </div>
        ) : (
          <EmptyState title={s.emptyTitle}>{s.emptyText}</EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
