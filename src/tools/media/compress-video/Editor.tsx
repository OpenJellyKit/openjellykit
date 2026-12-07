'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectVideo,
  NO_CAPABILITIES,
  runVideoJob,
  videoCapabilities,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { formatBytes, formatDuration } from '@/lib/format';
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
  describeCompression,
  largerThanOriginal,
  outputName,
  percentOf,
  planCompression,
  progressLabel,
  shapeRequest,
  shownOf,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: the estimated size for the chosen setting is shown before anything is
 * encoded, and a result larger than the original is offered beside the original, which the file
 * converter shell has no way to say.
 */

type Loaded = { facts: SourceFacts; caps: Capabilities };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string }
  | { status: 'error'; error: unknown };

export default function CompressVideoEditor({ initialFile }: { initialFile: File }) {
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
      const caps = await videoCapabilities(
        file,
        facts,
        shapeRequest(facts, defaultValues(fields)),
        { signal: reading.signal },
      ).catch(() => NO_CAPABILITIES);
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
      return { result: planCompression(loaded.facts, values, loaded.caps) };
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
    if (!file || !loaded || !planned?.result) return;
    const run = new AbortController();
    controller.current = run;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: null, label: s.checking });
    try {
      // Ask again for this exact size and rate: the encoder's level depends on both.
      const caps = await videoCapabilities(file, loaded.facts, shapeRequest(loaded.facts, values), {
        signal: run.signal,
      });
      const { plan } = planCompression(loaded.facts, values, caps);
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

  const facts = loaded?.facts;
  const shown = facts ? shownOf(facts) : null;
  const larger = job.status === 'done' && largerThanOriginal(job.blob.size, file.size);

  return (
    <ToolLayout>
      <Pane
        title={s.settings}
        footer={
          facts?.duration && shown
            ? s.facts(
                formatBytes(file.size),
                formatDuration(facts.duration),
                shown.width,
                shown.height,
              )
            : file.name
        }
      >
        <div className="flex flex-col gap-4">
          {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
          {loadError ? <ErrorNotice error={loadError} /> : null}
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          {planned?.error ? <ErrorNotice error={planned.error} /> : null}
          {planned?.result && facts ? (
            <Readout data={describeCompression(planned.result, facts, values)} />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              disabled={!planned?.result || working}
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
            larger ? (
              <DownloadButton
                filename={file.name}
                content={file}
                label={s.downloadOriginal}
                variant="primary"
                size="sm"
              />
            ) : (
              <DownloadButton
                filename={job.name}
                content={job.blob}
                label={s.download}
                variant="primary"
                size="sm"
              />
            )
          }
        >
          <div className="flex flex-col items-center gap-3">
            {larger ? (
              <>
                <Notice tone="warn" role="status">
                  {s.larger(job.blob.size, file.size)}
                </Notice>
                <DownloadButton
                  filename={job.name}
                  content={job.blob}
                  label={s.downloadAnyway}
                  size="sm"
                />
              </>
            ) : (
              <Notice tone="ok" role="status">
                {s.done(job.blob.size, file.size, 100 - percentOf(job.blob.size, file.size))}
              </Notice>
            )}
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
