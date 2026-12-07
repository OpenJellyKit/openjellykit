'use client';

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectVideo,
  makeRequest,
  NO_CAPABILITIES,
  planJob,
  prepareJob,
  runVideoJob,
  videoCapabilities,
  type Capabilities,
  type Rect,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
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
  Slider,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  centreRect,
  describeFacts,
  describePlan,
  effectiveRect,
  moveRect,
  nudgeStep,
  outputName,
  overlayBox,
  progressLabel,
  rectOf,
  requestFor,
  shownOf,
  startingRect,
  typedRect,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * A custom layout: a preview frame with the crop rectangle drawn over it, moved with nudge
 * buttons and set exactly with numbers. The site has no draggable overlay component yet, so the
 * rectangle is not dragged with a pointer.
 */

type Loaded = { facts: SourceFacts; caps: Capabilities };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string; width: number; height: number }
  | { status: 'error'; error: unknown };

/** Darkens everything outside the rectangle; the colour is a fixed shade, not a theme token. */
const OUTSIDE_SHADE = '0 0 0 9999px rgb(0 0 0 / 0.55)';

export default function CropVideoEditor({ initialFile }: { initialFile: File }) {
  const { values, set, patch } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File>(initialFile);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [position, setPosition] = useState(0);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const [playing, setPlaying] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const sourceUrl = useObjectUrl(file);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    if (!file) return;
    const reading = new AbortController();
    (async () => {
      const facts = await inspectVideo(file, { signal: reading.signal });
      const shown = shownOf(facts);
      const probe = makeRequest({ crop: startingRect(shown, defaultValues(fields).ratio) });
      const caps = await videoCapabilities(file, facts, probe, {
        signal: reading.signal,
      }).catch(() => NO_CAPABILITIES);
      if (reading.signal.aborted) return;
      setLoaded({ facts, caps });
    })().catch((error: unknown) => {
      if (!reading.signal.aborted) setLoadError(error);
    });
    return () => {
      reading.abort();
      controller.current?.abort();
    };
  }, [file]);

  const shown = loaded ? shownOf(loaded.facts) : null;

  // A new video starts from the largest rectangle of the chosen shape.
  useEffect(() => {
    if (!loaded) return;
    patch(startingRect(shownOf(loaded.facts), values.ratio));
    // Only when a video is loaded: later shape changes are handled in `change`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const planned = useMemo(() => {
    if (!loaded) return null;
    try {
      return { plan: planJob(loaded.facts, requestFor(loaded.facts, values), loaded.caps) };
    } catch (error) {
      return { error };
    }
  }, [loaded, values]);

  const working = job.status === 'working';
  // What was typed, and the safe rectangle it stands for (drawn, nudged and cropped).
  const typed: Rect = rectOf(values);
  const rect: Rect = shown ? effectiveRect(typed, values.ratio, shown) : typed;

  function change<K extends keyof Options>(key: K, value: Options[K]) {
    if (!shown) {
      set(key, value);
      return;
    }
    if (key === 'ratio') {
      const ratio = value as Options['ratio'];
      patch(ratio === 'free' ? { ratio } : { ratio, ...startingRect(shown, ratio) });
      return;
    }
    const next = { ...typed, [key]: value as number };
    patch(typedRect(next, key as 'x' | 'y' | 'width' | 'height', values.ratio));
  }

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setJob({ status: 'idle' });
    setLoaded(null);
    setLoadError(null);
    setPreviewFailed(false);
    setPosition(0);
    setFile(next);
  }

  function seek(time: number) {
    setPosition(time);
    const element = preview.current;
    if (element && !previewFailed) element.currentTime = time;
  }

  async function save() {
    if (!file || !loaded || !planned?.plan) return;
    const run = new AbortController();
    controller.current = run;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: null, label: s.checking });
    try {
      const plan = await prepareJob(file, loaded.facts, requestFor(loaded.facts, values), {
        signal: run.signal,
      });
      const label = progressLabel(plan);
      update({ status: 'working', progress: 0, label });
      const blob = await runVideoJob(file, loaded.facts, plan, {
        signal: run.signal,
        onProgress: (fraction) => update({ status: 'working', progress: fraction, label }),
      });
      const size =
        plan.video.mode === 'encode'
          ? { width: plan.video.width, height: plan.video.height }
          : { width: 0, height: 0 };
      update({ status: 'done', blob, name: outputName(file.name, plan.extension), ...size });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  function toggle() {
    const element = player.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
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

  const duration = loaded?.facts.duration ?? 0;
  const step = shown ? nudgeStep(shown) : 2;
  const box = shown ? overlayBox(rect, shown) : null;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.preview} footer={(loaded && describeFacts(loaded.facts)) ?? file.name}>
          <div className="flex flex-col gap-3">
            {sourceUrl && !previewFailed ? (
              <div className="flex justify-center">
                <div className="relative inline-block max-w-full overflow-hidden rounded-md bg-sunken">
                  <video
                    ref={preview}
                    src={sourceUrl}
                    playsInline
                    muted
                    preload="auto"
                    aria-label={
                      shown ? s.previewAlt(rect.width, rect.height, rect.x, rect.y) : s.preview
                    }
                    className="block h-auto max-h-96 w-auto max-w-full"
                    onLoadedMetadata={(event) => {
                      event.currentTarget.currentTime = Math.min(
                        0.1,
                        event.currentTarget.duration / 2,
                      );
                    }}
                    onError={() => setPreviewFailed(true)}
                  />
                  {box && rect.width > 0 ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute border-2 border-accent"
                      style={{ ...box, boxShadow: OUTSIDE_SHADE }}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
            {previewFailed ? (
              <Notice tone="info" title={s.noPreview}>
                {s.noPreviewDetail}
              </Notice>
            ) : null}
            {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
            {loadError ? <ErrorNotice error={loadError} /> : null}
            {loaded && duration > 0 && !previewFailed ? (
              <Slider
                label={s.previewAt}
                value={Math.min(position, duration)}
                onChange={seek}
                min={0}
                max={Math.max(0, duration - 0.05)}
                step={0.1}
                unit={s.seconds}
              />
            ) : null}
            {shown ? (
              <div className="flex flex-wrap items-center gap-1">
                <IconButton
                  label={s.moveLeft}
                  icon={<ArrowLeft aria-hidden="true" />}
                  disabled={working}
                  onClick={() => patch(moveRect(rect, -step, 0, shown))}
                />
                <IconButton
                  label={s.moveUp}
                  icon={<ArrowUp aria-hidden="true" />}
                  disabled={working}
                  onClick={() => patch(moveRect(rect, 0, -step, shown))}
                />
                <IconButton
                  label={s.moveDown}
                  icon={<ArrowDown aria-hidden="true" />}
                  disabled={working}
                  onClick={() => patch(moveRect(rect, 0, step, shown))}
                />
                <IconButton
                  label={s.moveRight}
                  icon={<ArrowRight aria-hidden="true" />}
                  disabled={working}
                  onClick={() => patch(moveRect(rect, step, 0, shown))}
                />
                <Button
                  size="sm"
                  className="ml-2"
                  disabled={working}
                  onClick={() => patch(centreRect(rect, shown))}
                >
                  {s.centre}
                </Button>
              </div>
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

        <Pane title={s.crop}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={change} layout="grid" />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            {planned?.plan && loaded ? (
              <Readout data={describePlan(planned.plan, loaded.facts)} />
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                disabled={!planned?.plan || working}
                onClick={() => void save()}
              >
                {s.save}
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
              {s.done(job.width, job.height, job.blob.size)}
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
    </ToolLayout>
  );
}
