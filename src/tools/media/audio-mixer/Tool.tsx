'use client';

import { ArrowDown, ArrowUp, AudioLines, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  decodeAudio,
  formatTimecode,
  frameCount,
  gainToDb,
  probeDuration,
  type AudioData,
} from '@/engines/audio-buffer';
import { ToolError, describeError, isAbortError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { formatBytes, formatFixed, formatNumber } from '@/lib/format';
import { createWorkerClient, workerCallback } from '@/lib/worker';
import {
  Badge,
  Button,
  Card,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  NumberInput,
  Pane,
  ProgressBar,
  Toggle,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import {
  BUDGET_MINUTES,
  MAX_FADE_SECONDS,
  MAX_GAIN_DB,
  MAX_OFFSET_SECONDS,
  MAX_TRACKS,
  MIN_GAIN_DB,
  OUTPUT_NAME,
  DEFAULT_SETTINGS,
  fitsBudget,
  move,
  outputFrom,
  planMix,
  shapeOf,
  trackError,
  wavBytes,
  type MixLayout,
  type MixReport,
  type TrackSettings,
} from './logic';
import type { MixerWorkerApi } from './mixer.worker';
import { fields } from './options';
import { sampleTracks } from './sample';
import { s } from './strings';

const worker = createWorkerClient<MixerWorkerApi>(
  () => new Worker(new URL('./mixer.worker.ts', import.meta.url), { type: 'module' }),
);

type Held = { id: number; name: string; size: number; audio: AudioData; settings: TrackSettings };
type Failure = { key: string; name: string; error: unknown };
type Busy = { label: string; fraction: number | null; controller: AbortController };
type Mixed = { blob: Blob; report: MixReport; signature: string };
type FocusTarget = { id: number; which: 'up' | 'down' } | 'list';

const samplesOf = (audio: AudioData) => frameCount(audio) * audio.channels.length;

function channelsLabel(count: number): string {
  if (count === 1) return s.mono;
  if (count === 2) return s.stereo;
  return s.channelCount(count);
}

const rateLabel = (rate: number) => s.kilohertz(formatNumber(rate / 1000, 3));

function decibels(value: number): string {
  return Math.abs(value) < 0.1 && value !== 0 ? formatFixed(value, 2) : formatFixed(value, 1);
}

export default function AudioMixer() {
  const { values, set } = useFieldValues(fields);
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const [tracks, setTracks] = useState<Held[]>([]);
  const [intakeNotes, setIntakeNotes] = useState<string[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [loading, setLoading] = useState<Busy | null>(null);
  const [job, setJob] = useState<Busy | null>(null);
  const [mixed, setMixed] = useState<Mixed | null>(null);
  const [mixError, setMixError] = useState<unknown>(null);
  const [announcement, setAnnouncement] = useState('');
  const nextId = useRef(1);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const column = useRef<HTMLDivElement>(null);
  // Where the focus goes once the list has re-rendered after a move or a removal.
  const focusTarget = useRef<FocusTarget | null>(null);
  const mounted = useRef(true);
  const loadingController = useRef<AbortController | null>(null);
  const jobController = useRef<AbortController | null>(null);
  const previewUrl = useObjectUrl(mixed?.blob);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadingController.current?.abort();
      loadingController.current = null;
      jobController.current?.abort();
      jobController.current = null;
    };
  }, []);

  const output = outputFrom(values);
  const labels = tracks.map((track, index) => s.trackLabel(index + 1, track.name));
  const signature = JSON.stringify([tracks.map((track) => [track.id, track.settings]), output]);

  const plan = useMemo((): { layout: MixLayout | null; error: unknown } => {
    if (tracks.length === 0) return { layout: null, error: null };
    try {
      const shapes = tracks.map((track, index) =>
        shapeOf(s.trackLabel(index + 1, track.name), track.audio, track.settings),
      );
      return { layout: planMix(shapes, output), error: null };
    } catch (error) {
      return { layout: null, error };
    }
    // `signature` holds everything the plan reads from tracks and options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === null) return;
    if (target === 'list') {
      // With no tracks left the list is gone: the file picker is the next thing to use.
      const picker = column.current?.querySelector<HTMLInputElement>('input[type="file"]');
      (listHeading.current ?? picker)?.focus();
      return;
    }
    const button = (which: 'up' | 'down') =>
      document.querySelector<HTMLButtonElement>(
        `[data-track="${target.id}"][data-move="${which}"]`,
      );
    const wanted = button(target.which);
    const other = button(target.which === 'up' ? 'down' : 'up');
    (wanted && !wanted.disabled ? wanted : other)?.focus();
  }, [tracks]);

  async function addFiles(files: File[]) {
    const held = tracks.reduce((sum, track) => sum + track.size, 0);
    const intake = admit(files, { count: tracks.length, bytes: held });
    setIntakeNotes([...intake.refused, ...intake.warnings]);
    if (intake.accepted.length === 0) return;
    loadingController.current?.abort();
    const controller = new AbortController();
    loadingController.current = controller;
    let heldSamples = tracks.reduce((sum, track) => sum + samplesOf(track.audio), 0);
    const added: Held[] = [];
    const failed: Failure[] = [];
    const count = intake.accepted.length;
    for (const [index, file] of intake.accepted.entries()) {
      if (controller.signal.aborted || !mounted.current) break;
      setLoading({
        label: s.decodingFile(file.name, index + 1, count),
        fraction: index / count,
        controller,
      });
      try {
        const expectedSeconds = await probeDuration(file);
        controller.signal.throwIfAborted();
        const audio = await decodeAudio(file, { expectedSeconds, signal: controller.signal });
        controller.signal.throwIfAborted();
        const samples = samplesOf(audio);
        if (!fitsBudget(heldSamples, samples)) {
          throw new ToolError(s.overBudget(BUDGET_MINUTES), { detail: s.overBudgetDetail });
        }
        heldSamples += samples;
        added.push({
          id: nextId.current++,
          name: file.name,
          size: file.size,
          audio,
          settings: DEFAULT_SETTINGS,
        });
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) break;
        failed.push({ key: `${nextId.current++}`, name: file.name, error: trackError(error) });
      }
    }
    if (loadingController.current === controller) {
      loadingController.current = null;
      if (mounted.current) setLoading(null);
    }
    if (!mounted.current || controller.signal.aborted) return;
    if (failed.length > 0) setFailures((current) => [...current, ...failed]);
    if (added.length > 0) {
      setTracks((current) => [...current, ...added]);
      setAnnouncement(s.added(added.length));
    }
  }

  function loadSample() {
    loadingController.current?.abort();
    loadingController.current = null;
    setLoading(null);
    const [pad, chime] = sampleTracks();
    const names = [s.samplePad, s.sampleChime];
    setIntakeNotes([]);
    setFailures([]);
    setTracks(
      [pad, chime].map((track, index) => ({
        id: nextId.current++,
        name: names[index] ?? s.samplePad,
        size: 0,
        audio: track.audio,
        settings: track.settings,
      })),
    );
    setAnnouncement(s.added(2));
  }

  function update(id: number, patch: Partial<TrackSettings>) {
    setTracks((current) =>
      current.map((track) =>
        track.id === id ? { ...track, settings: { ...track.settings, ...patch } } : track,
      ),
    );
  }

  function shift(index: number, by: -1 | 1) {
    const track = tracks[index];
    if (!track) return;
    const next = move(tracks, index, by);
    setTracks(next);
    setAnnouncement(s.moved(track.name, index + by + 1, next.length));
    focusTarget.current = { id: track.id, which: by === -1 ? 'up' : 'down' };
  }

  function remove(index: number) {
    const track = tracks[index];
    if (!track) return;
    setTracks(tracks.filter((_, at) => at !== index));
    setAnnouncement(s.removed(track.name));
    focusTarget.current = 'list';
  }

  function clearAll() {
    loadingController.current?.abort();
    loadingController.current = null;
    setLoading(null);
    jobController.current?.abort();
    jobController.current = null;
    setJob(null);
    setTracks([]);
    setMixed(null);
    setMixError(null);
    setAnnouncement(s.cleared);
    focusTarget.current = 'list';
  }

  async function runMix() {
    jobController.current?.abort();
    const controller = new AbortController();
    jobController.current = controller;
    const heard = plan.layout?.tracks.filter((track) => track.heard).length ?? tracks.length;
    setJob({ label: s.mixing(1, heard), fraction: 0, controller });
    setMixError(null);
    const at = signature;
    try {
      const payload = tracks.map((track, index) => ({
        name: s.trackLabel(index + 1, track.name),
        audio: track.audio,
        settings: track.settings,
      }));
      const { wav, report } = await worker.run(
        (api) =>
          api.mix(
            payload,
            output,
            workerCallback((done: number, total: number) => {
              if (controller.signal.aborted || !mounted.current) return;
              setJob((current) =>
                current && current.controller === controller
                  ? {
                      ...current,
                      label: done < total ? s.mixing(done + 1, total) : s.writing,
                      fraction: done < total ? done / total : null,
                    }
                  : current,
              );
            }),
          ),
        controller.signal,
      );
      if (controller.signal.aborted || !mounted.current) return;
      setMixed({ blob: bytesToBlob(wav, 'audio/wav'), report, signature: at });
      setAnnouncement(
        s.done(report.heardTracks, formatTimecode(report.seconds), channelsLabel(report.channels)),
      );
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error) && mounted.current) setMixError(error);
    } finally {
      if (jobController.current === controller) {
        jobController.current = null;
        if (mounted.current) setJob(null);
      }
    }
  }

  const busy = loading !== null || job !== null;
  const layout = plan.layout;
  const report = mixed?.report;

  return (
    <ToolLayout>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <Card className="flex h-fit flex-col gap-4 p-4">
          <h2 className="label-caps text-ink-soft">{s.optionsTitle}</h2>
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Card>

        <div ref={column} className="flex min-w-0 flex-col gap-4">
          <Dropzone
            accept={runtime?.files?.accept ?? []}
            multiple
            onFiles={(files) => void addFiles(files)}
            title={s.dropTitle}
            hint={s.dropHint(MAX_TRACKS)}
            compact={tracks.length > 0}
            disabled={busy}
          />

          {intakeNotes.map((note) => (
            <Notice key={note} tone="warn" role="alert">
              {note}
            </Notice>
          ))}
          {failures.map((failure) => {
            const { message, detail } = describeError(failure.error);
            return (
              <Notice
                key={failure.key}
                tone="danger"
                role="alert"
                title={s.cannotAdd(failure.name)}
                actions={
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<X aria-hidden="true" className="size-4" />}
                    onClick={() =>
                      setFailures((current) => current.filter((item) => item.key !== failure.key))
                    }
                  >
                    {s.dismiss}
                  </Button>
                }
              >
                <p>{message}</p>
                {detail ? <p className="text-xs">{detail}</p> : null}
              </Notice>
            );
          })}

          {loading ? (
            <div className="flex flex-wrap items-center gap-3">
              <ProgressBar
                value={loading.fraction}
                label={loading.label}
                className="min-w-48 flex-1"
              />
              <Button size="sm" onClick={() => loading.controller.abort()}>
                {s.cancel}
              </Button>
            </div>
          ) : null}

          {tracks.length === 0 && !loading ? (
            <EmptyState
              icon={<AudioLines aria-hidden="true" />}
              title={s.emptyTitle}
              actions={
                <Button
                  icon={<Sparkles aria-hidden="true" className="size-4" />}
                  onClick={loadSample}
                >
                  {s.sample}
                </Button>
              }
            >
              {s.emptyText}
            </EmptyState>
          ) : null}

          {tracks.length > 0 ? (
            <section className="flex flex-col gap-3" aria-labelledby="audio-mixer-tracks">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="audio-mixer-tracks"
                  ref={listHeading}
                  tabIndex={-1}
                  className="text-sm font-medium text-ink"
                >
                  {s.tracksTitle(tracks.length)}
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Trash2 aria-hidden="true" className="size-4" />}
                  onClick={clearAll}
                  disabled={job !== null}
                >
                  {s.clearAll}
                </Button>
              </div>
              <ol className="flex flex-col gap-3">
                {tracks.map((track, index) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    position={index + 1}
                    count={tracks.length}
                    label={labels[index] ?? track.name}
                    heard={layout?.tracks[index]?.heard ?? true}
                    disabled={job !== null}
                    onChange={(patch) => update(track.id, patch)}
                    onMove={(by) => shift(index, by)}
                    onRemove={() => remove(index)}
                  />
                ))}
              </ol>
            </section>
          ) : null}

          {plan.error ? <ErrorNotice error={plan.error} /> : null}

          {layout ? (
            <Pane title={s.timelineTitle}>
              <div className="flex flex-col gap-3">
                <Timeline layout={layout} />
                {layout.tracks.flatMap((placement) => [
                  placement.heard && placement.fadeInClamped ? (
                    <Notice key={`${placement.index}-in`} tone="info">
                      {s.fadeInClamped(placement.name)}
                    </Notice>
                  ) : null,
                  placement.heard && placement.fadeOutClamped ? (
                    <Notice key={`${placement.index}-out`} tone="info">
                      {s.fadeOutClamped(placement.name)}
                    </Notice>
                  ) : null,
                ])}
                <p className="text-sm text-ink-soft">
                  {s.willMake(
                    formatBytes(wavBytes(layout, values.bitDepth)),
                    formatTimecode(layout.frames / layout.sampleRate),
                    channelsLabel(layout.channels),
                    rateLabel(layout.sampleRate),
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" onClick={() => void runMix()} disabled={busy}>
                    {s.mix}
                  </Button>
                  {job ? (
                    <>
                      <ProgressBar
                        value={job.fraction}
                        label={job.label}
                        className="min-w-48 flex-1"
                      />
                      <Button size="sm" onClick={() => job.controller.abort()}>
                        {s.cancel}
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </Pane>
          ) : null}

          {mixError ? <ErrorNotice error={mixError} /> : null}

          {mixed && report ? (
            <Pane
              title={s.resultTitle}
              actions={
                <DownloadButton
                  filename={OUTPUT_NAME}
                  content={mixed.blob}
                  label={s.download(OUTPUT_NAME)}
                  variant="primary"
                />
              }
            >
              <div className="flex flex-col gap-3">
                {mixed.signature !== signature ? <Notice tone="warn">{s.outdated}</Notice> : null}
                <p className="text-sm text-ink">
                  {s.done(
                    report.heardTracks,
                    formatTimecode(report.seconds),
                    channelsLabel(report.channels),
                  )}{' '}
                  {s.fileFacts(formatBytes(mixed.blob.size), rateLabel(report.sampleRate))}{' '}
                  {report.peak > 0 ? s.peakIs(decibels(gainToDb(report.peak))) : s.silentMix}
                </p>
                {report.loweredDb > 0 ? (
                  <Notice tone="info">{s.lowered(decibels(report.loweredDb))}</Notice>
                ) : null}
                {report.clippedSamples > 0 ? (
                  <Notice tone="warn">
                    {values.bitDepth === '32f'
                      ? s.clippedFloat(formatNumber(report.clippedSamples))
                      : s.clipped(formatNumber(report.clippedSamples))}
                  </Notice>
                ) : null}
                {previewUrl ? (
                  <audio controls src={previewUrl} aria-label={s.previewLabel} className="w-full" />
                ) : null}
              </div>
            </Pane>
          ) : null}
        </div>
      </div>
    </ToolLayout>
  );
}

function TrackCard({
  track,
  position,
  count,
  label,
  heard,
  disabled,
  onChange,
  onMove,
  onRemove,
}: {
  track: Held;
  position: number;
  count: number;
  label: string;
  heard: boolean;
  disabled: boolean;
  onChange: (patch: Partial<TrackSettings>) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const { audio, settings } = track;
  return (
    <li>
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-medium break-words text-ink">
              {s.trackHeading(position, track.name)}
            </h3>
            <p className="text-xs text-ink-soft tabular">
              {s.trackFacts(
                formatTimecode(frameCount(audio) / audio.sampleRate),
                channelsLabel(audio.channels.length),
                rateLabel(audio.sampleRate),
              )}
            </p>
            {heard ? null : <Badge className="mt-1">{s.notHeard}</Badge>}
          </div>
          <div className="flex gap-1">
            <IconButton
              label={s.moveUp(label)}
              icon={<ArrowUp aria-hidden="true" className="size-4" />}
              data-track={track.id}
              data-move="up"
              disabled={disabled || position === 1}
              onClick={() => onMove(-1)}
            />
            <IconButton
              label={s.moveDown(label)}
              icon={<ArrowDown aria-hidden="true" className="size-4" />}
              data-track={track.id}
              data-move="down"
              disabled={disabled || position === count}
              onClick={() => onMove(1)}
            />
            <IconButton
              label={s.remove(label)}
              icon={<Trash2 aria-hidden="true" className="size-4" />}
              disabled={disabled}
              onClick={onRemove}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberInput
            label={s.offsetOf(position)}
            value={settings.offset}
            onChange={(offset) => onChange({ offset })}
            min={-MAX_OFFSET_SECONDS}
            max={MAX_OFFSET_SECONDS}
            step={0.1}
            unit={s.secondsUnit}
            hint={s.offsetHelp}
            disabled={disabled}
          />
          <NumberInput
            label={s.gainOf(position)}
            value={settings.gainDb}
            onChange={(gainDb) => onChange({ gainDb })}
            min={MIN_GAIN_DB}
            max={MAX_GAIN_DB}
            step={0.5}
            unit={s.dbUnit}
            hint={s.gainHelp}
            disabled={disabled}
          />
          <NumberInput
            label={s.fadeInOf(position)}
            value={settings.fadeIn}
            onChange={(fadeIn) => onChange({ fadeIn })}
            min={0}
            max={MAX_FADE_SECONDS}
            step={0.1}
            unit={s.secondsUnit}
            disabled={disabled}
          />
          <NumberInput
            label={s.fadeOutOf(position)}
            value={settings.fadeOut}
            onChange={(fadeOut) => onChange({ fadeOut })}
            min={0}
            max={MAX_FADE_SECONDS}
            step={0.1}
            unit={s.secondsUnit}
            disabled={disabled}
          />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Toggle
            label={s.muteOf(position)}
            checked={settings.mute}
            onChange={(mute) => onChange({ mute })}
            disabled={disabled}
          />
          <Toggle
            label={s.soloOf(position)}
            checked={settings.solo}
            onChange={(solo) => onChange({ solo })}
            disabled={disabled}
          />
        </div>
      </Card>
    </li>
  );
}

function Timeline({ layout }: { layout: MixLayout }) {
  const total = Math.max(1, layout.frames);
  const at = (frames: number) => formatTimecode(frames / layout.sampleRate);
  return (
    <ol className="flex flex-col gap-2" aria-label={s.timelineTitle}>
      {layout.tracks.map((placement) => (
        <li key={placement.index} className="flex flex-col gap-1">
          <span className="text-xs text-ink-soft tabular">
            {placement.heard
              ? s.timelineRow(placement.index + 1, at(placement.start), at(placement.end))
              : s.timelineMuted(placement.index + 1)}
          </span>
          <div aria-hidden="true" className="relative h-3 rounded-sm bg-sunken">
            {placement.heard ? (
              <div
                className="absolute inset-y-0 rounded-sm bg-accent"
                style={{
                  left: `${(placement.start / total) * 100}%`,
                  width: `${Math.max(0.5, ((placement.end - placement.start) / total) * 100)}%`,
                }}
              />
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
