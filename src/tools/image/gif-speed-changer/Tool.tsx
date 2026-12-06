'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { GifFile } from '@/engines/gif-decode';
import { isAbortError } from '@/lib/errors';
import { readBytes } from '@/lib/files';
import { createWorkerClient, workerCallback } from '@/lib/worker';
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
  ReadoutStatus,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import { describeGif, describePlan, openGif, outputName, planDelays } from './logic';
import { fields } from './options';
import type { SpeedWorkerApi } from './speed.worker';
import { s } from './strings';

/*
 * A custom layout: the new length, frame rate and every rounding or browser caveat are shown for
 * the chosen speed before the GIF is written, which the file converter shell cannot do.
 */

const worker = createWorkerClient<SpeedWorkerApi>(
  () => new Worker(new URL('./speed.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { bytes: Uint8Array; gif: GifFile };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; name: string }
  | { status: 'error'; error: unknown };

export default function GifSpeedChanger() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const originalUrl = useObjectUrl(file);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    if (!file) return;
    let current = true;
    readBytes(file)
      .then((bytes) => {
        const gif = openGif(bytes);
        if (current) setLoaded({ bytes, gif });
      })
      .catch((error: unknown) => {
        if (current) setLoadError(error);
      });
    return () => {
      current = false;
      controller.current?.abort();
    };
  }, [file]);

  const planned = useMemo(() => {
    if (!loaded) return null;
    try {
      return {
        plan: planDelays(
          loaded.gif.frames.map((frame) => frame.delayMs),
          values,
        ),
      };
    } catch (error) {
      return { error };
    }
  }, [loaded, values]);

  // A finished file no longer matches settings changed since.
  const change: typeof set = (...args) => {
    set(...args);
    setJob((current) => (current.status === 'done' ? { status: 'idle' } : current));
  };

  const readout = planned?.plan ? describePlan(planned.plan) : undefined;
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
    const options = { ...values };
    const update = (next: Job) => {
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({
      status: 'working',
      progress: null,
      label: options.order === 'forward' ? s.writing : s.rebuilding(0, 1),
    });
    try {
      const bytes = await worker.run(
        (api) =>
          api.change(
            loaded.bytes,
            options,
            workerCallback((done: number, total: number) =>
              update({
                status: 'working',
                progress: done / total,
                label: s.rebuilding(
                  Math.min(done, loaded.gif.frames.length),
                  loaded.gif.frames.length,
                ),
              }),
            ),
          ),
        run.signal,
      );
      update({
        status: 'done',
        blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/gif' }),
        name: outputName(file.name, options.speed, options.order),
      });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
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

  const gif = loaded?.gif;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pane
          title={s.original}
          footer={gif ? s.facts(gif.frames.length, gif.width, gif.height, gif.plays) : file.name}
        >
          <div className="flex flex-col gap-4">
            {originalUrl && !loadError ? (
              <img
                src={originalUrl}
                alt={file.name}
                className="checker mx-auto max-h-64 max-w-full rounded-md"
              />
            ) : null}
            {!loaded && !loadError ? <ProgressBar value={null} label={s.opening} /> : null}
            {loadError ? <ErrorNotice error={loadError} /> : null}
            {gif ? <Readout data={describeGif(gif)} /> : null}
          </div>
        </Pane>

        <Pane title={s.settings}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={change} />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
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
      </div>

      <Pane title={s.after}>
        <ReadoutStatus summary={readout?.summary} />
        {readout ? <Readout data={{ ...readout, summary: undefined }} /> : null}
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
              <img
                src={resultUrl}
                alt={s.resultAlt}
                className="checker max-h-96 max-w-full rounded-md"
              />
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
