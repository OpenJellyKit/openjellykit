'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectVideo,
  makeRequest,
  NO_CAPABILITIES,
  planJob,
  prepareJob,
  runVideoJob,
  shownSize,
  videoCapabilities,
  type Capabilities,
  type JobReport,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
import { formatDuration } from '@/lib/format';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  describePlan,
  describeReport,
  gainOf,
  outputName,
  progressLabel,
  requestFor,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: what happens to the picture and the sound is shown for the chosen change
 * before anything is encoded, and after saving the tool says how much was really applied (the
 * guard can hold a boost back), which the file converter shell cannot do.
 */

type Loaded = { facts: SourceFacts; caps: Capabilities };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string; applied: string }
  | { status: 'error'; error: unknown };

export default function VideoVolumeBoosterEditor({ initialFile }: { initialFile: File }) {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File>(initialFile);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const [playing, setPlaying] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    if (!file) return;
    const reading = new AbortController();
    (async () => {
      const facts = await inspectVideo(file, { signal: reading.signal });
      const caps = await videoCapabilities(file, facts, makeRequest({ audioGain: 6 }), {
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

  const working = job.status === 'working';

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
    setFile(next);
  }

  async function save() {
    if (!file || !loaded || !planned?.plan) return;
    const run = new AbortController();
    controller.current = run;
    const gain = gainOf(values);
    let report: JobReport | null = null;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: null, label: s.checking });
    try {
      const plan = await prepareJob(file, loaded.facts, requestFor(values), {
        signal: run.signal,
      });
      const label = progressLabel(plan);
      update({ status: 'working', progress: 0, label });
      const blob = await runVideoJob(file, loaded.facts, plan, {
        signal: run.signal,
        onProgress: (fraction) => update({ status: 'working', progress: fraction, label }),
        onReport: (next) => {
          report = next;
        },
      });
      update({
        status: 'done',
        blob,
        name: outputName(file.name, gain, plan.extension),
        applied: describeReport(report, gain),
      });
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

  const video = loaded?.facts.video;
  const shown = video ? shownSize(video.width, video.height, video.rotation) : null;

  return (
    <ToolLayout>
      <Pane
        title={s.settings}
        footer={
          shown && loaded?.facts.duration
            ? s.facts(formatDuration(loaded.facts.duration), shown.width, shown.height)
            : file.name
        }
      >
        <div className="flex flex-col gap-4">
          {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
          {loadError ? <ErrorNotice error={loadError} /> : null}
          <FieldsForm fields={fields} values={values} onChange={set} />
          {planned?.error ? <ErrorNotice error={planned.error} /> : null}
          {planned?.plan && loaded ? (
            <Readout data={describePlan(planned.plan, gainOf(values), values.guard)} />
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
          {job.status === 'working' ? <ProgressBar value={job.progress} label={job.label} /> : null}
          {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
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
              {s.done(job.blob.size, job.applied)}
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
