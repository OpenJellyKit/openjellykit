'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  inspectVideo,
  makeRequest,
  NO_CAPABILITIES,
  outputChoices,
  planJob,
  prepareJob,
  runVideoJob,
  videoCapabilities,
  type Capabilities,
  type OutputChoice,
  type SourceFacts,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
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
  copiesToMp4,
  describeChoices,
  describeFacts,
  describePlan,
  outputName,
  progressLabel,
  requestFor,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: once a file is read, the tool asks this browser which formats it can really
 * encode for it and shows each one with the reason it is or is not available, before anything is
 * converted; the file converter shell cannot change what it offers per file and browser.
 */

type Loaded = {
  facts: SourceFacts;
  caps: Capabilities;
  choices: OutputChoice[];
  copyable: boolean;
};

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string }
  | { status: 'error'; error: unknown };

export default function VideoConverterEditor({ initialFile }: { initialFile: File }) {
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
      const caps = await videoCapabilities(file, facts, makeRequest({ reencode: true }), {
        signal: reading.signal,
      }).catch(() => NO_CAPABILITIES);
      const choices = outputChoices(facts, makeRequest(), caps);
      if (!reading.signal.aborted) {
        setLoaded({ facts, caps, choices, copyable: copiesToMp4(facts) });
      }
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

  return (
    <ToolLayout>
      <Pane title={s.settings} footer={(loaded && describeFacts(loaded.facts)) ?? file.name}>
        <div className="flex flex-col gap-4">
          {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
          {loadError ? <ErrorNotice error={loadError} /> : null}
          {loaded ? (
            <Readout data={{ sections: [describeChoices(loaded.choices, loaded.copyable)] }} />
          ) : null}
          <FieldsForm fields={fields} values={values} onChange={set} />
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
    </ToolLayout>
  );
}
