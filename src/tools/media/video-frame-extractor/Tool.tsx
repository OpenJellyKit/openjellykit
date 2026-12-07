'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { encodeCanvas, maxCanvasPixels, releaseCanvas } from '@/engines/image-canvas';
import { formatTimecode, lastFrameTime, openVideo, type OpenedVideo } from '@/engines/video-frames';
import { isAbortError } from '@/lib/errors';
import { zipFiles } from '@/lib/download';
import type { OutputFile } from '@/lib/files';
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
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { FRAME_STEP, frameFileName, planFrames, previewSize, stepTime, zipFileName } from './logic';
import { fields as allFields } from './options';
import { s } from './strings';

/*
 * A custom layout: a scrubber with frame-step buttons over a preview of the exact frame that will
 * be saved, which no shell offers. Frames come from the video-frames engine (a hidden player in
 * this page); each is encoded as soon as it is drawn, so only the saved files are held.
 */

type Saved = { name: string; blob: Blob; time: number };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'one'; frame: Saved }
  | { status: 'many'; frames: Saved[]; zip: Blob; name: string }
  | { status: 'error'; error: unknown };

const PREVIEW_WIDTH = 960;
const THUMBS = 12;

function Thumb({ frame }: { frame: Saved }) {
  const url = useObjectUrl(frame.blob);
  return url ? (
    <img
      src={url}
      alt={s.thumbAlt(formatTimecode(frame.time, 3))}
      className="h-20 w-auto rounded-sm border border-line"
    />
  ) : null;
}

/** The format each choice writes, for offering only those this browser writes. */
const TYPE_OF = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' } as const;
/** The field's own default (PNG) stays the starting choice. */
const PREFERRED: readonly string[] = [];

export default function VideoFrameExtractor() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return <Extractor fields={format.fields} notice={<WritableFormatNotice format={format} />} />;
}

function Extractor({ fields, notice }: { fields: typeof allFields; notice: ReactNode }) {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [video, setVideo] = useState<OpenedVideo | null>(null);
  const [openError, setOpenError] = useState<unknown>(null);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const oneUrl = useObjectUrl(job.status === 'one' ? job.frame.blob : null);
  const working = job.status === 'working';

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

  const size = useMemo(() => (video ? previewSize(video, PREVIEW_WIDTH) : null), [video]);
  const hasCanvas = Boolean(file && size);

  useEffect(() => {
    if (!hasCanvas) return;
    const element = preview.current;
    return () => releaseCanvas(element);
  }, [hasCanvas]);

  // Draw the frame at the chosen time, shortly after the scrubber stops moving.
  useEffect(() => {
    if (!video || !size || working) return;
    const seek = new AbortController();
    const timer = setTimeout(() => {
      video.seek(values.time, seek.signal).then(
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
  }, [video, size, values.time, working]);

  const planned = useMemo(() => {
    if (!video) return null;
    try {
      return { plan: planFrames(values, video, maxCanvasPixels()) };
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
    setFile(next);
  }

  function moveBy(delta: number) {
    if (video) set('time', stepTime(values.time, delta, video.duration));
  }

  async function save() {
    const plan = planned?.plan;
    if (!video || !plan || !file) return;
    controller.current?.abort();
    const run = new AbortController();
    controller.current = run;
    const isCurrent = () => controller.current === run && !run.signal.aborted;
    const total = plan.times.length;
    const { width, height } = plan.size;
    const encode = { type: plan.type, quality: plan.quality };
    setJob({ status: 'working', progress: 0, label: s.taking(1, total) });
    try {
      if (total === 1) {
        const time = plan.times[0] ?? 0;
        const canvas = await video.frameAt(time, { width, height, signal: run.signal });
        try {
          run.signal.throwIfAborted();
          const blob = await encodeCanvas(canvas, encode);
          run.signal.throwIfAborted();
          if (!isCurrent()) return;
          const name = frameFileName(file.name, time, plan.extension);
          controller.current = null;
          setJob({ status: 'one', frame: { name, blob, time } });
        } finally {
          releaseCanvas(canvas);
        }
        return;
      }
      const saved: Saved[] = [];
      for await (const frame of video.frames(plan.times, { width, height, signal: run.signal })) {
        run.signal.throwIfAborted();
        const blob = await encodeCanvas(frame.canvas, encode);
        run.signal.throwIfAborted();
        if (!isCurrent()) return;
        saved.push({
          name: frameFileName(file.name, frame.time, plan.extension),
          blob,
          time: frame.time,
        });
        const done = frame.index + 1;
        setJob({
          status: 'working',
          progress: (0.9 * done) / total,
          label: s.taking(Math.min(total, done + 1), total),
        });
      }
      run.signal.throwIfAborted();
      if (!isCurrent()) return;
      setJob({ status: 'working', progress: null, label: s.zipping });
      const outputs: OutputFile[] = saved.map(({ name, blob }) => ({ name, blob }));
      const zip = await zipFiles(outputs, { signal: run.signal });
      run.signal.throwIfAborted();
      if (!isCurrent()) return;
      controller.current = null;
      setJob({ status: 'many', frames: saved, zip, name: zipFileName(file.name) });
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
  const shownTime = formatTimecode(values.time, 3);

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Pane
          title={s.frame}
          footer={
            video ? s.facts(formatTimecode(video.duration, 1), video.width, video.height) : null
          }
        >
          <div className="flex flex-col gap-3">
            {size ? (
              <canvas
                ref={preview}
                width={size.width}
                height={size.height}
                role="img"
                aria-label={s.frameAt(shownTime)}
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
                  value={Math.min(values.time, last)}
                  onChange={(next) => set('time', Math.round(next * 1000) / 1000)}
                  min={0}
                  max={last}
                  step={0.01}
                  unit={s.seconds}
                  hint={shownTime}
                />
                <div className="flex flex-wrap items-center gap-1">
                  <IconButton
                    label={s.back1s}
                    icon={<ChevronsLeft aria-hidden="true" />}
                    disabled={working}
                    onClick={() => moveBy(-1)}
                  />
                  <IconButton
                    label={s.back1f}
                    icon={<ChevronLeft aria-hidden="true" />}
                    disabled={working}
                    onClick={() => moveBy(-FRAME_STEP)}
                  />
                  <IconButton
                    label={s.forward1f}
                    icon={<ChevronRight aria-hidden="true" />}
                    disabled={working}
                    onClick={() => moveBy(FRAME_STEP)}
                  />
                  <IconButton
                    label={s.forward1s}
                    icon={<ChevronsRight aria-hidden="true" />}
                    disabled={working}
                    onClick={() => moveBy(1)}
                  />
                  <span className="ml-2 text-[13px] text-ink-faint">{s.stepHelp}</span>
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
            {notice}
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            {planned?.plan && values.mode !== 'single' ? (
              <Notice tone="neutral">
                {s.planned(
                  planned.plan.times.length,
                  planned.plan.size.width,
                  planned.plan.size.height,
                )}
              </Notice>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                disabled={!planned?.plan || working}
                onClick={() => void save()}
              >
                {values.mode === 'single' ? s.saveOne : s.saveMany}
              </Button>
              {working ? (
                <Button variant="ghost" onClick={() => controller.current?.abort()}>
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

      {job.status === 'one' ? (
        <Pane
          title={s.result}
          actions={
            <DownloadButton
              filename={job.frame.name}
              content={job.frame.blob}
              label={s.download}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col gap-3">
            <Notice tone="ok" role="status">
              {s.savedOne(formatTimecode(job.frame.time, 3), job.frame.blob.size)}
            </Notice>
            {oneUrl ? (
              <img
                src={oneUrl}
                alt={s.thumbAlt(formatTimecode(job.frame.time, 3))}
                className="max-h-96 w-auto max-w-full self-center rounded-md"
              />
            ) : null}
          </div>
        </Pane>
      ) : null}

      {job.status === 'many' ? (
        <Pane
          title={s.result}
          actions={
            <DownloadButton
              filename={job.name}
              content={job.zip}
              label={s.downloadZip}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col gap-3">
            <Notice tone="ok" role="status">
              {s.savedMany(job.frames.length, job.zip.size)}
            </Notice>
            <div className="flex flex-wrap items-center gap-2">
              {job.frames.slice(0, THUMBS).map((frame, index) => (
                <Thumb key={index} frame={frame} />
              ))}
              {job.frames.length > THUMBS ? (
                <span className="text-[13px] text-ink-faint">
                  {s.moreFrames(job.frames.length - THUMBS)}
                </span>
              ) : null}
            </div>
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
