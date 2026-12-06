'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PREVIEW_SECONDS,
  createBrowserEffectSession,
  type ChainShape,
  type EffectChain,
  type SourceFacts,
} from '@/engines/audio-effects';
import { isAbortError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { formatDuration, formatNumber } from '@/lib/format';
import {
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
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
import {
  MAX_SECONDS,
  describeResult,
  describeSource,
  latestPreviewStart,
  outputName,
  previewCaption,
  voiceChain,
} from './logic';
import { fields } from './options';
import { Recorder } from './Recorder';
import { s } from './strings';

/*
 * A custom layout: the result is sound, not a picture, so the visual shell's
 * canvas and image export do not fit. The file is decoded once; a preview of
 * a short part and the whole file are rendered by the audio-effects worker,
 * with progress and cancel. A result made with other settings is not shown.
 */

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'error'; error: unknown };

type Planned = { chain: EffectChain; shape: ChainShape } | { error: unknown };

type Made = { blob: Blob; seconds: number; limitedDb: number | null; key: string };

export default function VoiceChanger() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [session] = useState(() => createBrowserEffectSession(MAX_SECONDS));
  const [file, setFile] = useState<File | null>(null);
  const [facts, setFacts] = useState<SourceFacts | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const [start, setStart] = useState(0);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const [preview, setPreview] = useState<(Made & { start: number }) | null>(null);
  const [result, setResult] = useState<(Made & { name: string }) | null>(null);
  const controller = useRef<AbortController | null>(null);
  const key = `${values.voice}:${values.strength}:${values.bitDepth}`;
  const shownPreview = preview?.key === key ? preview : null;
  const shownResult = result?.key === key ? result : null;
  const previewUrl = useObjectUrl(shownPreview?.blob ?? null);
  const resultUrl = useObjectUrl(shownResult?.blob ?? null);

  useEffect(() => {
    if (!file) return;
    const reading = new AbortController();
    session.load(file, reading.signal).then(
      (next) => {
        if (!reading.signal.aborted) setFacts(next);
      },
      (error: unknown) => {
        if (!reading.signal.aborted) setLoadError(error);
      },
    );
    return () => {
      reading.abort();
      controller.current?.abort();
    };
  }, [file, session]);

  const planned = useMemo((): Planned | null => {
    if (!facts) return null;
    try {
      const chain = voiceChain(values, facts.sampleRate);
      return { chain, shape: session.plan(chain) };
    } catch (error) {
      return { error };
    }
  }, [facts, values, session]);

  const working = job.status === 'working';
  const ready = Boolean(planned && 'chain' in planned) && !working;
  const latest = facts ? latestPreviewStart(facts.seconds) : 0;

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    controller.current?.abort();
    setJob({ status: 'idle' });
    setFacts(null);
    setLoadError(null);
    setPreview(null);
    setResult(null);
    setStart(0);
    setFile(next);
  }

  async function run(kind: 'preview' | 'whole') {
    if (!file || !facts || !planned || !('chain' in planned)) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const label = kind === 'preview' ? s.previewing : s.rendering;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === current && !current.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: 0, label });
    const options = {
      bitDepth: values.bitDepth,
      signal: current.signal,
      onProgress: (fraction: number) => update({ status: 'working', progress: fraction, label }),
      onDecoding: () => update({ status: 'working', progress: null, label: s.decoding }),
    };
    try {
      const from = Math.min(start, latest);
      const made =
        kind === 'preview'
          ? await session.preview(planned.chain, from, options)
          : await session.render(planned.chain, options);
      if (controller.current !== current) return;
      const limiter = made.report.limiter;
      const entry: Made = {
        blob: bytesToBlob(made.wav, 'audio/wav'),
        seconds: made.report.seconds,
        limitedDb: limiter?.acted ? limiter.maxReductionDb : null,
        key,
      };
      if (kind === 'preview') setPreview({ ...entry, start: from });
      else setResult({ ...entry, name: outputName(file.name, values.voice) });
      setJob({ status: 'idle' });
    } catch (error) {
      if (controller.current === current) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      if (controller.current === current) controller.current = null;
    }
  }

  const recorder = <Recorder onRecorded={(recorded) => take([recorded])} disabled={working} />;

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
        {recorder}
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Pane title={s.settings} footer={facts ? describeSource(facts) : file.name}>
        <div className="flex flex-col gap-4">
          {!facts && !loadError ? <ProgressBar value={null} label={s.reading} /> : null}
          {loadError ? <ErrorNotice error={loadError} /> : null}
          <FieldsForm fields={fields} values={values} onChange={set} />
          {planned && 'error' in planned ? <ErrorNotice error={planned.error} /> : null}
          {facts && planned && 'shape' in planned ? (
            <p className="text-sm text-ink-soft">
              {describeResult(planned.shape, facts.sampleRate, values.bitDepth)}
            </p>
          ) : null}
          {facts && latest > 0 ? (
            <Slider
              label={s.previewFrom}
              value={Math.min(start, latest)}
              min={0}
              max={latest}
              step={1}
              unit={s.seconds}
              onChange={setStart}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={!ready} onClick={() => void run('preview')}>
              {s.preview(PREVIEW_SECONDS)}
            </Button>
            <Button variant="primary" disabled={!ready} onClick={() => void run('whole')}>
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

      {shownPreview && previewUrl && facts ? (
        <Pane title={s.previewTitle}>
          <div className="flex flex-col gap-3">
            <p role="status" className="text-sm text-ink-soft">
              {previewCaption(shownPreview.start, facts.seconds)}
            </p>
            <audio controls src={previewUrl} aria-label={s.previewPlayer} className="w-full" />
          </div>
        </Pane>
      ) : null}

      {shownResult && resultUrl ? (
        <Pane
          title={s.result}
          actions={
            <DownloadButton
              filename={shownResult.name}
              content={shownResult.blob}
              label={s.download(shownResult.name)}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col gap-3">
            <Notice tone="ok" role="status">
              {s.done(formatDuration(shownResult.seconds), shownResult.blob.size)}
            </Notice>
            {shownResult.limitedDb !== null ? (
              <Notice tone="info">{s.limited(formatNumber(shownResult.limitedDb, 1))}</Notice>
            ) : null}
            <audio controls src={resultUrl} aria-label={s.resultPlayer} className="w-full" />
          </div>
        </Pane>
      ) : null}

      {recorder}
    </ToolLayout>
  );
}
