'use client';

import { useEffect, useRef, useState } from 'react';
import { contextClock, type AudioClock } from '@/engines/tone-synth';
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
} from '@/ui';
import { checkRequest, exportName, loopingNoise, seededRandom, volumeGain } from './logic';
import type { NoiseWorkerApi } from './noise.worker';
import { fields, type Options } from './options';
import { s } from './strings';

const worker = createWorkerClient<NoiseWorkerApi>(
  () => new Worker(new URL('./noise.worker.ts', import.meta.url), { type: 'module' }),
);

/** Ramps that keep starts, stops and changes free of clicks. */
const FADE_SECONDS = 0.05;
const TIMER_FADE_SECONDS = 3;

type AudioContextClass = new () => AudioContext;

function audioContextClass(): AudioContextClass | undefined {
  const scope = globalThis as typeof globalThis & {
    AudioContext?: AudioContextClass;
    webkitAudioContext?: AudioContextClass;
  };
  return scope.AudioContext ?? scope.webkitAudioContext;
}

type Voice = { source: AudioBufferSourceNode; fade: GainNode };

type Player = {
  context: AudioContext;
  /** The audio clock, or real time while the device gives no audio output. */
  clock: AudioClock;
  master: GainNode;
  timer: GainNode;
  voice: Voice | null;
  /** The options the voice was started with. */
  options: Options;
  /** Time on `clock` at which the timer stops the noise, or null. */
  endAt: number | null;
  /** The audio clock came back after a stall, so the sound's stop time needs booking again. */
  resync: boolean;
};

function startVoice(player: Player, options: Options): Voice {
  const { context } = player;
  player.options = options;
  const rate = context.sampleRate;
  const channels = options.stereo ? 2 : 1;
  const random = seededRandom();
  const loop = loopingNoise(options.color, rate, random);
  const buffer = context.createBuffer(channels, loop.length, rate);
  buffer.getChannelData(0).set(loop);
  if (channels === 2) buffer.getChannelData(1).set(loopingNoise(options.color, rate, random));
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const fade = context.createGain();
  const now = context.currentTime;
  fade.gain.setValueAtTime(0, now);
  fade.gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
  source.connect(fade);
  fade.connect(player.timer);
  source.start(now);
  if (player.endAt !== null) source.stop(player.clock.toAudio(player.endAt));
  return { source, fade };
}

function releaseVoice(context: AudioContext, voice: Voice) {
  const now = context.currentTime;
  voice.fade.gain.cancelScheduledValues(now);
  voice.fade.gain.setValueAtTime(voice.fade.gain.value, now);
  voice.fade.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
  try {
    voice.source.stop(now + FADE_SECONDS);
  } catch {
    // Already stopped by the timer.
  }
}

/** Sets (or clears) the timer: a slow fade ending at `endAt`, then the source stops. */
function scheduleTimer(player: Player, minutes: number) {
  player.endAt = minutes > 0 ? player.clock.now() + minutes * 60 : null;
  bookFade(player);
}

/** Books the timer's fade on the audio clock, for the `endAt` already set. */
function bookFade(player: Player) {
  const { context, timer, clock } = player;
  const now = context.currentTime;
  timer.gain.cancelScheduledValues(now);
  timer.gain.setValueAtTime(1, now);
  if (player.endAt !== null) {
    const end = clock.toAudio(player.endAt);
    timer.gain.setValueAtTime(1, Math.max(now, end - TIMER_FADE_SECONDS));
    timer.gain.linearRampToValueAtTime(0, Math.max(now, end));
  }
}

export default function NoiseGenerator() {
  const { values, set } = useFieldValues(fields);
  const player = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const [status, setStatus] = useState<string>(s.idle);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [made, setFile] = useState<{ blob: Blob; name: string; key: string } | null>(null);
  // A file made with other options no longer matches them, so it is not offered.
  const fileKey = [
    values.color,
    values.stereo,
    values.volume,
    values.exportSeconds,
    values.sampleRate,
  ].join('|');
  const file = made?.key === fileKey ? made : null;
  const [busy, setBusy] = useState<AbortController | null>(null);
  const busyRef = useRef<AbortController | null>(null);
  const closingRef = useRef(
    new Set<{ timer: ReturnType<typeof setTimeout>; context: AudioContext }>(),
  );

  const colorLabel = { white: s.white, pink: s.pink, brown: s.brown }[values.color];

  function stop(message: string) {
    const current = player.current;
    player.current = null;
    if (current) {
      if (current.voice) releaseVoice(current.context, current.voice);
      const context = current.context;
      const entry = {
        context,
        timer: setTimeout(() => {
          closingRef.current.delete(entry);
          void Promise.resolve(context.close()).catch(() => undefined);
        }, FADE_SECONDS * 2000),
      };
      closingRef.current.add(entry);
    }
    setPlaying(false);
    setSilent(false);
    setRemaining(null);
    setStatus(message);
  }

  function play() {
    if (player.current) return;
    setError(null);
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
    let next: Player;
    let clock: AudioClock;
    try {
      void Promise.resolve(context.resume()).catch(() => undefined);
      const master = context.createGain();
      master.gain.value = volumeGain(values.volume);
      const timer = context.createGain();
      timer.connect(master);
      master.connect(context.destination);
      // With no audio output the context's clock may never move; the timer then keeps real time.
      clock = contextClock(context, (stalled) => {
        setSilent(stalled);
        if (!stalled) next.resync = true;
      });
      next = {
        context,
        clock,
        master,
        timer,
        voice: null,
        options: values,
        endAt: null,
        resync: false,
      };
      scheduleTimer(next, Number(values.timer));
      next.voice = startVoice(next, values);
    } catch (cause) {
      void Promise.resolve(context.close()).catch(() => undefined);
      setError(new ToolError(s.noAudio, { cause }));
      return;
    }
    player.current = next;
    setSilent(false);
    setPlaying(true);
    setRemaining(next.endAt === null ? null : next.endAt - clock.now());
  }

  // A new color or channel count swaps in a new loop, crossfading briefly.
  const { color, stereo, volume, timer } = values;
  useEffect(() => {
    const current = player.current;
    if (!current?.voice) return;
    releaseVoice(current.context, current.voice);
    current.voice = startVoice(current, { ...values, color, stereo });
    // Only these two options change the sound itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [color, stereo]);

  useEffect(() => {
    const current = player.current;
    if (!current) return;
    const now = current.context.currentTime;
    current.master.gain.cancelScheduledValues(now);
    current.master.gain.setTargetAtTime(volumeGain(volume), now, 0.02);
  }, [volume]);

  useEffect(() => {
    const current = player.current;
    if (!current) return;
    scheduleTimer(current, Number(timer));
    if (current.voice) {
      // A source's stop time cannot be moved, so restart it under the new timer.
      releaseVoice(current.context, current.voice);
      current.voice = startVoice(current, values);
    }
    setRemaining(current.endAt === null ? null : current.endAt - current.clock.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer]);

  // The countdown reads the audio clock, so it stays right even when the tab is in the background;
  // with no audio output it reads real time instead. Each reading is also the check for a stall.
  useEffect(() => {
    if (!playing) return;
    const tick = setInterval(() => {
      const current = player.current;
      if (!current) return;
      const now = current.clock.now();
      if (current.resync) {
        // The audio clock is back, on a new footing: book the fade and the stop on it again.
        current.resync = false;
        bookFade(current);
        if (current.voice) {
          releaseVoice(current.context, current.voice);
          current.voice = startVoice(current, current.options);
        }
      }
      if (current.endAt === null) return;
      const left = current.endAt - now;
      if (left <= 0) stop(s.timerDone);
      else setRemaining(left);
    }, 500);
    return () => clearInterval(tick);
  }, [playing]);

  useEffect(
    () => () => {
      busyRef.current?.abort();
      busyRef.current = null;
      const current = player.current;
      player.current = null;
      if (current) void Promise.resolve(current.context.close()).catch(() => undefined);
      for (const pending of closingRef.current) {
        clearTimeout(pending.timer);
        void Promise.resolve(pending.context.close()).catch(() => undefined);
      }
      closingRef.current.clear();
    },
    [],
  );

  async function makeFile() {
    setError(null);
    setFile(null);
    const request = {
      color: values.color,
      seconds: values.exportSeconds,
      sampleRate: Number(values.sampleRate),
      stereo: values.stereo,
      volume: values.volume,
    };
    try {
      checkRequest(request);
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
      setFile({
        blob: new Blob([wav as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }),
        name: exportName(request.color, request.seconds),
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

  // The live region names the timer once; the ticking countdown stays outside it.
  const liveStatus = playing
    ? silent
      ? remaining === null
        ? s.silent(colorLabel)
        : s.silentFor(colorLabel, s.minutes(Number(values.timer)))
      : remaining === null
        ? s.playing(colorLabel)
        : s.playingFor(colorLabel, s.minutes(Number(values.timer)))
    : status;

  return (
    <ToolLayout>
      <Pane title={s.controls}>
        <div className="flex flex-col gap-5">
          <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
          <div className="flex flex-wrap items-center gap-2">
            {playing ? (
              <Button variant="primary" size="md" onClick={() => stop(s.stopped)}>
                {s.stop}
              </Button>
            ) : (
              <Button variant="primary" size="md" onClick={play}>
                {s.play}
              </Button>
            )}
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
          <Notice role="status">
            {file && !playing ? s.fileReady(file.name, formatBytes(file.blob.size)) : liveStatus}
          </Notice>
          {playing && remaining !== null ? (
            <p className="text-sm text-ink-soft tabular">
              {s.stopsIn(formatDuration(Math.ceil(remaining)))}
            </p>
          ) : null}
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      </Pane>
    </ToolLayout>
  );
}
