'use client';

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectVideo,
  makeRequest,
  NO_CAPABILITIES,
  planJob,
  runVideoJob,
  videoCapabilities,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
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
  clampPlayhead,
  clipName,
  describePlan,
  frameStep,
  progressLabel,
  requestFor,
  timeText,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: the person scrubs a preview to find the cut, sets start and end at the
 * playhead or by typing, and sees the real cut points, what happens to quality and the estimated
 * size before saving. No shell offers a preview with a playhead.
 */

type Loaded = { facts: SourceFacts; caps: Capabilities };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number; label: string }
  | { status: 'done'; blob: Blob; name: string }
  | { status: 'error'; error: unknown };

export default function TrimVideoEditor({ initialFile }: { initialFile: File }) {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File>(initialFile);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [position, setPosition] = useState(0);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const resultPlayer = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [resultPlaying, setResultPlaying] = useState(false);
  const sourceUrl = useObjectUrl(file);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    if (!file) return;
    const reading = new AbortController();
    (async () => {
      const facts = await inspectVideo(file, { signal: reading.signal });
      // Ask once per file what this browser can encode; an exact cut needs it, a fast one not.
      const caps = await videoCapabilities(file, facts, makeRequest({ cut: 'exact' }), {
        signal: reading.signal,
      }).catch(() => NO_CAPABILITIES);
      if (!reading.signal.aborted) setLoaded({ facts, caps });
    })().catch((error: unknown) => {
      if (!reading.signal.aborted) setLoadError(error);
    });
    return () => {
      reading.abort();
      controller.current?.abort();
    };
  }, [file]);

  const planned = useMemo(() => {
    if (!loaded) return null;
    try {
      return { plan: planJob(loaded.facts, requestFor(values), loaded.caps) };
    } catch (error) {
      return { error };
    }
  }, [loaded, values]);

  const duration = loaded?.facts.duration ?? 0;
  const working = job.status === 'working';
  const step = frameStep(loaded?.facts.video?.frameRate ?? null);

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
    set('start', '0:00');
    set('end', '');
    setFile(next);
  }

  /** Our own play button: native controls draw their icons from blob: URLs this page refuses. */
  function toggle(element: HTMLVideoElement | null) {
    if (!element) return;
    if (element.paused) void element.play().catch(() => undefined);
    else element.pause();
  }

  function seek(time: number) {
    const next = clampPlayhead(time, duration);
    setPosition(next);
    const element = player.current;
    if (element && !previewFailed) element.currentTime = next;
  }

  async function save() {
    const plan = planned?.plan;
    if (!plan || !file || !loaded) return;
    const run = new AbortController();
    controller.current = run;
    const label = progressLabel(plan);
    setJob({ status: 'working', progress: 0, label });
    player.current?.pause();
    try {
      const blob = await runVideoJob(file, loaded.facts, plan, {
        signal: run.signal,
        onProgress: (fraction) => {
          // A late report must not put the bar back over a finished or cancelled run.
          if (controller.current === run && !run.signal.aborted) {
            setJob({ status: 'working', progress: fraction, label });
          }
        },
      });
      if (controller.current === run) {
        controller.current = null;
        setJob({ status: 'done', blob, name: clipName(file.name, plan.extension) });
      }
    } catch (error) {
      if (controller.current === run) controller.current = null;
      setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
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

  const video = loaded?.facts.video;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.preview}
          footer={video && duration ? s.facts(timeText(duration), video.width, video.height) : null}
        >
          <div className="flex flex-col gap-3">
            {sourceUrl && !previewFailed ? (
              <video
                ref={player}
                src={sourceUrl}
                playsInline
                preload="metadata"
                aria-label={s.preview}
                className="max-h-96 w-full rounded-md bg-sunken"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(event) =>
                  setPosition(clampPlayhead(event.currentTarget.currentTime, duration))
                }
                onSeeked={(event) =>
                  setPosition(clampPlayhead(event.currentTarget.currentTime, duration))
                }
                onError={() => setPreviewFailed(true)}
              />
            ) : null}
            {previewFailed ? (
              <Notice tone="info" title={s.noPreview}>
                {s.noPreviewDetail}
              </Notice>
            ) : null}
            {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
            {loadError ? <ErrorNotice error={loadError} /> : null}
            {loaded && duration > 0 ? (
              <>
                <Slider
                  label={s.playhead}
                  value={Math.min(position, duration)}
                  onChange={(next) => seek(next)}
                  min={0}
                  max={duration}
                  step={0.01}
                  unit={s.seconds}
                  hint={timeText(position)}
                />
                <div className="flex flex-wrap items-center gap-1">
                  <IconButton
                    label={playing ? s.pause : s.play}
                    icon={playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                    disabled={previewFailed || working}
                    onClick={() => toggle(player.current)}
                  />
                  <IconButton
                    label={s.back1s}
                    icon={<ChevronsLeft aria-hidden="true" />}
                    onClick={() => seek(position - 1)}
                  />
                  <IconButton
                    label={s.back1f}
                    icon={<ChevronLeft aria-hidden="true" />}
                    onClick={() => seek(position - step)}
                  />
                  <IconButton
                    label={s.forward1f}
                    icon={<ChevronRight aria-hidden="true" />}
                    onClick={() => seek(position + step)}
                  />
                  <IconButton
                    label={s.forward1s}
                    icon={<ChevronsRight aria-hidden="true" />}
                    onClick={() => seek(position + 1)}
                  />
                  <Button
                    size="sm"
                    className="ml-2"
                    disabled={working}
                    onClick={() => set('start', timeText(position))}
                  >
                    {s.setStart}
                  </Button>
                  <Button
                    size="sm"
                    disabled={working}
                    onClick={() => set('end', timeText(position))}
                  >
                    {s.setEnd}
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

        <Pane title={s.clip}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            {planned?.plan ? <Readout data={describePlan(planned.plan)} /> : null}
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
              {s.done(job.blob.size)}
            </Notice>
            {resultUrl ? (
              <>
                <video
                  ref={resultPlayer}
                  src={resultUrl}
                  playsInline
                  preload="metadata"
                  aria-label={s.resultAlt}
                  className="max-h-96 max-w-full rounded-md bg-sunken"
                  onPlay={() => setResultPlaying(true)}
                  onPause={() => setResultPlaying(false)}
                />
                <Button
                  size="sm"
                  icon={resultPlaying ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  onClick={() => toggle(resultPlayer.current)}
                >
                  {resultPlaying ? s.pause : s.playClip}
                </Button>
              </>
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
