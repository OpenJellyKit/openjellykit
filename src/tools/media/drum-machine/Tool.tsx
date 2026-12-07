'use client';

import { useEffect, useRef, useState } from 'react';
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
import {
  INSTRUMENTS,
  PAN,
  PRESETS,
  STEPS,
  barSeconds,
  checkRequest,
  checkTempo,
  emptyPattern,
  fileName,
  liveTempo,
  presetPattern,
  rebaseBar,
  stepTime,
  synthesizeKit,
  type Instrument,
  type Kit,
  type Pattern,
  type RenderRequest,
  type Tempo,
} from './logic';
import { fields, fileFields, playFields } from './options';
import type { RenderWorkerApi } from './render.worker';
import { s } from './strings';

const worker = createWorkerClient<RenderWorkerApi>(
  () => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }),
);

/** How often the scheduler wakes, and how far ahead of the audio clock it books hits. */
const TICK_MS = 25;
const LOOKAHEAD_SECONDS = 0.12;
/** Background tabs wake timers about once a second, so book further ahead there. */
const HIDDEN_LOOKAHEAD_SECONDS = 1.5;
const START_DELAY_SECONDS = 0.08;
const CHOKE_SECONDS = 0.004;

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

type Output = {
  context: AudioContext;
  master: GainNode;
  kit: Kit;
  buffers: Record<Instrument, AudioBuffer>;
  /** The open hat still ringing, so a closed hat can cut it off. */
  openHat: GainNode | null;
};

type Clock = {
  /** Index of the next step to book, 0 to 15. */
  step: number;
  /** Audio-clock time of the start of the bar that step belongs to. */
  barStart: number;
  /** The tempo the booked steps were timed with. */
  tempo: Tempo;
  /** Steps booked and not yet heard, for the playhead. */
  queue: { time: number; step: number }[];
  timer: ReturnType<typeof setInterval>;
  frame: number;
};

const NAMES: Record<Instrument, () => string> = {
  kick: () => s.kick,
  snare: () => s.snare,
  clap: () => s.clap,
  closedHat: () => s.closedHat,
  openHat: () => s.openHat,
  lowTom: () => s.lowTom,
  highTom: () => s.highTom,
  rim: () => s.rim,
};

const PRESET_NAMES: Record<(typeof PRESETS)[number], () => string> = {
  rock: () => s.rock,
  house: () => s.house,
  breakbeat: () => s.breakbeat,
  halftime: () => s.halftime,
};

function buffersFor(context: AudioContext, kit: Kit): Record<Instrument, AudioBuffer> {
  const hits = synthesizeKit(kit, context.sampleRate);
  const out = {} as Record<Instrument, AudioBuffer>;
  for (const instrument of INSTRUMENTS) {
    const samples = hits[instrument];
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    out[instrument] = buffer;
  }
  return out;
}

/** Plays one hit at `time`, panned where the browser can, choking the open hat for a closed one. */
function trigger(output: Output, instrument: Instrument, time: number) {
  const { context } = output;
  const source = context.createBufferSource();
  source.buffer = output.buffers[instrument];
  const gain = context.createGain();
  source.connect(gain);
  let last: AudioNode = gain;
  if (typeof context.createStereoPanner === 'function') {
    const panner = context.createStereoPanner();
    panner.pan.value = PAN[instrument];
    gain.connect(panner);
    last = panner;
  }
  last.connect(output.master);
  if (instrument === 'closedHat' && output.openHat) {
    output.openHat.gain.setValueAtTime(1, time);
    output.openHat.gain.linearRampToValueAtTime(0, time + CHOKE_SECONDS);
    output.openHat = null;
  }
  if (instrument === 'openHat') output.openHat = gain;
  source.start(Math.max(time, context.currentTime));
}

export default function DrumMachine() {
  const { values, set } = useFieldValues(fields);
  const [pattern, setPattern] = useState<Pattern>(() => presetPattern('rock'));
  const [running, setRunning] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [message, setMessage] = useState<string>(s.idle);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<AbortController | null>(null);
  const [made, setMade] = useState<{
    blob: Blob;
    name: string;
    seconds: number;
    limited: boolean;
    key: string;
  } | null>(null);

  const output = useRef<Output | null>(null);
  const clock = useRef<Clock | null>(null);
  const busyRef = useRef<AbortController | null>(null);
  // The scheduler runs outside React; it reads the latest choices from here.
  const live = useRef({ pattern, bpm: values.bpm, swing: values.swing });
  useEffect(() => {
    live.current = { pattern, bpm: values.bpm, swing: values.swing };
  }, [pattern, values.bpm, values.swing]);

  function ensureOutput(): Output | null {
    if (output.current?.context.state === 'closed') {
      output.current = null;
    }
    if (output.current) {
      if (output.current.kit !== values.kit) {
        output.current.buffers = buffersFor(output.current.context, values.kit);
        output.current.kit = values.kit;
      }
      if (output.current.context.state !== 'running') {
        void Promise.resolve(output.current.context.resume()).catch(() => undefined);
      }
      return output.current;
    }
    const Context = audioContextClass();
    if (!Context) {
      setError(new ToolError(s.noAudio));
      return null;
    }
    // Created inside a click: browsers only let a page start sound after a gesture.
    let context: AudioContext;
    try {
      context = new Context();
    } catch (cause) {
      setError(new ToolError(s.noAudio, { cause }));
      return null;
    }
    try {
      void Promise.resolve(context.resume()).catch(() => undefined);
      const master = context.createGain();
      master.gain.value = values.volume / 100;
      master.connect(context.destination);
      output.current = {
        context,
        master,
        kit: values.kit,
        buffers: buffersFor(context, values.kit),
        openHat: null,
      };
      return output.current;
    } catch (cause) {
      void Promise.resolve(context.close()).catch(() => undefined);
      setError(new ToolError(s.noAudio, { cause }));
      return null;
    }
  }

  function book() {
    const out = output.current;
    const timing = clock.current;
    if (!out || !timing) return;
    const ahead =
      typeof document !== 'undefined' && document.hidden
        ? HIDDEN_LOOKAHEAD_SECONDS
        : LOOKAHEAD_SECONDS;
    const { pattern: rows } = live.current;
    const tempo = liveTempo(live.current, timing.tempo);
    if (tempo.bpm !== timing.tempo.bpm || tempo.swing !== timing.tempo.swing) {
      timing.barStart = rebaseBar(timing.barStart, timing.step, timing.tempo, tempo);
      timing.tempo = tempo;
    }
    const { bpm, swing } = tempo;
    const horizon = out.context.currentTime + ahead;
    for (;;) {
      const time = timing.barStart + stepTime(timing.step, bpm, swing);
      if (time > horizon) break;
      INSTRUMENTS.forEach((instrument, row) => {
        if (rows[row]?.[timing.step]) trigger(out, instrument, time);
      });
      timing.queue.push({ time, step: timing.step });
      timing.step += 1;
      if (timing.step === STEPS) {
        timing.step = 0;
        timing.barStart += barSeconds(bpm);
      }
    }
  }

  function halt() {
    const timing = clock.current;
    clock.current = null;
    if (timing) {
      clearInterval(timing.timer);
      cancelAnimationFrame(timing.frame);
    }
  }

  function stop() {
    halt();
    // Silence what is already booked by starting the next sounds on a fresh master.
    const out = output.current;
    if (out) {
      const now = out.context.currentTime;
      const old = out.master;
      old.gain.setTargetAtTime(0, now, 0.01);
      setTimeout(() => old.disconnect(), 2000);
      const fresh = out.context.createGain();
      fresh.gain.value = values.volume / 100;
      fresh.connect(out.context.destination);
      out.master = fresh;
      out.openHat = null;
    }
    setRunning(false);
    setPlayhead(null);
    setMessage(s.stopped);
  }

  function start() {
    setError(null);
    try {
      checkTempo(values.bpm, values.swing);
    } catch (problem) {
      setError(problem);
      return;
    }
    const out = ensureOutput();
    if (!out) return;
    halt();
    const timing: Clock = {
      step: 0,
      barStart: out.context.currentTime + START_DELAY_SECONDS,
      tempo: { bpm: values.bpm, swing: values.swing },
      queue: [],
      timer: setInterval(book, TICK_MS),
      frame: 0,
    };
    clock.current = timing;
    const draw = () => {
      const now = out.context.currentTime;
      let heard: number | undefined;
      while (timing.queue.length > 0 && (timing.queue[0]?.time ?? Infinity) <= now) {
        heard = timing.queue.shift()?.step;
      }
      if (heard !== undefined) setPlayhead(heard);
      timing.frame = requestAnimationFrame(draw);
    };
    book();
    timing.frame = requestAnimationFrame(draw);
    setRunning(true);
  }

  const { kit, volume } = values;
  useEffect(() => {
    const out = output.current;
    if (!out || out.kit === kit) return;
    out.buffers = buffersFor(out.context, kit);
    out.kit = kit;
  }, [kit]);

  useEffect(() => {
    const out = output.current;
    if (!out) return;
    const now = out.context.currentTime;
    out.master.gain.cancelScheduledValues(now);
    out.master.gain.setTargetAtTime(volume / 100, now, 0.02);
  }, [volume]);

  useEffect(
    () => () => {
      busyRef.current?.abort();
      busyRef.current = null;
      const timing = clock.current;
      clock.current = null;
      if (timing) {
        clearInterval(timing.timer);
        cancelAnimationFrame(timing.frame);
      }
      void output.current?.context.close().catch(() => undefined);
      output.current = null;
    },
    [],
  );

  function toggle(row: number, step: number) {
    setPattern((current) =>
      current.map((cells, index) =>
        index === row ? cells.map((on, at) => (at === step ? !on : on)) : cells,
      ),
    );
  }

  function preview(instrument: Instrument) {
    const out = ensureOutput();
    if (out) trigger(out, instrument, out.context.currentTime);
  }

  function request(): RenderRequest {
    return {
      pattern,
      kit: values.kit,
      bpm: values.bpm,
      swing: values.swing,
      bars: values.bars,
      sampleRate: Number(values.sampleRate),
      loop: values.loop,
      volume: values.volume / 100,
    };
  }

  const fileKey = JSON.stringify(request());
  const file = made?.key === fileKey ? made : null;

  async function makeFile() {
    setError(null);
    setMade(null);
    const job = request();
    try {
      checkRequest(job);
    } catch (problem) {
      setError(problem);
      return;
    }
    busyRef.current?.abort();
    const controller = new AbortController();
    busyRef.current = controller;
    setBusy(controller);
    try {
      const result = await worker.run((api) => api.wav(job), controller.signal);
      if (controller.signal.aborted) return;
      setMade({
        blob: new Blob([result.wav as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }),
        name: fileName(job.bpm, job.bars),
        seconds: result.seconds,
        limited: result.limited,
        key: JSON.stringify(job),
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
      ? s.playing(values.bpm)
      : message;

  return (
    <ToolLayout>
      <Pane title={s.sequencer}>
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {running ? (
              <Button variant="primary" size="lg" onClick={stop}>
                {s.stop}
              </Button>
            ) : (
              <Button variant="primary" size="lg" onClick={start}>
                {s.play}
              </Button>
            )}
            <span className="ml-2 text-sm text-ink-soft">{s.patterns}</span>
            {PRESETS.map((preset) => (
              <Button key={preset} size="sm" onClick={() => setPattern(presetPattern(preset))}>
                {PRESET_NAMES[preset]()}
              </Button>
            ))}
            <Button size="sm" onClick={() => setPattern(emptyPattern())}>
              {s.clear}
            </Button>
          </div>
          <div className="overflow-x-auto pb-1">
            <div role="group" aria-label={s.gridLabel} className="flex min-w-max flex-col gap-1">
              {INSTRUMENTS.map((instrument, row) => (
                <div key={instrument} className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="w-24 shrink-0 justify-start"
                    aria-label={s.preview(NAMES[instrument]())}
                    onClick={() => preview(instrument)}
                  >
                    {NAMES[instrument]()}
                  </Button>
                  {pattern[row]?.map((on, step) => (
                    <button
                      key={step}
                      type="button"
                      aria-pressed={on}
                      aria-label={s.stepLabel(NAMES[instrument](), step + 1)}
                      onClick={() => toggle(row, step)}
                      className={cx(
                        'size-7 shrink-0 rounded border transition-colors duration-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                        step % 4 === 0 && step > 0 && 'ml-1.5',
                        on ? 'border-accent-strong bg-accent' : 'border-line bg-sunken',
                        playhead === step && 'ring-2 ring-ink',
                      )}
                    >
                      {on ? (
                        <span
                          aria-hidden="true"
                          className="mx-auto block size-2 rounded-full bg-on-accent"
                        />
                      ) : null}
                    </button>
                  ))}
                </div>
              ))}
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="w-24 shrink-0" />
                {Array.from({ length: STEPS }, (_, step) => (
                  <span
                    key={step}
                    className={cx(
                      'size-7 shrink-0 text-center font-mono text-xs leading-7',
                      step % 4 === 0 && step > 0 && 'ml-1.5',
                      playhead === step ? 'font-bold text-ink underline' : 'text-ink-faint',
                    )}
                  >
                    {step + 1}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <FieldsForm
            fields={playFields}
            values={values}
            onChange={set as FieldsFormProps<typeof playFields>['onChange']}
            layout="grid"
          />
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
          {busy ? <ProgressBar label={s.rendering} /> : null}
          {file?.limited ? <Notice tone="info">{s.limited}</Notice> : null}
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      </Pane>
      <Notice role="status">{status}</Notice>
    </ToolLayout>
  );
}
