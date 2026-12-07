'use client';

import { ArrowDown, ArrowUp, Film, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clipStill,
  inspectClip,
  prepareConcat,
  runVideoConcat,
  type ConcatClip,
  type ConcatPlan,
} from '@/engines/video-transcode';
import { isAbortError } from '@/lib/errors';
import {
  Badge,
  Button,
  DownloadButton,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  FileName,
  IconButton,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  Spinner,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useListMotion,
  useObjectUrl,
  useToolRuntime,
  type InputLimits,
} from '@/ui';
import {
  describeClip,
  describeJoin,
  moveItem,
  outputName,
  progressLabel,
  requestFor,
  timeText,
  wordRefusal,
} from './logic';
import { fields } from './options';
import { Start } from './Start';
import { s } from './strings';

/*
 * The workbench: the clips are listed in the order they will play, each with what its index says
 * about it, and the join is described (length, picture, copied or re-encoded, and why) before
 * anything is written.
 */

/** The clips the workbench is opened on. */
export type JoinRequest = { id: number; files: File[] };

type Item = {
  id: string;
  file: File;
  status: 'reading' | 'ready' | 'error';
  clip?: ConcatClip;
  error?: unknown;
};

type Intake = { refused: string[]; refusedCount: number; warnings: string[] };

type Planned = { key: string; plan?: ConcatPlan; error?: unknown };

type Job =
  | { status: 'idle' }
  | { status: 'working'; progress: number | null; label: string }
  | { status: 'done'; key: string; blob: Blob; name: string; plan: ConcatPlan }
  | { status: 'error'; key: string; error: unknown };

let sequence = 0;

/** The files a set of limits lets in beside those already held, as list items, and what it says of the rest. */
function takeIn(
  files: readonly File[],
  held: readonly Item[],
  admit: InputLimits['admit'],
): { items: Item[]; intake: Intake | null } {
  const admitted = admit(files, {
    count: held.length,
    bytes: held.reduce((sum, item) => sum + item.file.size, 0),
  });
  return {
    items: admitted.accepted.map((file) => ({
      id: `clip-${++sequence}`,
      file,
      status: 'reading',
    })),
    intake:
      admitted.refused.length > 0 || admitted.warnings.length > 0
        ? {
            refused: admitted.refused,
            refusedCount: admitted.refusedCount,
            warnings: admitted.warnings,
          }
        : null,
  };
}

/** A clip's first frame, or a film mark where this browser cannot show one. */
function Still({ blob }: { blob: Blob | undefined }) {
  const url = useObjectUrl(blob);
  return (
    <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-sunken text-ink-faint sm:h-10 sm:w-16">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Film aria-hidden="true" className="size-4" />
      )}
    </span>
  );
}

export function Workbench({ request }: { request: JoinRequest }) {
  const { values, set } = useFieldValues(fields);
  const { admit } = useInputLimits();
  const runtime = useToolRuntime();
  const [first] = useState(() => takeIn(request.files, [], admit));
  const [items, setItems] = useState<readonly Item[]>(first.items);
  const [intake, setIntake] = useState<Intake | null>(first.intake);
  const [stills, setStills] = useState<Record<string, Blob>>({});
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [job, setJob] = useState<Job>({ status: 'idle' });
  const [sample, setSample] = useState<{ making: boolean; error?: unknown }>({ making: false });
  const [announcement, setAnnouncement] = useState('');
  const controller = useRef<AbortController | null>(null);
  const life = useRef<AbortController | null>(null);
  const started = useRef(new Set<string>());
  const live = useRef(new Set<string>());
  const reading = useRef<Promise<void>>(Promise.resolve());
  const list = useListMotion<HTMLUListElement>();
  const resultUrl = useObjectUrl(job.status === 'done' ? job.blob : null);

  useEffect(() => {
    const alive = new AbortController();
    life.current = alive;
    return () => {
      alive.abort();
      controller.current?.abort();
    };
  }, []);

  // Each clip new to the list is read once: its index, then its first frame. One at a time, in
  // order, so twenty clips do not open twenty decoders.
  useEffect(() => {
    for (const { id, file, status } of items) {
      if (status !== 'reading' || started.current.has(id)) continue;
      started.current.add(id);
      live.current.add(id);
      const patch = (changes: Partial<Item>) =>
        setItems((now) => now.map((item) => (item.id === id ? { ...item, ...changes } : item)));
      reading.current = reading.current.then(async () => {
        const signal = life.current?.signal;
        if (signal?.aborted || !live.current.has(id)) return;
        try {
          const clip = await inspectClip(file, { signal });
          patch({ status: 'ready', clip });
          if (!live.current.has(id)) return;
          const still = await clipStill(file, clip, { maxSide: 192, signal }).catch(() => null);
          if (still && live.current.has(id)) setStills((now) => ({ ...now, [id]: still }));
        } catch (error) {
          if (!signal?.aborted) patch({ status: 'error', error });
        }
      });
    }
  }, [items]);

  // What can be joined now: every clip read, at least two of them, and the options as they stand.
  const joinable = useMemo(() => {
    if (items.length < 2 || items.some((item) => item.status !== 'ready' || !item.clip)) {
      return null;
    }
    return {
      key: JSON.stringify([items.map((item) => item.id), values]),
      files: items.map((item) => item.file),
      clips: items.flatMap((item) => (item.clip ? [item.clip] : [])),
      request: requestFor(values),
    };
  }, [items, values]);

  useEffect(() => {
    if (!joinable) return;
    // An answer that arrives after the clips or the options changed is dropped, not cancelled:
    // cancelling would stop the worker under a clip that is being read.
    let stale = false;
    const { key, files, clips, request: asked } = joinable;
    prepareConcat(files, clips, asked, { signal: life.current?.signal }).then(
      (plan) => {
        if (!stale) setPlanned({ key, plan });
      },
      (error: unknown) => {
        if (!stale && !isAbortError(error)) setPlanned({ key, error });
      },
    );
    return () => {
      stale = true;
    };
  }, [joinable]);

  const working = job.status === 'working';
  const current = joinable && planned?.key === joinable.key ? planned : null;

  function add(files: File[]) {
    const taken = takeIn(files, items, admit);
    setIntake(taken.intake);
    if (taken.items.length > 0) setItems((now) => [...now, ...taken.items]);
  }

  function forget(ids: readonly string[]) {
    for (const id of ids) live.current.delete(id);
    setStills((now) => Object.fromEntries(Object.entries(now).filter(([id]) => !ids.includes(id))));
  }

  function remove(id: string) {
    forget([id]);
    setItems((now) => now.filter((item) => item.id !== id));
  }

  function clear() {
    forget(items.map((item) => item.id));
    setItems([]);
    setIntake(null);
    setJob({ status: 'idle' });
  }

  function move(index: number, delta: -1 | 1) {
    const item = items[index];
    const next = moveItem(items, index, delta);
    if (!item || next === items) return;
    setItems(next);
    setAnnouncement(s.moved(item.file.name, index + delta + 1, items.length));
  }

  async function trySample() {
    setSample({ making: true });
    try {
      const { makeSampleClips } = await import('./sample');
      const files = await makeSampleClips(life.current?.signal);
      setSample({ making: false });
      add(files);
    } catch (error) {
      if (!life.current?.signal.aborted) setSample({ making: false, error });
    }
  }

  async function join() {
    if (!joinable || !current?.plan) return;
    const { key, files, clips } = joinable;
    const plan = current.plan;
    const run = new AbortController();
    controller.current = run;
    const update = (next: Job) => {
      // A late report must not put the bar back over a finished or cancelled run.
      if (controller.current === run && !run.signal.aborted) setJob(next);
    };
    update({ status: 'working', progress: 0, label: progressLabel(0, clips.length, 0) });
    try {
      const blob = await runVideoConcat(files, clips, plan, {
        signal: run.signal,
        onProgress: (fraction, clip) =>
          update({
            status: 'working',
            progress: fraction,
            label: progressLabel(clip, clips.length, fraction),
          }),
      });
      update({ status: 'done', key, blob, name: outputName(plan.extension), plan });
    } catch (error) {
      if (controller.current === run) {
        setJob(isAbortError(error) ? { status: 'idle' } : { status: 'error', key, error });
      }
    } finally {
      if (controller.current === run) controller.current = null;
    }
  }

  const notices = (
    <>
      {intake && intake.refused.length > 0 ? (
        <Notice tone="danger" role="alert" title={s.refusedTitle(intake.refusedCount)}>
          <ul className="list-disc pl-4">
            {intake.refused.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      {intake?.warnings.map((warning) => (
        <Notice key={warning} tone="warn">
          {warning}
        </Notice>
      ))}
      {sample.error ? <ErrorNotice error={sample.error} /> : null}
    </>
  );

  if (items.length === 0) {
    return (
      <Start
        accept={runtime?.files?.accept}
        onFiles={add}
        onSample={() => void trySample()}
        busy={sample.making ? s.makingSample : null}
      >
        {notices}
      </Start>
    );
  }

  const unread = items.some((item) => item.status === 'error');
  const percent =
    job.status === 'working' && job.progress !== null ? Math.round(job.progress * 100) : null;
  const shownJob = joinable && 'key' in job && job.key === joinable.key ? job : null;

  return (
    <ToolLayout>
      <Pane
        title={s.clipsTitle(items.length)}
        flush
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={<Trash2 aria-hidden="true" />}
            disabled={working}
            onClick={clear}
          >
            {s.clear}
          </Button>
        }
      >
        <ul ref={list} className="divide-y divide-line">
          {items.map((item, index) => {
            const line = item.clip ? describeClip(item.clip) : null;
            return (
              <li
                key={item.id}
                data-row={item.id}
                data-status={item.status}
                className="flex animate-row-in flex-col gap-2 bg-surface px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="w-5 shrink-0 text-right font-mono text-xs text-ink-faint tabular">
                    {s.position(index + 1)}
                  </span>
                  <Still blob={stills[item.id]} />
                  <div className="min-w-0 flex-1 basis-32">
                    <FileName name={item.file.name} className="text-sm font-medium text-ink" />
                    {line ? (
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-ink-faint tabular">
                        <span>{line.length}</span>
                        <span>{line.resolution}</span>
                        <span>{line.codec}</span>
                        <Badge>
                          {line.sound ? (
                            <Volume2 aria-hidden="true" className="size-3" />
                          ) : (
                            <VolumeX aria-hidden="true" className="size-3" />
                          )}
                          {line.sound ?? s.noSound}
                        </Badge>
                        {line.rotated ? <Badge>{s.rotated}</Badge> : null}
                      </p>
                    ) : item.status === 'reading' ? (
                      <p role="status" className="flex items-center gap-2 text-xs text-ink-faint">
                        <Spinner />
                        {s.reading}
                      </p>
                    ) : null}
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-0.5">
                    <IconButton
                      label={s.moveUp(item.file.name)}
                      icon={<ArrowUp aria-hidden="true" />}
                      disabled={working || index === 0}
                      onClick={() => move(index, -1)}
                    />
                    <IconButton
                      label={s.moveDown(item.file.name)}
                      icon={<ArrowDown aria-hidden="true" />}
                      disabled={working || index === items.length - 1}
                      onClick={() => move(index, 1)}
                    />
                    <IconButton
                      label={s.remove(item.file.name)}
                      icon={<X aria-hidden="true" />}
                      disabled={working}
                      onClick={() => remove(item.id)}
                    />
                  </div>
                </div>
                {item.status === 'error' ? <ErrorNotice error={item.error} /> : null}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-line p-3">
          <Dropzone
            compact
            accept={runtime?.files?.accept}
            multiple
            onFiles={add}
            title={s.addMore}
            disabled={working}
          />
        </div>
      </Pane>
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {notices}

      <Pane title={s.settingsTitle}>
        <div className="flex flex-col gap-4">
          <fieldset disabled={working} className="min-w-0">
            <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          </fieldset>
          {joinable ? (
            <Readout data={describeJoin(joinable.clips, joinable.request, current?.plan ?? null)} />
          ) : null}
          {joinable && !current ? (
            <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
              <Spinner />
              {s.checking}
            </p>
          ) : null}
          {current?.error ? <ErrorNotice error={wordRefusal(current.error)} /> : null}
          {!joinable ? (
            <p className="text-sm text-ink-soft">
              {unread ? s.removeUnread : items.length < 2 ? s.needMore : s.reading}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="lg"
              icon={<Play aria-hidden="true" />}
              disabled={!current?.plan || working}
              onClick={() => void join()}
            >
              {s.join}
            </Button>
            {working ? (
              <Button variant="ghost" onClick={() => controller.current?.abort()}>
                {s.cancel}
              </Button>
            ) : null}
          </div>
          {job.status === 'working' ? (
            <div className="flex flex-col gap-1.5">
              <ProgressBar value={job.progress} label={job.label} />
              <p className="flex justify-between gap-3 text-sm text-ink-soft">
                <span className="min-w-0">{job.label}</span>
                {percent !== null ? (
                  <span className="shrink-0 font-mono tabular">{s.percent(percent)}</span>
                ) : null}
              </p>
            </div>
          ) : null}
          {shownJob?.status === 'error' ? <ErrorNotice error={shownJob.error} /> : null}
        </div>
      </Pane>

      {shownJob?.status === 'done' ? (
        <Pane
          title={s.result}
          actions={
            <DownloadButton
              filename={shownJob.name}
              content={shownJob.blob}
              label={s.download}
              variant="primary"
              size="sm"
            />
          }
        >
          <div className="flex flex-col items-center gap-3">
            <Notice tone="ok" role="status">
              {s.done(
                timeText(shownJob.plan.outputDuration),
                shownJob.blob.size,
                shownJob.plan.width,
                shownJob.plan.height,
              )}
            </Notice>
            {resultUrl ? (
              <video
                src={resultUrl}
                controls
                playsInline
                preload="metadata"
                aria-label={s.resultAlt}
                className="max-h-112 max-w-full rounded-md bg-sunken"
              />
            ) : null}
          </div>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
