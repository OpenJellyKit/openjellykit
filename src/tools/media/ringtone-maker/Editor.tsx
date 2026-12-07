'use client';

import { BellRing, Play, Square, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Peaks } from '@/engines/audio-analysis';
import {
  applyOps,
  decodeAudio,
  durationOf,
  probeDuration,
  renderInWorker,
  type AudioData,
} from '@/engines/audio-buffer';
import { cx } from '@/lib/cx';
import { isAbortError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import {
  Button,
  buttonClass,
  ErrorNotice,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  Segmented,
  Select,
  Slider,
  Spinner,
  TextInput,
  Toggle,
  ToolLayout,
  useRunShortcut,
  useToolFileTarget,
  useToolRuntime,
  type FieldState,
} from '@/ui';
import {
  clampSelection,
  clockText,
  cutClip,
  describeTrack,
  endProblem,
  estimateBytes,
  fadeEnvelope,
  fieldTime,
  finishingOps,
  LENGTH_CHOICES,
  lengthNote,
  lengthOf,
  lengthText,
  matchingLength,
  MIME,
  moveEnd,
  moveStart,
  mp3Kbps,
  normalizeGain,
  outputName,
  readTime,
  selectionPeak,
  startingSelection,
  startProblem,
  trackPeaks,
  withLength,
  type Selection,
} from './logic';
import { FADE_RANGE, fields } from './options';
import { playSelection, type Preview } from './player';
import { s } from './strings';
import { Waveform } from './Waveform';

/*
 * The trimmer: everything the tool does once it has a track. The page loads
 * this file, and with it the decoder, the waveform and the player, when the
 * first track is asked for, so the page itself opens light. A track is
 * decoded once, the selection is marked on its waveform, and the ringtone is
 * cut from the decoded samples when asked for.
 */

/** Peaks kept for a track: enough for the widest stage, reduced to the bars each width shows. */
const PEAK_BUCKETS = 1600;

export type Track = {
  /** Counts the tracks opened, so two of the same name are still told apart. */
  id: number;
  audio: AudioData;
  name: string;
  /** What the limits in meta.ts say about a file that is taken but large. */
  warning: string | null;
};

export type EditorProps = {
  track: Track;
  /** The options, kept by the page so that they outlast a change of track. */
  options: FieldState<typeof fields>;
  /** The file kinds the tool takes: a file dropped or pasted on the page replaces the track. */
  accept: readonly string[];
  /** What is being opened to replace this track, in words; null when nothing is. */
  loading: string | null;
  /** Why the file meant to replace this track could not be opened. */
  loadError: unknown;
  onOpen: (file: File | undefined) => void;
  onRemove: () => void;
};

type Result = { name: string; blob: Blob; seconds: number; kind: string };
type Progress = { fraction: number | null; label: string };

const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A file, or the soundtrack of a video, decoded to samples. Throws the engine's ToolErrors. */
export async function openFile(file: File, signal: AbortSignal): Promise<AudioData> {
  const expectedSeconds = await probeDuration(file);
  signal.throwIfAborted();
  return decodeAudio(file, { expectedSeconds, signal });
}

/** The sample tune, worked out here: there is no file to fetch. */
export async function openSample(): Promise<AudioData> {
  const { makeSample } = await import('./sample');
  // The words that say so are painted before the tune is worked out.
  await nextTurn();
  return makeSample();
}

/**
 * The trimmer for one track. It is given a new `key` with every track, so each one starts from
 * its own first 30 seconds with nothing left over from the track before. The fades, the format
 * and the other options are the page's, and stay as they were set.
 */
export function Editor({
  track,
  options,
  accept,
  loading,
  loadError,
  onOpen,
  onRemove,
}: EditorProps) {
  const { values, set } = options;
  const runtime = useToolRuntime();
  const duration = durationOf(track.audio);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [selection, setSelection] = useState<Selection>(() => startingSelection(duration));
  const [error, setError] = useState<unknown>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [silent, setSilent] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  // What the last run was made from: a result made from something else is marked as such.
  const [ranWith, setRanWith] = useState<string | null>(null);
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const [said, setSaid] = useState('');

  const job = useRef<AbortController | null>(null);
  const playing = useRef<Preview | null>(null);
  const loopRef = useRef(values.loop);
  const runButton = useRef<HTMLButtonElement>(null);
  const hadBar = useRef(false);

  useEffect(() => {
    loopRef.current = values.loop;
  }, [values.loop]);

  function stopPreview() {
    const current = playing.current;
    playing.current = null;
    current?.stop();
    setPreview(null);
    setSilent(false);
  }

  useEffect(
    () => () => {
      job.current?.abort();
      playing.current?.stop();
      playing.current = null;
    },
    [],
  );

  // The waveform is worked out after the track is on the page, a stretch at a time.
  useEffect(() => {
    const controller = new AbortController();
    trackPeaks(track.audio, PEAK_BUCKETS, nextTurn, controller.signal).then(
      (made) => {
        if (!controller.signal.aborted) setPeaks(made);
      },
      (caught: unknown) => {
        if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
      },
    );
    return () => controller.abort();
  }, [track]);

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  // With a track open there is no drop area on the page, and a dropped or pasted file still has
  // to land somewhere: it replaces the track.
  useToolFileTarget({
    accept,
    multiple: false,
    paused: progress !== null,
    receive: ([file]) => onOpen(file),
  });

  const length = lengthOf(selection);
  const { fadeIn, fadeOut } = values;
  const envelope = useMemo(
    () => fadeEnvelope(length, { fadeIn, fadeOut }),
    [length, fadeIn, fadeOut],
  );
  const runKey = [
    track.id,
    selection.start,
    selection.end,
    fadeIn,
    fadeOut,
    Number(values.normalize),
    values.format,
    values.format === 'mp3' ? values.bitrate : '',
  ].join(' ');

  function changeSelection(next: Selection) {
    // What is heard would no longer be what is marked.
    stopPreview();
    setSelection(clampSelection(next, duration));
  }

  function setOption<K extends 'fadeIn' | 'fadeOut' | 'normalize'>(
    key: K,
    value: (typeof values)[K],
  ) {
    stopPreview();
    set(key, value);
  }

  function play() {
    stopPreview();
    setPreviewError(null);
    try {
      const gain = values.normalize ? normalizeGain(selectionPeak(track.audio, selection)) : 1;
      const started: Preview = playSelection(track.audio, {
        start: selection.start,
        end: selection.end,
        gain,
        envelope,
        loop: () => loopRef.current,
        onEnd: () => {
          if (playing.current !== started) return;
          playing.current = null;
          setPreview(null);
          setSilent(false);
          setSaid(s.stopped);
        },
        onSilence: (quiet) => {
          if (playing.current === started) setSilent(quiet);
        },
      });
      playing.current = started;
      setPreview(started);
      setSaid(s.playing);
    } catch (caught) {
      setPreviewError(caught);
    }
  }

  async function run() {
    stopPreview();
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const mine = (state: Progress) => {
      if (job.current === controller && !signal.aborted) setProgress(state);
    };
    setError(null);
    setResult(null);
    setRanWith(runKey);
    setProgress({ fraction: null, label: s.cutting });
    const { format } = values;
    const name = outputName(track.name, format);
    try {
      // The words above are painted before the samples are copied.
      await nextTurn();
      signal.throwIfAborted();
      const clip = cutClip(track.audio, selection);
      const seconds = durationOf(clip);
      const ops = finishingOps(values);
      let bytes: Uint8Array;
      let kind: string;
      if (format === 'wav') {
        mine({ fraction: null, label: s.writingWav });
        ({ wav: bytes } = await renderInWorker(clip, ops, { bitDepth: '16' }, signal));
        kind = s.wavKind;
      } else {
        mine({ fraction: null, label: s.finishing });
        await nextTurn();
        const { audio } = applyOps(clip, ops);
        signal.throwIfAborted();
        mine({ fraction: null, label: s.loadingEncoder });
        const { encodeMp3 } = await import('@/lib/vendor/mp3');
        signal.throwIfAborted();
        const bitrateKbps = Number(values.bitrate);
        mine({ fraction: 0, label: s.encoding });
        bytes = await encodeMp3({
          channels: audio.channels,
          sampleRate: audio.sampleRate,
          bitrateKbps,
          signal,
          onProgress: (fraction) => mine({ fraction, label: s.encoding }),
        });
        // Said as it was made: a low sample rate holds a lower bitrate than the one chosen.
        kind = s.mp3Kind(mp3Kbps(audio.sampleRate, bitrateKbps));
      }
      signal.throwIfAborted();
      setResult({ name, blob: bytesToBlob(bytes, MIME[format]), seconds, kind });
      setSaid(s.announceReady(name));
    } catch (caught) {
      if (!signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setProgress(null);
      }
    }
  }

  const running = progress !== null;
  const outputs = useMemo(
    () => (result ? [{ name: result.name, blob: result.blob }] : []),
    [result],
  );
  const showBar = running || result !== null;
  const stale = ranWith !== null && ranWith !== runKey;
  const runKeys = useRunShortcut(
    !running
      ? () => {
          setStartedWithFocus(false);
          void run();
        }
      : undefined,
  );
  // When the bar goes away with nothing to save (cancelled, failed), a keyboard that was on it
  // is put on the run button.
  useEffect(() => {
    const had = hadBar.current;
    hadBar.current = showBar;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (had && !showBar && lost) runButton.current?.focus();
  }, [showBar]);

  const note = lengthNote(selection);
  const chosenLength = matchingLength(selection);
  const estimate = estimateBytes(length, values.format, {
    bitrateKbps: Number(values.bitrate),
    sampleRate: track.audio.sampleRate,
    channels: track.audio.channels.length,
  });

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:grid-rows-[auto_1fr] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
        {/* A dropped or pasted file is on its way in; the track on the stage stays until it is. */}
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
            <Spinner />
            {loading}
          </p>
        ) : null}
        {loadError ? <ErrorNotice error={loadError} /> : null}
        {track.warning ? (
          <Notice tone="warn" role="status" title={s.warningTitle}>
            {track.warning}
          </Notice>
        ) : null}
        <Pane
          title={s.trimPane}
          flush
          actions={
            <IconButton label={s.removeAudio} icon={<X aria-hidden="true" />} onClick={onRemove} />
          }
          footer={
            <>
              <span className="min-w-0 truncate">{track.name}</span>
              <span>{describeTrack(track.audio)}</span>
            </>
          }
        >
          <Waveform
            name={track.name}
            peaks={peaks}
            duration={duration}
            selection={selection}
            envelope={envelope}
            onChange={changeSelection}
            position={preview ? preview.position : null}
          />

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {preview ? (
                <Button icon={<Square aria-hidden="true" />} onClick={stopPreview}>
                  {s.stop}
                </Button>
              ) : (
                <Button icon={<Play aria-hidden="true" />} onClick={play}>
                  {s.play}
                </Button>
              )}
              <Toggle
                label={fields.loop.label}
                checked={values.loop}
                onChange={(next) => set('loop', next)}
              />
            </div>
            <p className="flex items-baseline gap-2.5">
              <span className="label-caps">{s.selected}</span>
              <span
                data-selected-length=""
                className="font-mono text-xl font-medium text-ink tabular"
              >
                {clockText(length)}
              </span>
            </p>
          </div>

          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 border-t border-line px-4 py-4 sm:grid-cols-[minmax(0,9rem)_minmax(0,9rem)_minmax(0,1fr)]">
            <TimeField
              label={s.start}
              value={selection.start}
              problem={(time) => startProblem(time, selection, duration)}
              onCommit={(time) => changeSelection(moveStart(selection, time, duration))}
            />
            <TimeField
              label={s.end}
              value={selection.end}
              problem={(time) => endProblem(time, selection, duration)}
              onCommit={(time) => changeSelection(moveEnd(selection, time, duration))}
            />
            <div className="col-span-2 flex min-w-0 flex-col gap-1.5 sm:col-span-1">
              <p id="ringtone-length" className="text-[13px] font-medium text-ink">
                {s.lengthGroup}
              </p>
              <div
                role="group"
                aria-labelledby="ringtone-length"
                className="flex flex-wrap gap-1.5"
              >
                {LENGTH_CHOICES.map((seconds) => {
                  const active = chosenLength === seconds;
                  return (
                    <button
                      key={seconds}
                      type="button"
                      aria-pressed={active}
                      aria-label={s.lengthChoiceLabel(seconds)}
                      onClick={() => changeSelection(withLength(selection, seconds, duration))}
                      className={buttonClass(
                        'secondary',
                        'md',
                        cx(
                          'min-w-14 font-mono tabular',
                          active && 'border-accent-line! bg-accent-soft! text-accent-text!',
                        ),
                      )}
                    >
                      {s.lengthChoice(seconds)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p className="border-t border-line px-4 py-2.5 text-xs text-ink-faint">
            {s.handleHelp} <span className="touch:hidden">{s.keysHelp}</span>
          </p>
        </Pane>

        {note ? (
          <Notice tone="info" role="status">
            {note}
          </Notice>
        ) : null}
        {silent ? (
          <Notice tone="warn" role="status">
            {s.noOutput}
          </Notice>
        ) : null}
        {previewError ? <ErrorNotice error={previewError} /> : null}
      </div>

      <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:grid-cols-1">
        <Pane title={s.finishPane}>
          <div className="flex flex-col gap-4">
            <Slider
              label={fields.fadeIn.label}
              value={values.fadeIn}
              {...FADE_RANGE}
              unit={fields.fadeIn.unit}
              onChange={(next) => setOption('fadeIn', next)}
            />
            <Slider
              label={fields.fadeOut.label}
              value={values.fadeOut}
              {...FADE_RANGE}
              unit={fields.fadeOut.unit}
              onChange={(next) => setOption('fadeOut', next)}
            />
            <Toggle
              label={fields.normalize.label}
              checked={values.normalize}
              hint={fields.normalize.help}
              onChange={(next) => setOption('normalize', next)}
            />
          </div>
        </Pane>

        <Pane title={s.savePane}>
          <div className="flex flex-col gap-4">
            <Segmented
              label={fields.format.label}
              value={values.format}
              options={fields.format.options}
              onChange={(next) => set('format', next)}
            />
            {values.format === 'mp3' ? (
              <Select
                label={fields.bitrate.label}
                value={values.bitrate}
                options={fields.bitrate.options}
                onChange={(next) => set('bitrate', next)}
              />
            ) : null}
            <p className="text-xs text-ink-faint">
              {values.format === 'mp3' ? s.mp3Help : s.wavHelp}
            </p>
            <p className="font-mono text-[13px] text-ink-soft tabular">
              {s.estimate(formatBytes(estimate), lengthText(length))}
            </p>
          </div>
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2">
        {showBar ? (
          <LazyResultBar
            region
            label={s.resultLabel}
            status={running ? 'working' : stale ? 'stale' : 'done'}
            headline={s.ready}
            detail={result ? s.readyDetail(lengthText(result.seconds), result.kind) : undefined}
            outputs={outputs}
            progress={progress?.fraction ?? null}
            progressLabel={progress?.label}
            onCancel={cancel}
            onRunAgain={!running ? () => void run() : undefined}
            runAgainLabel={s.makeAgain}
            runShortcut={runKeys}
            staleNote={s.staleNote}
            takeFocus={startedWithFocus}
            next={runtime?.next}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              ref={runButton}
              variant="primary"
              size="lg"
              icon={<BellRing aria-hidden="true" />}
              disabled={running}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              title={runKeys ? s.withShortcut(s.make, runKeys) : undefined}
              onClick={(event) => {
                // The button gives way to the bar: if the keyboard was on it, Cancel takes it over.
                setStartedWithFocus(document.activeElement === event.currentTarget);
                void run();
              }}
            >
              {s.make}
            </Button>
          </div>
        )}
        {error ? <ErrorNotice error={error} /> : null}
      </div>

      <p role="status" className="sr-only">
        {said}
      </p>
    </ToolLayout>
  );
}

/**
 * A time that is typed. What is typed is kept while it is edited and read on Enter or on leaving
 * the field; a time that cannot be used stays in the field with the reason under it.
 */
function TimeField({
  label,
  value,
  problem,
  onCommit,
}: {
  label: string;
  value: number;
  problem: (time: number) => string | null;
  onCommit: (time: number) => void;
}) {
  const [draft, setDraft] = useState<{ text: string; from: number; error?: string } | null>(null);
  // A draft belongs to the value it was typed over: a drag on the stage drops it.
  const current = draft && draft.from === value ? draft : null;

  function commit() {
    if (!current) return;
    let time: number;
    try {
      time = readTime(current.text);
    } catch (caught) {
      setDraft({ ...current, error: caught instanceof Error ? caught.message : String(caught) });
      return;
    }
    const refusal = problem(time);
    if (refusal) {
      setDraft({ ...current, error: refusal });
      return;
    }
    setDraft(null);
    onCommit(time);
  }

  return (
    <TextInput
      label={label}
      value={current ? current.text : fieldTime(value)}
      mono
      inputMode="text"
      autoComplete="off"
      hint={s.timeHint}
      error={current?.error}
      onChange={(text) => setDraft({ text, from: value })}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape' && current) {
          setDraft(null);
        }
      }}
    />
  );
}
