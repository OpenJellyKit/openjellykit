'use client';

import { Eye, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatTimecode } from '@/engines/audio-buffer';
import { canvasMeasure, type FontFamily } from '@/engines/image-text-layer';
import type { OpenedVideo } from '@/engines/video-frames';
import {
  inspectVideo,
  NO_CAPABILITIES,
  planJob,
  prepareJob,
  runVideoJob,
  shownSize,
  videoCapabilities,
  type Capabilities,
  type Plan,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError, ToolError } from '@/lib/errors';
import { releaseCanvas, type CanvasLike } from '@/lib/files';
import { formatDuration } from '@/lib/format';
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
  Readout,
  useFieldValues,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import { drawCaption, drawOver } from './draw';
import {
  checkLength,
  describePlan,
  frameOf,
  layoutCaptions,
  MAX_CAPTIONS,
  onShow,
  outputName,
  planningRequest,
  progressLabel,
  requestFor,
  type Caption,
  type CaptionLayout,
  type Size,
} from './logic';
import { fields, previewFields } from './options';
import { s } from './strings';

type Loaded = { facts: SourceFacts; caps: Capabilities };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string }
  | { status: 'error'; error: unknown };

type Drawn = {
  base: Plan;
  frame: Size;
  duration: number;
  layouts: CaptionLayout[];
  error: unknown;
};

const measureFor = (caption: Caption) =>
  canvasMeasure({ family: caption.font as FontFamily, bold: caption.bold });

function drawAll(captions: readonly Caption[], layouts: readonly CaptionLayout[]) {
  const images = new Map<number, CanvasLike>();
  for (const layout of layouts) {
    const caption = captions[layout.index];
    if (caption) images.set(layout.index, drawCaption(caption, layout));
  }
  return images;
}

export default function AddTextEditor({
  file,
  refusal,
  onChooseFiles,
}: {
  file: File;
  refusal: unknown;
  onChooseFiles: (files: File[]) => void;
}) {
  const { values: first, set: setFirst } = useFieldValues(fields);
  const runtime = useToolRuntime();
  const [more, setMore] = useState<Caption[]>([]);
  const [previewAt, setPreviewAt] = useState(previewFields.at.default);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [opened, setOpened] = useState<OpenedVideo | null>(null);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [shownAt, setShownAt] = useState<{ time: number; count: number } | null>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const [playing, setPlaying] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const lastFrame = useRef<{ key: string; canvas: CanvasLike } | null>(null);
  const captionImages = useRef<Map<number, CanvasLike> | null>(null);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  // A new video replaces what was learnt from the last one; the captions and the preview time stay.
  const [shownFile, setShownFile] = useState(file);
  if (shownFile !== file) {
    setShownFile(file);
    setJob({ status: 'idle' });
    setLoaded(null);
    setLoadError(null);
    setOpened(null);
    setPreviewError(null);
    setShownAt(null);
  }

  const captions = useMemo(() => [first, ...more], [first, more]);

  useEffect(() => {
    controller.current?.abort();
    const reading = new AbortController();
    (async () => {
      const facts = await inspectVideo(file, { signal: reading.signal });
      checkLength(facts.duration);
      if (!facts.video) throw new ToolError(s.noPicture);
      const caps = await videoCapabilities(file, facts, planningRequest(), {
        signal: reading.signal,
      }).catch(() => NO_CAPABILITIES);
      if (!reading.signal.aborted) setLoaded({ facts, caps });
    })().catch((error: unknown) => {
      if (!reading.signal.aborted) setLoadError(error);
    });
    let video: OpenedVideo | null = null;
    import('@/engines/video-frames')
      .then(({ openVideo }) => openVideo(file, { signal: reading.signal }))
      .then(
        (next) => {
          if (reading.signal.aborted) next.close();
          else {
            video = next;
            setOpened(next);
          }
        },
        (error: unknown) => {
          if (!reading.signal.aborted) setPreviewError(error);
        },
      );
    return () => {
      reading.abort();
      controller.current?.abort();
      video?.close();
      releaseCanvas(lastFrame.current?.canvas);
      lastFrame.current = null;
    };
  }, [file]);

  const drawn = useMemo((): Drawn | { base?: undefined; error: unknown } | null => {
    if (!loaded) return null;
    let base: Plan;
    try {
      base = planJob(loaded.facts, planningRequest(), loaded.caps);
    } catch (error) {
      return { error };
    }
    const frame = frameOf(base);
    if (!frame) return { error: new ToolError(s.noPicture) };
    const duration = base.outputDuration;
    try {
      const layouts = layoutCaptions(captions, frame, duration, measureFor);
      return { base, frame, duration, layouts, error: null };
    } catch (error) {
      return { base, frame, duration, layouts: [], error };
    }
  }, [loaded, captions]);

  const placed = drawn?.base ? drawn : null;
  const frame = placed?.frame ?? null;
  const duration = placed?.duration ?? opened?.duration ?? 0;
  const previewTime = Math.max(0, Math.min(duration, (previewAt / 100) * duration));
  const hasPreview = Boolean(frame && opened && !previewError);

  useEffect(() => {
    if (!placed || placed.error) return;
    const images = drawAll(captions, placed.layouts);
    captionImages.current = images;
    return () => {
      if (captionImages.current === images) captionImages.current = null;
      for (const canvas of images.values()) releaseCanvas(canvas);
    };
  }, [placed, captions]);

  useEffect(() => {
    if (!hasPreview) return;
    const element = preview.current;
    return () => releaseCanvas(element);
  }, [hasPreview]);

  // The preview: the frame at the chosen time, at the output's size, with the captions on show.
  useEffect(() => {
    if (!opened || !placed) return;
    const target = preview.current;
    if (!target) return;
    const size = placed.frame;
    let stale = false;
    const key = `${previewTime}:${size.width}x${size.height}`;
    (async () => {
      let picture = lastFrame.current?.key === key ? lastFrame.current.canvas : null;
      if (!picture) {
        picture = await opened.frameAt(previewTime, { width: size.width, height: size.height });
        if (stale) {
          releaseCanvas(picture);
          return;
        }
        releaseCanvas(lastFrame.current?.canvas);
        lastFrame.current = { key, canvas: picture };
      }
      target.width = size.width;
      target.height = size.height;
      const context = target.getContext('2d');
      if (!context) return;
      context.drawImage(picture, 0, 0, size.width, size.height);
      const showing = onShow(placed.layouts, previewTime);
      const images = captionImages.current;
      if (images) drawOver(context, showing, images);
      setShownAt({ time: previewTime, count: showing.length });
    })().catch((error: unknown) => {
      if (!stale) setPreviewError(error);
    });
    return () => {
      stale = true;
    };
  }, [opened, placed, previewTime, captions]);

  const working = job.status === 'working';
  const ready = Boolean(placed && !placed.error && placed.layouts.length > 0);

  function change(index: number, key: keyof Caption, value: Caption[keyof Caption]) {
    if (index === 0) {
      setFirst(key, value as never);
      return;
    }
    setMore((list) =>
      list.map((caption, i) => (i === index - 1 ? { ...caption, [key]: value } : caption)),
    );
  }

  function add() {
    if (captions.length >= MAX_CAPTIONS) return;
    const last = captions[captions.length - 1] ?? first;
    setMore((list) => [...list, { ...last, text: '', start: '0:00', end: '' }]);
  }

  function remove(index: number) {
    setMore((list) => list.filter((_, i) => i !== index - 1));
  }

  function show(index: number) {
    const layout = placed?.layouts.find((l) => l.index === index);
    if (!layout || duration <= 0) return;
    const middle = (layout.start + Math.min(layout.end, duration)) / 2;
    setPreviewAt(Math.round((middle / duration) * 1000) / 10);
  }

  async function save() {
    if (!loaded || !placed || placed.error) return;
    const run = new AbortController();
    controller.current = run;
    const bitmaps: ImageBitmap[] = [];
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    const bitmapsFor = async (layouts: readonly CaptionLayout[]) => {
      const images = drawAll(captions, layouts);
      const made: ImageBitmap[] = [];
      try {
        for (const layout of layouts) {
          const image = images.get(layout.index);
          if (image) {
            const bitmap = await createImageBitmap(image);
            bitmaps.push(bitmap);
            made.push(bitmap);
          }
        }
        return made;
      } finally {
        for (const canvas of images.values()) releaseCanvas(canvas);
      }
    };
    update({ status: 'working', progress: null, label: s.checking });
    try {
      const request = requestFor(placed.layouts, await bitmapsFor(placed.layouts));
      let plan = await prepareJob(file, loaded.facts, request, { signal: run.signal });
      const size = frameOf(plan);
      if (size && (size.width !== placed.frame.width || size.height !== placed.frame.height)) {
        // This browser's encoder settled on another size: lay the captions out again for it.
        const layouts = layoutCaptions(captions, size, placed.duration, measureFor);
        const again = requestFor(layouts, await bitmapsFor(layouts));
        if (plan.video.mode === 'encode') {
          plan = { ...plan, video: { ...plan.video, overlays: again.overlays ?? [] } };
        }
      }
      const label = progressLabel(plan);
      update({ status: 'working', progress: 0, label });
      const blob = await runVideoJob(file, loaded.facts, plan, {
        signal: run.signal,
        onProgress: (fraction) => update({ status: 'working', progress: fraction, label }),
      });
      update({ status: 'done', blob, name: outputName(file.name, plan.extension) });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      for (const bitmap of bitmaps) bitmap.close();
      if (controller.current === run) controller.current = null;
    }
  }

  function toggle() {
    const element = player.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  }

  const video = loaded?.facts.video;
  const shown = video ? shownSize(video.width, video.height, video.rotation) : null;

  return (
    <>
      <Pane
        title={s.preview}
        footer={
          shown && loaded?.facts.duration
            ? s.facts(formatDuration(loaded.facts.duration), shown.width, shown.height)
            : file.name
        }
      >
        <div className="flex flex-col gap-4">
          {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
          {loadError ? <ErrorNotice error={loadError} /> : null}
          {drawn && !drawn.base ? <ErrorNotice error={drawn.error} /> : null}
          {previewError ? (
            <Notice tone="info">{s.noPreview}</Notice>
          ) : frame && opened ? (
            <figure className="flex flex-col items-center gap-2">
              <canvas
                ref={preview}
                role="img"
                aria-label={
                  shownAt ? s.previewAlt(formatTimecode(shownAt.time), shownAt.count) : s.previewing
                }
                className="max-h-[28rem] max-w-full rounded-md bg-sunken"
              />
              <figcaption className="text-xs text-ink-soft" aria-live="polite">
                {shownAt ? s.previewTime(formatTimecode(shownAt.time)) : s.previewing}
              </figcaption>
            </figure>
          ) : null}
          {frame ? (
            <FieldsForm
              fields={previewFields}
              values={{ at: previewAt }}
              onChange={(_, value) => setPreviewAt(Number(value))}
            />
          ) : null}
        </div>
      </Pane>

      {captions.map((caption, index) => (
        <Pane
          key={index}
          title={s.caption(index + 1)}
          actions={
            <>
              <IconButton
                label={s.showCaption(index + 1)}
                icon={<Eye aria-hidden="true" />}
                disabled={!placed?.layouts.some((l) => l.index === index)}
                onClick={() => show(index)}
              />
              {index > 0 ? (
                <IconButton
                  label={s.removeCaption(index + 1)}
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={working}
                  onClick={() => remove(index)}
                />
              ) : null}
            </>
          }
        >
          <FieldsForm
            fields={fields}
            values={caption}
            layout="grid"
            onChange={(key, value) => change(index, key, value)}
          />
        </Pane>
      ))}

      <Pane title={s.captions}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              icon={<Plus aria-hidden="true" />}
              disabled={captions.length >= MAX_CAPTIONS || working}
              onClick={add}
            >
              {s.addCaption}
            </Button>
            <span className="text-xs text-ink-soft">
              {s.captionsLeft(MAX_CAPTIONS - captions.length, MAX_CAPTIONS)}
            </span>
          </div>
          {placed?.error ? <ErrorNotice error={placed.error} /> : null}
          {placed ? <Readout data={describePlan(placed.base, placed.layouts.length)} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" disabled={!ready || working} onClick={() => void save()}>
              {s.save}
            </Button>
            {working ? (
              <Button variant="ghost" onClick={() => controller.current?.abort()}>
                {s.cancel}
              </Button>
            ) : null}
          </div>
          {job.status === 'working' ? <ProgressBar value={job.progress} label={job.label} /> : null}
          {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
          <Dropzone
            compact
            accept={runtime?.files?.accept}
            multiple={false}
            onFiles={onChooseFiles}
            title={s.chooseAnother}
            disabled={working}
            paste={false}
          />
          {refusal ? <ErrorNotice error={refusal} /> : null}
        </div>
      </Pane>

      {job.status === 'done' ? (
        <Pane
          title={s.result}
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
              {s.done(job.blob.size)}
            </Notice>
            {resultUrl ? (
              <>
                <video
                  ref={player}
                  src={resultUrl}
                  playsInline
                  preload="metadata"
                  aria-label={s.resultAlt}
                  className="max-h-96 max-w-full rounded-md bg-sunken"
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                />
                <Button
                  size="sm"
                  icon={playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  onClick={toggle}
                >
                  {playing ? s.pause : s.play}
                </Button>
              </>
            ) : null}
          </div>
        </Pane>
      ) : null}
    </>
  );
}
