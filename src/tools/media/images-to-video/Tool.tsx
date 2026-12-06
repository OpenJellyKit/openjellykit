'use client';

import { ArrowDown, ArrowUp, Music, X } from 'lucide-react';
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
import { formatBytes } from '@/lib/format';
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
  moveItem,
  outputName,
  planSlideshow,
  sortByName,
  splitInputs,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * A custom layout: the pictures are put in order with their own controls, the music is a
 * separate slot, what this browser can make is said before any work, and the finished video is
 * shown with what changed and why, none of which the file converter shell has room for.
 */

type Entry = { id: number; file: File; url: string };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; blob: Blob; report: RenderReport }
  | { status: 'error'; error: unknown };

let sequence = 0;

export default function ImagesToVideo() {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [music, setMusic] = useState<File | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [caps, setCaps] = useState<RenderCapabilities | null>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const controller = useRef<AbortController | null>(null);
  const held = useRef<Entry[]>([]);
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    held.current = entries;
  }, [entries]);
  useEffect(
    () => () => {
      controller.current?.abort();
      for (const entry of held.current) URL.revokeObjectURL(entry.url);
    },
    [],
  );

  const { width, height } = SIZES[values.size];
  const frameRate = Number(values.frameRate);
  const withMusic = music !== null;
  const hasInput = entries.length > 0 || withMusic;
  useEffect(() => {
    if (!hasInput) return;
    let live = true;
    probeRenderCapabilities({ width, height, frameRate, channels: withMusic ? 2 : 0 })
      .catch(() => NO_RENDER_CAPABILITIES)
      .then((found) => {
        if (live) setCaps(found);
      });
    return () => {
      live = false;
    };
  }, [hasInput, width, height, frameRate, withMusic]);

  const planned = useMemo(() => {
    if (entries.length === 0) return null;
    try {
      return { plan: planSlideshow(entries.length, values, withMusic) };
    } catch (error) {
      return { error };
    }
  }, [entries.length, values, withMusic]);

  const decision = caps ? decideOutput({ container: values.format, sound: withMusic }, caps) : null;
  const blocked = decision?.kind === 'refuse' ? refusalError(decision, values.format) : null;
  const working = job.status === 'working';

  function take(files: File[]) {
    const intake = admit(files, {
      count: entries.length + (music ? 1 : 0),
      bytes: entries.reduce((sum, entry) => sum + entry.file.size, 0) + (music?.size ?? 0),
    });
    const { images, music: dropped, extraMusic } = splitInputs(intake.accepted);
    const notes = [...intake.refused, ...intake.warnings];
    if (extraMusic && dropped) notes.push(s.musicReplaced(dropped.name));
    setMessages(notes);
    if (dropped) setMusic(dropped);
    if (images.length > 0) {
      const added = images.map((file) => ({
        id: ++sequence,
        file,
        url: URL.createObjectURL(file),
      }));
      setEntries((current) => [...current, ...added]);
    }
  }

  function removeAt(index: number) {
    const gone = entries[index];
    if (gone) URL.revokeObjectURL(gone.url);
    setEntries((current) => current.filter((_, i) => i !== index));
  }

  function clear() {
    for (const entry of entries) URL.revokeObjectURL(entry.url);
    setEntries([]);
    setMusic(null);
    setMessages([]);
  }

  async function make() {
    if (!planned?.plan || blocked) return;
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
      const { makeSlideshow } = await import('./render');
      run.signal.throwIfAborted();
      const result = await makeSlideshow(
        entries.map((entry) => entry.file),
        music,
        values,
        {
          signal: run.signal,
          onStage: (stage, seconds) => {
            label =
              stage === 'music'
                ? s.preparing
                : stage === 'record'
                  ? s.recording(seconds)
                  : s.encoding;
            update({ status: 'working', progress: stage === 'music' ? null : 0, label });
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

  const dropzone = (compact: boolean) => (
    <Dropzone
      accept={runtime?.files?.accept}
      multiple
      compact={compact}
      onFiles={take}
      title={compact ? s.addMore : s.dropTitle}
      hint={compact ? undefined : s.dropHint}
      disabled={working}
    />
  );

  if (entries.length === 0 && !music) {
    return (
      <ToolLayout>
        {dropzone(false)}
        {messages.map((message) => (
          <Notice key={message} tone="warn">
            {message}
          </Notice>
        ))}
      </ToolLayout>
    );
  }

  return (
    <ToolLayout>
      <Pane
        title={s.images}
        actions={
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={working || entries.length < 2}
              onClick={() =>
                setEntries((current) => sortByName(current, (entry) => entry.file.name))
              }
            >
              {s.sortByName}
            </Button>
            <Button size="sm" variant="ghost" disabled={working} onClick={clear}>
              {s.removeAll}
            </Button>
          </>
        }
        footer={s.imageCount(entries.length)}
      >
        <div className="flex flex-col gap-3">
          {entries.length > 0 ? (
            <ol className="flex flex-col divide-y divide-line">
              {entries.map((entry, index) => (
                <li key={entry.id} className="flex min-w-0 items-center gap-2 py-1.5">
                  <span className="w-7 shrink-0 text-right text-sm text-ink-soft tabular-nums">
                    {index + 1}
                  </span>
                  <img
                    src={entry.url}
                    alt={s.thumbnailAlt(entry.file.name)}
                    loading="lazy"
                    decoding="async"
                    className="size-10 shrink-0 rounded-sm bg-sunken object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm">{entry.file.name}</span>
                  <span className="hidden shrink-0 text-xs text-ink-soft sm:inline">
                    {formatBytes(entry.file.size)}
                  </span>
                  <IconButton
                    label={s.moveUp(entry.file.name)}
                    icon={<ArrowUp aria-hidden="true" />}
                    disabled={working || index === 0}
                    onClick={() => setEntries((current) => moveItem(current, index, index - 1))}
                  />
                  <IconButton
                    label={s.moveDown(entry.file.name)}
                    icon={<ArrowDown aria-hidden="true" />}
                    disabled={working || index === entries.length - 1}
                    onClick={() => setEntries((current) => moveItem(current, index, index + 1))}
                  />
                  <IconButton
                    label={s.remove(entry.file.name)}
                    icon={<X aria-hidden="true" />}
                    disabled={working}
                    onClick={() => removeAt(index)}
                  />
                </li>
              ))}
            </ol>
          ) : null}
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-line px-2 py-1.5">
            <Music aria-hidden="true" className="size-4 shrink-0 text-ink-soft" />
            {music ? (
              <>
                <span className="min-w-0 flex-1 truncate text-sm">{music.name}</span>
                <IconButton
                  label={s.removeMusic}
                  icon={<X aria-hidden="true" />}
                  disabled={working}
                  onClick={() => setMusic(null)}
                />
              </>
            ) : (
              <span className="text-sm text-ink-soft">{s.noMusic}</span>
            )}
          </div>
          {dropzone(true)}
          {messages.map((message) => (
            <Notice key={message} tone="warn">
              {message}
            </Notice>
          ))}
        </div>
      </Pane>

      <Pane title={s.settings}>
        <div className="flex flex-col gap-4">
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          {planned?.error ? <ErrorNotice error={planned.error} /> : null}
          {planned?.plan ? <Readout data={describePlan(planned.plan)} /> : null}
          {blocked ? (
            <Notice tone="warn" title={blocked.message}>
              {blocked.detail}
              {decision?.kind === 'refuse' &&
              decision.reason === 'no-sound' &&
              values.format === 'mp4'
                ? ` ${s.orRemoveMusic}`
                : null}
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
              disabled={!planned?.plan || !caps || Boolean(blocked) || working}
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
