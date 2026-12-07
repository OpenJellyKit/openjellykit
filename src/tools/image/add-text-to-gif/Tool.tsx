'use client';

import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { canvasMeasure } from '@/engines/image-text-layer';
import { isAbortError } from '@/lib/errors';
import { readBytes, releaseCanvas } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Slider,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import type { GifWorkerApi } from './gif.worker';
import { fields } from './options';
import {
  blendStamp,
  outputName,
  planMotion,
  planStamp,
  resolveRange,
  restingPosition,
  SAMPLE_NAME,
  textShows,
  textSummary,
  type GifSummary,
  type JobReport,
  type JobSettings,
} from './plan';
import { renderStamp } from './stamp';
import { s } from './strings';

/*
 * A custom layout: the person picks a frame and sees the text on it, exactly where it will be on
 * that frame, before anything is encoded, which no shell offers. The text is drawn here once (a
 * page always has a canvas); the frames are composed and the GIF written in a worker. Two clients
 * of one worker file: the preview's keeps the opened GIF, the job's can be cancelled (which ends
 * its worker) without losing the preview.
 */

const previewWorker = createWorkerClient<GifWorkerApi>(
  () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
  { idleMs: 0 },
);
const jobWorker = createWorkerClient<GifWorkerApi>(
  () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
);

type Source = { name: string; bytes: Uint8Array; size: number };

type Opened =
  | { status: 'opening' }
  | { status: 'ready'; summary: GifSummary }
  | { status: 'error'; error: unknown };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number; label: string }
  | {
      status: 'done';
      blob: Blob;
      report: JobReport;
      name: string;
      before: number;
      background: string;
      text: string;
    }
  | { status: 'error'; error: unknown };

type FrameImage = { index: number; background: string; rgba: Uint8ClampedArray };

function attempt<T>(
  compute: () => T,
): { value: T; error?: undefined } | { value?: undefined; error: unknown } {
  try {
    return { value: compute() };
  } catch (error) {
    return { error };
  }
}

export default function AddTextToGif() {
  const { values, set } = useFieldValues(fields, { persist: 'none' });
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [source, setSource] = useState<Source | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [frameImage, setFrameImage] = useState<FrameImage | null>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const openToken = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  const summary = opened?.status === 'ready' ? opened.summary : null;
  const working = job.status === 'working';

  useEffect(
    () => () => {
      openToken.current += 1;
      controller.current?.abort();
      controller.current = null;
      previewWorker.terminate();
    },
    [],
  );

  function cancel() {
    controller.current?.abort();
    controller.current = null;
    setJob({ status: 'idle' });
  }

  async function open(next: Source, token: number) {
    if (token !== openToken.current) return;
    cancel();
    setSource(next);
    setFrameImage(null);
    setFrameIndex(0);
    setOpened({ status: 'opening' });
    try {
      const result = await previewWorker.run((api) => api.open(next.bytes));
      if (token !== openToken.current) return;
      if (values.to > result.frames) set('to', result.frames);
      setOpened({ status: 'ready', summary: result });
    } catch (error) {
      if (token === openToken.current) setOpened({ status: 'error', error });
    }
  }

  async function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    const token = ++openToken.current;
    try {
      const bytes = await readBytes(file);
      if (token !== openToken.current) return;
      await open({ name: file.name, bytes, size: file.size }, token);
    } catch (error) {
      if (token === openToken.current) setOpened({ status: 'error', error });
    }
  }

  async function takeSample() {
    setRefusal(null);
    const token = ++openToken.current;
    try {
      const { makeSampleGif } = await import('./sample');
      const bytes = await makeSampleGif();
      if (token !== openToken.current) return;
      await open({ name: SAMPLE_NAME, bytes, size: bytes.length }, token);
    } catch (error) {
      if (token === openToken.current) setOpened({ status: 'error', error });
    }
  }

  const stampPlan = useMemo(
    () =>
      summary
        ? attempt(() =>
            planStamp(values, summary, canvasMeasure({ family: values.font, bold: values.bold })),
          )
        : null,
    [values, summary],
  );

  const stamp = useMemo(() => {
    const plan = stampPlan?.value;
    return plan ? attempt(() => renderStamp(plan, values)) : null;
  }, [stampPlan, values]);

  const range = useMemo(
    () => (summary ? attempt(() => resolveRange(values, summary.frames)) : null),
    [summary, values],
  );

  const rest = useMemo(() => {
    const plan = stampPlan?.value;
    return plan && summary ? restingPosition(values, summary, plan) : null;
  }, [stampPlan, values, summary]);

  const placements = useMemo(() => {
    const image = stamp?.value;
    if (!summary || !image || !rest || !range?.value) return null;
    return planMotion(values.motion, range.value, summary.delaysMs, rest, image, summary);
  }, [summary, stamp, rest, range, values.motion]);

  // Fetch the chosen frame, composed, shortly after the choice stops changing.
  useEffect(() => {
    if (!summary) return;
    let cancelled = false;
    const index = Math.min(frameIndex, summary.frames - 1);
    const background = values.background;
    const timer = setTimeout(() => {
      previewWorker
        .run((api) => api.frame(index, background))
        .then(
          (rgba) => {
            if (!cancelled && rgba) setFrameImage({ index, background, rgba });
          },
          () => undefined,
        );
    }, 40);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [summary, frameIndex, values.background]);

  const hasCanvas = Boolean(source && summary);
  useEffect(() => {
    if (!hasCanvas) return;
    const target = canvas.current;
    return () => {
      if (target) releaseCanvas(target);
    };
  }, [hasCanvas]);

  // Draw the frame with the text as it will be on that frame.
  useEffect(() => {
    const target = canvas.current;
    if (!summary || !frameImage || !target) return;
    if (target.width !== summary.width) target.width = summary.width;
    if (target.height !== summary.height) target.height = summary.height;
    const context = target.getContext('2d');
    if (!context) return;
    const pixels = new Uint8ClampedArray(frameImage.rgba);
    const placement = placements?.[frameImage.index];
    const image = stamp?.value;
    if (placement && image) blendStamp(pixels, summary, image, placement);
    context.putImageData(new ImageData(pixels, summary.width, summary.height), 0, 0);
  }, [summary, frameImage, placements, stamp]);

  async function make() {
    const image = stamp?.value;
    if (!source || !summary || !image || !rest || !range?.value) return;
    controller.current?.abort();
    const run = new AbortController();
    controller.current = run;
    const settings: JobSettings = {
      range: range.value,
      motion: values.motion,
      rest,
      background: values.background,
      palette: values.palette,
      dither: values.dither,
    };
    const bytes = source.bytes.slice();
    const layer = { ...image, rgba: new Uint8ClampedArray(image.rgba) };
    const text = textSummary(values.text);
    setJob({ status: 'working', progress: 0, label: s.composing(1, summary.frames) });
    try {
      const result = await jobWorker.run(
        (api) =>
          api.run(
            transfer(bytes, [bytes.buffer]),
            settings,
            transfer(layer, [layer.rgba.buffer]),
            // Progress arrives over its own channel and can come after the result: once this run
            // has ended, a late report must not put the bar back over the finished GIF.
            workerCallback((fraction: number, frame: number | null) => {
              if (controller.current !== run || run.signal.aborted) return;
              setJob({
                status: 'working',
                progress: fraction,
                label: frame === null ? s.encoding : s.composing(frame, summary.frames),
              });
            }),
          ),
        run.signal,
      );
      if (controller.current !== run || run.signal.aborted) return;
      controller.current = null;
      setJob({
        status: 'done',
        blob: new Blob([result.bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' }),
        report: result.report,
        name: outputName(source.name),
        before: source.size,
        background: settings.background,
        text,
      });
    } catch (error) {
      if (controller.current !== run || run.signal.aborted || isAbortError(error)) return;
      setJob({ status: 'error', error });
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  if (!source) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={false}
          onFiles={(files) => void take(files)}
          title={s.dropTitle}
          hint={s.dropHint}
        />
        <div>
          <Button icon={<Sparkles aria-hidden="true" />} onClick={() => void takeSample()}>
            {s.trySample}
          </Button>
        </div>
        {refusal ? <ErrorNotice error={refusal} /> : null}
        {opened?.status === 'error' ? <ErrorNotice error={opened.error} /> : null}
      </ToolLayout>
    );
  }

  const shownIndex = summary ? Math.min(frameIndex, summary.frames - 1) : 0;
  const placementShown = placements?.[shownIndex];
  const summaryText = textSummary(values.text);
  const noText = !values.text.trim();
  const offPicture = Boolean(
    summary && placements && stampPlan?.value && !textShows(placements, stampPlan.value, summary),
  );
  const ready = Boolean(summary && stamp?.value && rest && range?.value) && !offPicture && !working;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.preview}
          footer={
            summary
              ? s.facts(
                  summary.width,
                  summary.height,
                  summary.frames,
                  summary.durationMs,
                  summary.plays,
                )
              : null
          }
        >
          <div className="flex flex-col gap-3">
            {summary ? (
              <canvas
                ref={canvas}
                width={summary.width}
                height={summary.height}
                role="img"
                aria-label={
                  placementShown && summaryText
                    ? s.previewAlt(shownIndex + 1, summaryText)
                    : s.previewAltNone(shownIndex + 1)
                }
                className="checker mx-auto h-auto max-h-[60vh] w-auto max-w-full rounded-md"
              />
            ) : opened?.status === 'opening' ? (
              <ProgressBar value={null} label={s.opening} />
            ) : null}
            {opened?.status === 'error' ? <ErrorNotice error={opened.error} /> : null}
            {summary && summary.frames > 1 ? (
              <div className="flex flex-wrap items-end gap-2">
                <Slider
                  className="min-w-48 flex-1"
                  label={s.frame}
                  value={shownIndex + 1}
                  onChange={(next) => setFrameIndex(Math.round(next) - 1)}
                  min={1}
                  max={summary.frames}
                  step={1}
                  hint={s.frameHint(summary.delaysMs[shownIndex] ?? 100)}
                />
                <IconButton
                  label={s.previousFrame}
                  icon={<ChevronLeft aria-hidden="true" />}
                  disabled={shownIndex === 0}
                  onClick={() => setFrameIndex(Math.max(0, shownIndex - 1))}
                />
                <IconButton
                  label={s.nextFrame}
                  icon={<ChevronRight aria-hidden="true" />}
                  disabled={shownIndex >= summary.frames - 1}
                  onClick={() => setFrameIndex(Math.min(summary.frames - 1, shownIndex + 1))}
                />
              </div>
            ) : null}
            {summary ? <Notice tone="neutral">{s.previewNote}</Notice> : null}
            {summary?.truncated ? <Notice tone="warn">{s.truncated}</Notice> : null}
            <Dropzone
              compact
              accept={runtime?.files?.accept}
              multiple={false}
              onFiles={(files) => void take(files)}
              title={s.chooseAnother}
              disabled={working}
              paste={false}
            />
            {refusal ? <ErrorNotice error={refusal} /> : null}
          </div>
        </Pane>

        <Pane title={s.settings}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
            {noText ? (
              <Notice tone="info">{s.noTextYet}</Notice>
            ) : stampPlan?.error ? (
              <ErrorNotice error={stampPlan.error} />
            ) : stamp?.error ? (
              <ErrorNotice error={stamp.error} />
            ) : null}
            {stampPlan?.value?.cutOff ? <Notice tone="warn">{s.cutOff}</Notice> : null}
            {offPicture ? <Notice tone="warn">{s.offPicture}</Notice> : null}
            {range?.error ? <ErrorNotice error={range.error} /> : null}
            {summary && range?.value ? (
              <p className="text-sm text-ink-soft">
                {s.textFrames(range.value.from + 1, range.value.to + 1, summary.frames)}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={!ready} onClick={() => void make()}>
                {s.make}
              </Button>
              {working ? (
                <Button variant="ghost" onClick={cancel}>
                  {s.cancel}
                </Button>
              ) : null}
            </div>
            {job.status === 'working' ? (
              <ProgressBar value={job.progress} label={job.label} />
            ) : null}
            {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
          </div>
        </Pane>
      </div>

      {job.status === 'done' ? (
        <Pane
          title={s.result}
          footer={s.sizes(job.before, job.blob.size)}
          actions={
            <DownloadButton
              filename={job.name}
              content={job.blob}
              label={s.download}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col items-center gap-3">
            <Notice tone="ok" role="status">
              {s.done(job.report.frames, job.blob.size)} {s.keptTiming(job.report.plays)}
            </Notice>
            {job.report.hadTransparency ? (
              <Notice tone="info">{s.hadTransparency(job.background)}</Notice>
            ) : null}
            {job.report.raisedDelays > 0 ? (
              <Notice tone="info">{s.raisedDelays(job.report.raisedDelays)}</Notice>
            ) : null}
            {resultUrl ? (
              <img
                src={resultUrl}
                alt={s.resultAlt(job.text)}
                className="max-h-96 max-w-full rounded-md"
                width={job.report.width}
                height={job.report.height}
                style={{ height: 'auto' }}
              />
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
