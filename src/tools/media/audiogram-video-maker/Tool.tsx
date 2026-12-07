'use client';

import { ImageIcon, Music, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  NO_RENDER_CAPABILITIES,
  decideOutput,
  probeRenderCapabilities,
  refusalError,
  type RenderCapabilities,
  type RenderReport,
} from '@/engines/video-render';
import { isAbortError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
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
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  SIZES,
  describePlan,
  layoutFrame,
  outputName,
  parseCaptions,
  planAudiogram,
  splitInputs,
} from './logic';
import { fields } from './options';
import type { Clip, createPainter } from './render';
import { s } from './strings';

/*
 * A custom layout: two inputs of different kinds (the sound and an optional cover), a live
 * preview of a frame, what this browser can make said before any work, and the finished video
 * shown with what changed and why.
 */

type Loading =
  | { status: 'none' }
  | { status: 'reading' }
  | { status: 'ready'; clip: Clip; createPainter: typeof createPainter }
  | { status: 'error'; error: unknown };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; report: RenderReport }
  | { status: 'error'; error: unknown };

export default function AudiogramVideoMaker() {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [read, setRead] = useState<{ file: File; result: Loading } | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [caps, setCaps] = useState<RenderCapabilities | null>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const coverUrl = useObjectUrl(coverFile);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => () => controller.current?.abort(), []);

  // Results are kept with the file they came from, so a newer file reads as loading at once.
  useEffect(() => {
    if (!audioFile) return;
    const reading = new AbortController();
    import('./render')
      .then(async ({ readClip, createPainter }) => {
        const clip = await readClip(audioFile, reading.signal);
        if (!reading.signal.aborted)
          setRead({ file: audioFile, result: { status: 'ready', clip, createPainter } });
      })
      .catch((error: unknown) => {
        if (!reading.signal.aborted)
          setRead({ file: audioFile, result: { status: 'error', error } });
      });
    return () => reading.abort();
  }, [audioFile]);
  const loading: Loading = !audioFile
    ? { status: 'none' }
    : read?.file === audioFile
      ? read.result
      : { status: 'reading' };

  const { width, height } = SIZES[values.size];
  const frameRate = Number(values.frameRate);
  const hasInput = Boolean(audioFile || coverFile);
  useEffect(() => {
    if (!hasInput) return;
    let live = true;
    probeRenderCapabilities({ width, height, frameRate, channels: 2 })
      .catch(() => NO_RENDER_CAPABILITIES)
      .then((found) => {
        if (live) setCaps(found);
      });
    return () => {
      live = false;
    };
  }, [hasInput, width, height, frameRate]);

  const captions = useMemo(() => {
    try {
      return { cues: parseCaptions(values.timedCaptions) };
    } catch (error) {
      return { cues: [], error };
    }
  }, [values.timedCaptions]);

  const clip = loading.status === 'ready' ? loading.clip : null;
  const makePainter = loading.status === 'ready' ? loading.createPainter : null;
  const planned = useMemo(() => {
    if (!clip) return null;
    try {
      return { plan: planAudiogram(clip.seconds, values) };
    } catch (error) {
      return { error };
    }
  }, [clip, values]);

  // The preview: one frame, at the first timed caption if there is one, else 40% of the way in.
  const previewTime = clip
    ? captions.cues[0]
      ? Math.min(clip.seconds, (captions.cues[0].start + captions.cues[0].end) / 2)
      : clip.seconds * 0.4
    : 0;
  const coverSide = layoutFrame(width, height, { cover: true, time: values.showTime }).cover?.width;
  const [coverRead, setCoverRead] = useState<{
    file: File;
    side: number;
    canvas: HTMLCanvasElement | null;
    error: unknown;
  } | null>(null);
  useEffect(() => {
    if (!coverFile || !coverSide) return;
    const controller = new AbortController();
    let held: HTMLCanvasElement | null = null;
    import('./render')
      .then(({ readCover }) => readCover(coverFile, coverSide, controller.signal))
      .then((canvas) => {
        if (controller.signal.aborted) {
          releaseCanvas(canvas);
          return;
        }
        held = canvas;
        setCoverRead({ file: coverFile, side: coverSide, canvas, error: null });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCoverRead({ file: coverFile, side: coverSide, canvas: null, error });
        }
      });
    return () => {
      controller.abort();
      if (held) {
        const released = held;
        releaseCanvas(released);
        held = null;
        // A 0 × 0 canvas cannot be drawn: forget it, or returning to this size before the next read
        // lands would paint the preview from it and report a failure.
        setCoverRead((current) => (current?.canvas === released ? null : current));
      }
    };
  }, [coverFile, coverSide]);
  const coverNow =
    coverFile && coverRead?.file === coverFile && coverRead.side === coverSide ? coverRead : null;
  const cover = coverNow?.canvas ?? null;

  const [paintError, setPaintError] = useState<unknown>(null);
  const previewError = coverNow?.error ?? (clip ? paintError : null);

  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || !clip || !makePainter) return;
    let active = true;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    try {
      makePainter({ clip, cover, cues: captions.cues, options: values })(context, previewTime);
      queueMicrotask(() => {
        if (active) setPaintError((prev: unknown) => (prev === null ? prev : null));
      });
    } catch (error) {
      queueMicrotask(() => {
        if (active) setPaintError(error);
      });
    }
    return () => {
      active = false;
    };
  }, [clip, makePainter, cover, captions.cues, values, previewTime, width, height]);

  const hasClip = clip !== null;
  useEffect(() => {
    const canvas = preview.current;
    return () => releaseCanvas(canvas);
  }, [hasClip]);

  const decision = caps ? decideOutput({ container: values.format, sound: true }, caps) : null;
  const blocked = decision?.kind === 'refuse' ? refusalError(decision, values.format) : null;
  const working = job.status === 'working';

  function take(files: File[]) {
    const intake = admit(files, { count: 0, bytes: 0 });
    const { audio, cover: image, extra } = splitInputs(intake.accepted);
    const notes = [...intake.refused, ...intake.warnings];
    if (extra) notes.push(s.extraFiles);
    setMessages(notes);
    if (audio) {
      controller.current?.abort();
      setJob({ status: 'idle' });
      setAudioFile(audio);
    }
    if (image) setCoverFile(image);
  }

  async function make() {
    if (!clip || !planned?.plan || blocked || captions.error) return;
    const run = new AbortController();
    controller.current?.abort();
    controller.current = run;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    let label = s.checking;
    update({ status: 'working', progress: null, label });
    try {
      const { makeAudiogram } = await import('./render');
      run.signal.throwIfAborted();
      const result = await makeAudiogram(
        { clip, coverFile, cues: captions.cues, options: values },
        {
          signal: run.signal,
          onStage: (stage, seconds) => {
            label = stage === 'record' ? s.recording(seconds) : s.encoding;
            update({ status: 'working', progress: 0, label });
          },
          onProgress: (fraction) => update({ status: 'working', progress: fraction, label }),
        },
      );
      update({ status: 'done', blob: result.blob, report: result.report });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', error });
      }
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  const notices = messages.map((message) => (
    <Notice key={message} tone="warn">
      {message}
    </Notice>
  ));

  if (!audioFile && !coverFile) {
    return (
      <ToolLayout>
        <Dropzone
          accept={runtime?.files?.accept}
          multiple
          onFiles={take}
          title={s.dropTitle}
          hint={s.dropHint}
        />
        {notices}
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Pane title={s.inputs}>
        <div className="flex flex-col gap-3">
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-line px-2 py-1.5">
            <Music aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
            {audioFile ? (
              <>
                <span className="min-w-0 flex-1 truncate text-sm">
                  {clip ? s.audioFacts(audioFile.name, clip.seconds) : audioFile.name}
                </span>
                <IconButton
                  label={s.removeAudio}
                  icon={<X aria-hidden="true" />}
                  disabled={working}
                  onClick={() => setAudioFile(null)}
                />
              </>
            ) : (
              <span className="text-sm text-ink-soft">{s.noAudio}</span>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-line px-2 py-1.5">
            {coverFile && coverUrl ? (
              <>
                <img
                  src={coverUrl}
                  alt={s.coverAlt(coverFile.name)}
                  className="size-8 shrink-0 rounded-sm bg-sunken object-cover"
                />
                <span className="min-w-0 flex-1 truncate text-sm">{coverFile.name}</span>
                <IconButton
                  label={s.removeCover}
                  icon={<X aria-hidden="true" />}
                  disabled={working}
                  onClick={() => setCoverFile(null)}
                />
              </>
            ) : (
              <>
                <ImageIcon aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
                <span className="text-sm text-ink-soft">{s.noCover}</span>
              </>
            )}
          </div>
          {loading.status === 'reading' ? <ProgressBar value={null} label={s.reading} /> : null}
          {loading.status === 'error' ? <ErrorNotice error={loading.error} /> : null}
          <Dropzone
            accept={runtime?.files?.accept}
            multiple
            compact
            onFiles={take}
            title={s.addMore}
            disabled={working}
            paste={false}
          />
          {notices}
        </div>
      </Pane>

      <Pane title={s.settings}>
        <div className="flex flex-col gap-4">
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          {captions.error ? <ErrorNotice error={captions.error} /> : null}
        </div>
      </Pane>

      <Pane title={s.preview}>
        <div className="flex flex-col items-center gap-3">
          {clip ? (
            <canvas
              ref={preview}
              role="img"
              aria-label={s.previewAlt(previewTime)}
              className="h-auto max-h-[28rem] w-auto max-w-full rounded-md border border-line"
            />
          ) : (
            <p className="text-sm text-ink-soft">{s.previewEmpty}</p>
          )}
          {previewError ? <ErrorNotice error={previewError} /> : null}
          {planned?.error ? <ErrorNotice error={planned.error} /> : null}
          {planned?.plan ? (
            <Readout data={describePlan(planned.plan, captions.cues.length)} />
          ) : null}
          {blocked ? (
            <Notice tone="warn" title={blocked.message}>
              {blocked.detail}
            </Notice>
          ) : null}
          {decision?.kind === 'record' && planned?.plan ? (
            <Notice tone="info">
              {decision.missing === 'sound'
                ? s.realTimeForSound(planned.plan.seconds)
                : s.realTimeAhead(planned.plan.seconds)}
            </Notice>
          ) : null}
          {decision &&
          decision.kind !== 'refuse' &&
          decision.notes.includes('container-changed') ? (
            <Notice tone="info">{s.note('container-changed')}</Notice>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              disabled={
                !planned?.plan || !caps || Boolean(blocked) || Boolean(captions.error) || working
              }
              onClick={() => void make()}
            >
              {s.make}
            </Button>
            {working ? (
              <Button variant="ghost" onClick={() => controller.current?.abort()}>
                {s.cancel}
              </Button>
            ) : null}
          </div>
          {job.status === 'working' ? (
            // The words stay visible: a real-time recording asks the person to keep the tab open.
            <div className="flex w-full flex-col gap-1">
              <ProgressBar value={job.progress} label={job.label} />
              <p className="text-xs text-ink-soft">{job.label}</p>
            </div>
          ) : null}
          {job.status === 'error' ? <ErrorNotice error={job.error} /> : null}
        </div>
      </Pane>

      {job.status === 'done' ? (
        <Pane
          title={s.result}
          actions={
            <DownloadButton
              filename={outputName(job.report.extension)}
              content={job.blob}
              type={job.report.mimeType}
              label={s.download}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col items-center gap-3">
            <Notice tone="ok" role="status">
              {s.done(job.blob.size, job.report.seconds)}
            </Notice>
            {job.report.notes
              .filter((note) => note !== 'real-time')
              .map((note) => (
                <Notice key={note} tone="info">
                  {s.note(note)}
                </Notice>
              ))}
            {resultUrl ? (
              <video
                src={resultUrl}
                controls
                playsInline
                preload="metadata"
                aria-label={s.resultAlt}
                className="max-h-96 max-w-full rounded-md bg-sunken"
              />
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
