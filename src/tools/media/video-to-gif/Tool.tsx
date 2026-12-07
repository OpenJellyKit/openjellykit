'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Film } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GifFrame } from '@/engines/gif-encode';
import {
  clampTime,
  formatTimecode,
  lastFrameTime,
  openVideo,
  type OpenedVideo,
} from '@/engines/video-frames';
import { isAbortError } from '@/lib/errors';
import { assertCanvasTrustworthy, context2d, releaseCanvas } from '@/lib/files';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import {
  Button,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  ProgressBar,
  Slider,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import type { GifWorkerApi } from './gif.worker';
import { gifName, planGif, previewSize, type GifPlan } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: the person finds the part of the video with a scrubber over a preview of the
 * frame, sees an estimate of the GIF's size while changing the settings, and gets a preview of the
 * result, which no shell offers. Frames are taken on this thread (only a page has a <video>); the
 * encoding runs in a worker.
 */

const worker = createWorkerClient<GifWorkerApi>(
  () => new Worker(new URL('./gif.worker.ts', import.meta.url), { type: 'module' }),
);

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number; label: string }
  | { status: 'done'; blob: Blob; plan: GifPlan; name: string }
  | { status: 'error'; error: unknown };

const PREVIEW_WIDTH = 960;
/** One step of the frame buttons: a frame at 30 fps, the most common rate. */
const FRAME_STEP = 1 / 30;

/** Seconds to one decimal place, as the start and end fields hold them. */
function tenths(seconds: number): number {
  return Math.round(seconds * 10) / 10;
}

export default function VideoToGif() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [video, setVideo] = useState<OpenedVideo | null>(null);
  const [openError, setOpenError] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [position, setPosition] = useState(0);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!file) return;
    const opening = new AbortController();
    let opened: OpenedVideo | null = null;
    openVideo(file, { signal: opening.signal }).then(
      (result) => {
        opened = result;
        if (opening.signal.aborted) result.close();
        else setVideo(result);
      },
      (error: unknown) => {
        if (!opening.signal.aborted) setOpenError(error);
      },
    );
    return () => {
      opening.abort();
      opened?.close();
      controller.current?.abort();
      controller.current = null;
    };
  }, [file]);

  const working = job.status === 'working';
  const size = useMemo(() => (video ? previewSize(video, PREVIEW_WIDTH) : null), [video]);
  const hasCanvas = Boolean(file && size);

  useEffect(() => {
    if (!hasCanvas) return;
    const element = preview.current;
    return () => releaseCanvas(element);
  }, [hasCanvas]);

  // Draw the frame at the scrubber's position, shortly after it stops moving.
  useEffect(() => {
    if (!video || !size || working) return;
    const seek = new AbortController();
    const timer = setTimeout(() => {
      video.seek(position, seek.signal).then(
        () => {
          const canvas = preview.current;
          if (seek.signal.aborted || !canvas) return;
          if (canvas.width !== size.width) canvas.width = size.width;
          if (canvas.height !== size.height) canvas.height = size.height;
          const context = canvas.getContext('2d');
          if (!context) return;
          video.draw(context, 0, 0, canvas.width, canvas.height);
          setPreviewError(null);
        },
        (error: unknown) => {
          if (!seek.signal.aborted && !isAbortError(error)) setPreviewError(error);
        },
      );
    }, 60);
    return () => {
      seek.abort();
      clearTimeout(timer);
    };
  }, [video, size, position, working]);

  const planned = useMemo(() => {
    if (!video) return null;
    try {
      return { plan: planGif(values, video) };
    } catch (error) {
      return { error };
    }
  }, [values, video]);

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    controller.current = null;
    setJob({ status: 'idle' });
    setVideo(null);
    setOpenError(null);
    setPreviewError(null);
    setPosition(0);
    setFile(next);
  }

  function moveBy(delta: number) {
    if (video) setPosition(Math.round(clampTime(position + delta, video.duration) * 1000) / 1000);
  }

  async function make() {
    const plan = planned?.plan;
    if (!video || !plan || !file) return;
    controller.current?.abort();
    const run = new AbortController();
    controller.current = run;
    const isCurrent = () => controller.current === run && !run.signal.aborted;
    preloadResultBar();
    const total = plan.times.length;
    setJob({ status: 'working', progress: 0, label: s.capturing(1, total) });
    try {
      // Fingerprinting protection would hand back noise for every frame: refuse before the work.
      assertCanvasTrustworthy();
      const frames: GifFrame[] = [];
      const { width, height } = plan.size;
      for await (const frame of video.frames(plan.times, { width, height, signal: run.signal })) {
        run.signal.throwIfAborted();
        if (!isCurrent()) return;
        const { data } = context2d(frame.canvas).getImageData(0, 0, width, height);
        frames.push({ rgba: data, delayMs: plan.delaysMs[frame.index] ?? 100 });
        const done = frame.index + 1;
        setJob({
          status: 'working',
          progress: (0.5 * done) / total,
          label: s.capturing(Math.min(total, done + 1), total),
        });
      }
      run.signal.throwIfAborted();
      if (!isCurrent()) return;
      setJob({ status: 'working', progress: 0.5, label: s.encoding });
      const bytes = await worker.run(
        (api) =>
          api.encode(
            transfer(
              frames,
              frames.map((frame) => frame.rgba.buffer as ArrayBuffer),
            ),
            plan.encoder,
            // Progress comes over its own channel and can arrive after the result: once this run
            // has ended, a late report must not put the bar back over the finished GIF.
            workerCallback((fraction: number) => {
              if (!isCurrent()) return;
              setJob({ status: 'working', progress: 0.5 + 0.5 * fraction, label: s.encoding });
            }),
          ),
        run.signal,
      );
      run.signal.throwIfAborted();
      if (!isCurrent()) return;
      controller.current = null;
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' });
      setJob({ status: 'done', blob, plan, name: gifName(file.name) });
    } catch (error) {
      if (controller.current === run) {
        setJob(
          run.signal.aborted || isAbortError(error)
            ? { status: 'idle' }
            : { status: 'error', error },
        );
      }
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  const canMake = Boolean(file && planned?.plan) && !working;
  // One list for as long as the GIF stands, so the bar keeps the same file.
  const outputs = useMemo(
    () => (job.status === 'done' ? [{ name: job.name, blob: job.blob }] : []),
    [job],
  );
  const runKeys = useRunShortcut(canMake ? () => void make() : undefined);

  if (!file) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept}
          multiple={false}
          onFiles={take}
          title={s.dropTitle}
          hint={s.dropHint}
        />
        {refusal ? <ErrorNotice error={refusal} /> : null}
      </ToolLayout>
    );
  }

  const last = video ? lastFrameTime(video.duration) : 0;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.preview}
          footer={
            video ? s.facts(formatTimecode(video.duration, 1), video.width, video.height) : null
          }
        >
          <div className="flex flex-col gap-3">
            {/* The person's own video, shown so they can find where the GIF should start and end. */}
            {size ? (
              <canvas
                ref={preview}
                width={size.width}
                height={size.height}
                role="img"
                aria-label={s.frameAt(formatTimecode(position, 3))}
                className="h-auto w-full rounded-md bg-sunken"
              />
            ) : openError ? null : (
              <ProgressBar value={null} label={s.opening} />
            )}
            {openError ? <ErrorNotice error={openError} /> : null}
            {previewError ? <ErrorNotice error={previewError} /> : null}
            {video ? (
              <>
                <Slider
                  label={s.scrubber}
                  value={Math.min(position, last)}
                  onChange={(next) => setPosition(Math.round(next * 1000) / 1000)}
                  min={0}
                  max={last}
                  step={0.01}
                  unit={s.seconds}
                  hint={formatTimecode(position, 3)}
                />
                <div className="flex flex-wrap items-center gap-1">
                  <IconButton
                    label={s.back1s}
                    icon={<ChevronsLeft aria-hidden="true" />}
                    onClick={() => moveBy(-1)}
                  />
                  <IconButton
                    label={s.back1f}
                    icon={<ChevronLeft aria-hidden="true" />}
                    onClick={() => moveBy(-FRAME_STEP)}
                  />
                  <IconButton
                    label={s.forward1f}
                    icon={<ChevronRight aria-hidden="true" />}
                    onClick={() => moveBy(FRAME_STEP)}
                  />
                  <IconButton
                    label={s.forward1s}
                    icon={<ChevronsRight aria-hidden="true" />}
                    onClick={() => moveBy(1)}
                  />
                  <Button
                    size="sm"
                    className="ml-2"
                    disabled={working}
                    onClick={() => set('start', tenths(position))}
                  >
                    {s.useStart}
                  </Button>
                  <Button size="sm" disabled={working} onClick={() => set('end', tenths(position))}>
                    {s.useEnd}
                  </Button>
                </div>
              </>
            ) : null}
            <Dropzone
              compact
              accept={runtime?.files?.accept}
              multiple={false}
              onFiles={take}
              title={s.chooseAnother}
              disabled={working}
              paste={false}
            />
            {refusal ? <ErrorNotice error={refusal} /> : null}
          </div>
        </Pane>

        <Pane title={s.settings}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            {planned?.plan ? (
              <Notice tone={planned.plan.large ? 'warn' : 'neutral'}>
                {s.plan(
                  planned.plan.times.length,
                  planned.plan.end - planned.plan.start,
                  planned.plan.size.width,
                  planned.plan.size.height,
                )}{' '}
                {s.estimate(planned.plan.estimateBytes)}
                {planned.plan.large ? <span className="mt-1 block">{s.largeWarning}</span> : null}
              </Notice>
            ) : null}
            {job.status === 'working' || job.status === 'done' ? (
              // Make GIF, then Cancel, then Save, in one spot.
              <LazyResultBar
                label={s.resultBar}
                status={job.status === 'working' ? 'working' : 'done'}
                headline={s.gifReady}
                detail={
                  job.status === 'done'
                    ? s.frames(job.plan.times.length, job.plan.size.width, job.plan.size.height)
                    : undefined
                }
                outputs={outputs}
                progress={job.status === 'working' ? job.progress : null}
                progressLabel={job.status === 'working' ? job.label : undefined}
                onCancel={() => controller.current?.abort()}
                onRunAgain={canMake ? () => void make() : undefined}
                runAgainLabel={s.makeAgain}
                runShortcut={runKeys}
                next={runtime?.next}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!canMake}
                  aria-keyshortcuts="Control+Enter Meta+Enter"
                  title={runKeys ? s.withShortcut(s.make, runKeys) : undefined}
                  onClick={() => void make()}
                >
                  {s.make}
                </Button>
              </div>
            )}
            {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
          </div>
        </Pane>
      </div>

      {job.status === 'done' ? (
        <Pane title={s.result} footer={s.resultSize(job.blob.size, job.plan.estimateBytes)}>
          <div className="flex flex-col items-center gap-3">
            <p role="status" className="sr-only">
              {s.done(job.blob.size)}
            </p>
            {resultUrl ? (
              <img
                src={resultUrl}
                alt={s.resultAlt(job.plan.end - job.plan.start)}
                className="checker max-h-96 max-w-full rounded-md"
                width={job.plan.size.width}
                height={job.plan.size.height}
                style={{ height: 'auto' }}
              />
            ) : (
              <Film aria-hidden="true" className="size-6 text-ink-faint" />
            )}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
