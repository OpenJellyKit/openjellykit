'use client';

import { useEffect, useRef, useState } from 'react';
import { contextClock, type AudioClock } from '@/engines/tone-synth';
import { cx } from '@/lib/cx';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatDuration } from '@/lib/format';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
  type FieldsFormProps,
} from '@/ui';
import type { ClickWorkerApi } from './click.worker';
import {
  changeSignature,
  changeTempo,
  checkBpm,
  checkTrack,
  clickWave,
  dueClicks,
  parseSignature,
  startCursor,
  tapTempo,
  trackName,
  trackSeconds,
  type Click,
  type Cursor,
} from './logic';
import { fields, fileFields, playFields } from './options';
import { s } from './strings';

const worker = createWorkerClient<ClickWorkerApi>(
  () => new Worker(new URL('./click.worker.ts', import.meta.url), { type: 'module' }),
);

/** How often the scheduler wakes, and how far ahead of the audio clock it books clicks. */
const TICK_MS = 25;
const LOOKAHEAD_SECONDS = 0.12;
/** Background tabs wake timers about once a second, so book further ahead there. */
const HIDDEN_LOOKAHEAD_SECONDS = 1.5;
const START_DELAY_SECONDS = 0.1;

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

type Engine = {
  context: AudioContext;
  /** The audio clock, or real time while the device gives no audio output. */
  clock: AudioClock;
  master: GainNode;
  normal: AudioBuffer;
  strong: AudioBuffer;
  cursor: Cursor;
  bpm: number;
  beats: number;
  accent: boolean;
  /** Booked clicks not yet shown, for the beat display. Their times are on `clock`. */
  queue: Click[];
  timer: ReturnType<typeof setInterval>;
  frame: number;
};

function toBuffer(context: AudioContext, wave: Float32Array): AudioBuffer {
  const buffer = context.createBuffer(1, wave.length, context.sampleRate);
  buffer.getChannelData(0).set(wave);
  return buffer;
}

function book(engine: Engine) {
  const { context, clock } = engine;
  const ahead =
    typeof document !== 'undefined' && document.hidden
      ? HIDDEN_LOOKAHEAD_SECONDS
      : LOOKAHEAD_SECONDS;
  const due = dueClicks(
    engine.cursor,
    engine.bpm,
    engine.beats,
    engine.accent,
    clock.now() + ahead,
  );
  engine.cursor = due.cursor;
  for (const click of due.clicks) {
    // A stalled context would keep every click it is given and play none: only the display needs them.
    if (!clock.stalled) {
      const source = context.createBufferSource();
      source.buffer = click.accent ? engine.strong : engine.normal;
      source.connect(engine.master);
      // A click booked late (the tab was asleep) still plays, as soon as it can.
      source.start(Math.max(clock.toAudio(click.time), context.currentTime));
    }
    engine.queue.push(click);
  }
}

export default function Metronome() {
  const { values, set } = useFieldValues(fields);
  const engine = useRef<Engine | null>(null);
  const taps = useRef<number[]>([]);
  const busyRef = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<number | null>(null);
  const [silent, setSilent] = useState(false);
  const [message, setMessage] = useState<string>(s.idle);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<AbortController | null>(null);
  const [made, setMade] = useState<{
    blob: Blob;
    name: string;
    seconds: number;
    key: string;
  } | null>(null);

  const signature = parseSignature(values.signature);
  let bpmProblem: unknown = null;
  try {
    checkBpm(values.bpm);
  } catch (problem) {
    bpmProblem = problem;
  }
  const fileKey = [
    values.bpm,
    values.signature,
    values.accent,
    values.volume,
    values.bars,
    values.sampleRate,
  ].join('|');
  const file = made?.key === fileKey ? made : null;

  function stop() {
    const current = engine.current;
    engine.current = null;
    if (current) {
      clearInterval(current.timer);
      cancelAnimationFrame(current.frame);
      void current.context.close().catch(() => undefined);
    }
    setRunning(false);
    setSilent(false);
    setBeat(null);
    setMessage(s.stopped);
  }

  function start() {
    if (engine.current) return;
    setError(null);
    if (bpmProblem) return;
    const Context = audioContextClass();
    if (!Context) {
      setError(new ToolError(s.noAudio));
      return;
    }
    // Created inside the click: browsers only let a page start sound after a gesture.
    let context: AudioContext;
    try {
      context = new Context();
    } catch (cause) {
      setError(new ToolError(s.noAudio, { cause }));
      return;
    }
    let next: Engine;
    let clock: AudioClock;
    try {
      void Promise.resolve(context.resume()).catch(() => undefined);
      const master = context.createGain();
      master.gain.value = values.volume / 100;
      master.connect(context.destination);
      // With no audio output the context's clock may never move; the beat then keeps real time.
      clock = contextClock(context, setSilent);
      next = {
        context,
        clock,
        master,
        normal: toBuffer(context, clickWave(context.sampleRate, false)),
        strong: toBuffer(context, clickWave(context.sampleRate, true)),
        cursor: startCursor(clock.now() + START_DELAY_SECONDS),
        bpm: values.bpm,
        beats: signature.beats,
        accent: values.accent,
        queue: [],
        timer: setInterval(() => {
          if (engine.current === next) book(next);
        }, TICK_MS),
        frame: 0,
      };
    } catch (cause) {
      void Promise.resolve(context.close()).catch(() => undefined);
      setError(new ToolError(s.noAudio, { cause }));
      return;
    }
    const draw = () => {
      if (engine.current !== next) return;
      const now = clock.now();
      let heard: Click | undefined;
      while (next.queue.length > 0 && (next.queue[0]?.time ?? Infinity) <= now) {
        heard = next.queue.shift();
      }
      if (heard) setBeat(heard.beatInBar);
      next.frame = requestAnimationFrame(draw);
    };
    engine.current = next;
    book(next);
    next.frame = requestAnimationFrame(draw);
    setSilent(false);
    setRunning(true);
  }

  // Changes apply from the next beat not yet booked, so the pulse never stumbles.
  const { bpm, accent, volume } = values;
  const beats = signature.beats;
  useEffect(() => {
    const current = engine.current;
    if (!current || current.bpm === bpm) return;
    try {
      checkBpm(bpm);
    } catch {
      return;
    }
    current.cursor = changeTempo(current.cursor, current.bpm);
    current.bpm = bpm;
  }, [bpm]);

  useEffect(() => {
    const current = engine.current;
    if (!current || current.beats === beats) return;
    current.cursor = changeSignature(current.cursor);
    current.beats = beats;
  }, [beats]);

  useEffect(() => {
    if (engine.current) engine.current.accent = accent;
  }, [accent]);

  useEffect(() => {
    const current = engine.current;
    if (!current) return;
    const now = current.context.currentTime;
    current.master.gain.cancelScheduledValues(now);
    current.master.gain.setTargetAtTime(volume / 100, now, 0.02);
  }, [volume]);

  useEffect(
    () => () => {
      busyRef.current?.abort();
      busyRef.current = null;
      const current = engine.current;
      engine.current = null;
      if (current) {
        clearInterval(current.timer);
        cancelAnimationFrame(current.frame);
        void current.context.close().catch(() => undefined);
      }
    },
    [],
  );

  function tap() {
    const result = tapTempo(taps.current, performance.now());
    taps.current = result.taps;
    if (result.bpm !== null) {
      set('bpm', result.bpm);
      setMessage(s.tapped(result.bpm));
    }
  }

  async function makeFile() {
    setError(null);
    setMade(null);
    const request = {
      bpm: values.bpm,
      signature: values.signature,
      accent: values.accent,
      bars: values.bars,
      sampleRate: Number(values.sampleRate),
      volume: values.volume,
    };
    try {
      checkTrack(request);
    } catch (problem) {
      setError(problem);
      return;
    }
    busyRef.current?.abort();
    const controller = new AbortController();
    busyRef.current = controller;
    setBusy(controller);
    try {
      const wav = await worker.run((api) => api.wav(request), controller.signal);
      if (controller.signal.aborted) return;
      setMade({
        blob: new Blob([wav as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }),
        name: trackName(request.bpm, request.signature),
        seconds: trackSeconds(request.bpm, signature.beats, request.bars),
        key: fileKey,
      });
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem);
    } finally {
      if (busyRef.current === controller) {
        busyRef.current = null;
        setBusy(null);
      }
    }
  }

  const status = file
    ? s.fileReady(file.name, formatDuration(file.seconds), formatBytes(file.blob.size))
    : running
      ? silent
        ? s.silent(values.bpm, signature.label)
        : s.playing(values.bpm, signature.label)
      : message;

  return (
    <ToolLayout>
      <Pane title={s.controls}>
        <div className="flex flex-col gap-5">
          <div
            className="flex flex-wrap gap-2"
            role="img"
            aria-label={beat === null ? s.beats : s.beatOf(beat + 1, signature.beats)}
          >
            {Array.from({ length: signature.beats }, (_, index) => (
              <span
                key={index}
                aria-hidden="true"
                className={cx(
                  'flex size-10 items-center justify-center rounded-full border font-mono text-sm tabular transition-colors duration-75',
                  beat === index
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-line bg-sunken text-ink-soft',
                  index === 0 && values.accent && signature.beats > 1 && 'font-bold',
                )}
              >
                {index + 1}
              </span>
            ))}
          </div>
          <FieldsForm
            fields={playFields}
            values={values}
            onChange={set as FieldsFormProps<typeof playFields>['onChange']}
            layout="grid"
          />
          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <Button variant="primary" size="lg" onClick={stop}>
                {s.stop}
              </Button>
            ) : (
              <Button variant="primary" size="lg" onClick={start} disabled={Boolean(bpmProblem)}>
                {s.start}
              </Button>
            )}
            <Button size="lg" onClick={tap}>
              {s.tap}
            </Button>
          </div>
          <p className="text-sm text-ink-soft">{s.tapHelp}</p>
          {bpmProblem ? <ErrorNotice error={bpmProblem} /> : null}
        </div>
      </Pane>
      <Pane title={s.fileTitle}>
        <div className="flex flex-col gap-4">
          <FieldsForm
            fields={fileFields}
            values={values}
            onChange={set as FieldsFormProps<typeof fileFields>['onChange']}
            layout="grid"
          />
          <div className="flex flex-wrap items-center gap-2">
            {busy ? (
              <Button size="md" onClick={() => busy.abort()}>
                {s.cancel}
              </Button>
            ) : (
              <Button size="md" onClick={() => void makeFile()}>
                {s.makeFile}
              </Button>
            )}
            {file ? (
              <DownloadButton
                filename={file.name}
                content={file.blob}
                label={s.downloadName(file.name)}
                size="md"
              />
            ) : null}
          </div>
          {busy ? <ProgressBar label={s.preparing} /> : null}
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      </Pane>
      <Notice role="status">{status}</Notice>
    </ToolLayout>
  );
}
