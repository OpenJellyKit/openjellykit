'use client';

import { Square, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@/lib/errors';
import type { FieldValue } from '@/lib/fields';
import { bytesToBlob, readBytes } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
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
import {
  describeOutcome,
  notSmaller,
  outputName,
  planWork,
  readSource,
  type Outcome,
  type SourceFacts,
  type Stage,
} from './logic';
import { fields } from './options';
import type { ShrinkWorkerApi } from './shrink.worker';
import { s } from './strings';

/*
 * A custom layout rather than the file shell: the crop needs a preview of the picture before
 * anything runs, and a result that is not smaller must be said in words with the original
 * offered first, which the file shell has no place for.
 */

const worker = createWorkerClient<ShrinkWorkerApi>(
  () => new Worker(new URL('./shrink.worker.ts', import.meta.url), { type: 'module' }),
);

const STAGE: Record<Stage, string> = {
  compose: s.stageCompose,
  frames: s.stageFrames,
  write: s.stageWrite,
};

type Loaded = { file: File; bytes: Uint8Array; facts: SourceFacts };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; outcome: Omit<Outcome, 'bytes'> }
  | { status: 'error'; error: unknown };

export default function GifResizerOptimizerEditor({ initialFile }: { initialFile: File }) {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [opening, setOpening] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const reading = useRef(0);
  const originalUrl = useObjectUrl(loaded?.file ?? null);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  const planned = useMemo(() => {
    if (!loaded) return null;
    try {
      return { plan: planWork(loaded.facts, values) };
    } catch (error) {
      return { error };
    }
  }, [loaded, values]);

  const working = job.status === 'working';

  useEffect(() => {
    void take([initialFile]);
    return () => {
      reading.current += 1;
      controller.current?.abort();
    };
    // Run once for the initial file chosen on the landing screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  async function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    const tooLarge = checkFile(file);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    const ticket = (reading.current += 1);
    setJob({ status: 'idle' });
    setLoaded(null);
    setLoadError(null);
    setOpening(true);
    try {
      const bytes = await readBytes(file);
      const { facts } = readSource(bytes);
      if (reading.current === ticket) setLoaded({ file, bytes, facts });
    } catch (error) {
      if (reading.current === ticket) setLoadError(error);
    } finally {
      if (reading.current === ticket) setOpening(false);
    }
  }

  async function trySample() {
    const { sampleGif } = await import('./sample');
    await take([await sampleGif()]);
  }

  function change(key: string, value: FieldValue) {
    (set as (key: string, value: FieldValue) => void)(key, value);
    // A result describes the settings it was made with.
    if (job.status === 'done' || job.status === 'error') setJob({ status: 'idle' });
  }

  async function run() {
    if (!loaded || !planned?.plan) return;
    const current = new AbortController();
    controller.current?.abort();
    controller.current = current;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === current && !current.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: null, label: STAGE.compose });
    try {
      const { bytes, ...outcome } = await worker.run(
        (api) =>
          api.shrink(
            loaded.bytes,
            values,
            workerCallback((fraction: number, stage: Stage, done: number, total: number) =>
              update({
                status: 'working',
                progress: fraction,
                label: s.progressOf(STAGE[stage], done, total),
              }),
            ),
          ),
        current.signal,
      );
      update({ status: 'done', blob: bytesToBlob(bytes, 'image/gif'), outcome });
    } catch (error) {
      if (controller.current === current) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      if (controller.current === current) controller.current = null;
    }
  }

  const dropzone = (compact: boolean) => (
    <Dropzone
      compact={compact}
      accept={runtime?.files?.accept}
      multiple={false}
      onFiles={(files) => void take(files)}
      title={compact ? s.chooseAnother : s.dropTitle}
      hint={compact ? undefined : s.dropHint}
      disabled={working}
      paste={!compact}
    />
  );

  if (!loaded) {
    return (
      <ToolLayout>
        {dropzone(false)}
        <div>
          <Button size="sm" variant="ghost" onClick={() => void trySample()} disabled={opening}>
            {s.trySample}
          </Button>
        </div>
        {opening ? <ProgressBar value={null} label={s.opening} /> : null}
        {refusal ? <ErrorNotice error={refusal} /> : null}
        {loadError ? <ErrorNotice error={loadError} /> : null}
      </ToolLayout>
    );
  }

  const { file, facts } = loaded;
  const plan = planned?.plan;
  const crop = plan && values.crop ? plan.crop : null;
  const readout =
    job.status === 'done' ? describeOutcome(job.outcome, file.size, job.blob.size) : null;
  const larger = job.status === 'done' && notSmaller(file.size, job.blob.size);

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Pane title={s.settings} footer={file.name}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={change} layout="grid" />
            {planned?.error ? <ErrorNotice error={planned.error} /> : null}
            <div className="flex flex-wrap items-center gap-2">
              {working ? (
                <Button
                  variant="secondary"
                  icon={<Square aria-hidden="true" />}
                  onClick={() => controller.current?.abort()}
                >
                  {s.cancel}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  icon={<Wand2 aria-hidden="true" />}
                  disabled={!plan}
                  onClick={() => void run()}
                >
                  {s.run}
                </Button>
              )}
            </div>
            {job.status === 'working' ? (
              <ProgressBar value={job.progress} label={job.label} />
            ) : null}
            {job.status === 'working' ? (
              <p className="text-[13px] text-ink-soft" aria-hidden="true">
                {job.label}
              </p>
            ) : null}
            {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
            {dropzone(true)}
            {refusal ? <ErrorNotice error={refusal} /> : null}
          </div>
        </Pane>

        <Pane
          title={crop ? s.cropPreviewTitle : s.original}
          footer={s.sourceFacts(
            formatBytes(file.size),
            facts.width,
            facts.height,
            facts.frames,
            facts.durationMs,
          )}
        >
          <div className="flex flex-col items-center gap-2">
            {originalUrl ? (
              <div
                className="checker relative inline-block max-w-full overflow-hidden rounded-sm"
                role="img"
                aria-label={
                  crop ? s.previewAlt(crop.width, crop.height, crop.x, crop.y) : s.original
                }
              >
                <img src={originalUrl} alt="" className="block max-h-72 max-w-full" />
                {crop ? (
                  <div
                    aria-hidden="true"
                    className="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.5)] outline-2 outline-accent"
                    style={{
                      left: `${(crop.x / facts.width) * 100}%`,
                      top: `${(crop.y / facts.height) * 100}%`,
                      width: `${(crop.width / facts.width) * 100}%`,
                      height: `${(crop.height / facts.height) * 100}%`,
                    }}
                  />
                ) : null}
              </div>
            ) : null}
            {crop ? (
              <p className="text-[13px] text-ink-soft">
                {s.cropSummary(crop.width, crop.height, crop.x, crop.y)}
              </p>
            ) : null}
          </div>
        </Pane>
      </div>

      <ReadoutStatus summary={readout?.summary} />
      {job.status === 'done' && readout ? (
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
                filename={outputName(file.name)}
                content={job.blob}
                label={s.download}
                variant="primary"
                size="sm"
              />
            )
          }
        >
          <div className="flex flex-col gap-4">
            <Readout data={{ ...readout, summary: undefined }} />
            {larger ? (
              <div>
                <DownloadButton
                  filename={outputName(file.name)}
                  content={job.blob}
                  label={s.downloadAnyway}
                  size="sm"
                />
              </div>
            ) : null}
            {resultUrl ? (
              <div className="checker self-center rounded-sm">
                <img src={resultUrl} alt={s.resultAlt} className="block max-h-72 max-w-full" />
              </div>
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
