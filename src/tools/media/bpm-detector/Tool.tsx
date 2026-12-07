'use client';

import { FileAudio, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isAbortError, ToolError } from '@/lib/errors';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { ANALYSIS_RATE, tapTempo } from './estimate';
import { fields } from './options';
import { findTempo, sampleGroove, tapMessage, tempoReadout, type Rhythm } from './readout';
import type { RhythmWorkerApi } from './rhythm.worker';
import { s } from './strings';

const worker = createWorkerClient<RhythmWorkerApi>(
  () => new Worker(new URL('./rhythm.worker.ts', import.meta.url), { type: 'module' }),
);

async function sampleFile(signal: AbortSignal): Promise<File> {
  const { synthToWav } = await import('@/engines/tone-synth');
  signal.throwIfAborted();
  const bytes = synthToWav(sampleGroove(), { bitDepth: '16' });
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, { type: 'audio/wav' });
}

type Analysed = { name: string; rhythm: Rhythm };

/*
 * A custom layout: the estimate sits beside a player and a tap pad, which
 * the inspector shell has no place for. The audio is decoded at a low rate
 * on the main thread, the rhythm analysed in a worker, and the tempo chosen
 * from that analysis here, so changing the range needs no new analysis.
 */
export default function BpmDetector() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const { values, set } = useFieldValues(fields);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [analysed, setAnalysed] = useState<Analysed | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [taps, setTaps] = useState<{ times: number[]; bpm: number | null }>({
    times: [],
    bpm: null,
  });
  const job = useRef<AbortController | null>(null);
  const playing = useRef<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const [listening, setListening] = useState(false);

  useEffect(
    () => () => {
      job.current?.abort();
      if (playing.current) {
        URL.revokeObjectURL(playing.current);
        playing.current = null;
      }
    },
    [],
  );

  async function analyse(source: File | ((signal: AbortSignal) => Promise<File>)) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setAnalysed(null);
    setListening(false);
    setBusy(s.decoding);
    try {
      const chosen = typeof source === 'function' ? await source(signal) : source;
      signal.throwIfAborted();
      setFile(chosen);
      if (playing.current) URL.revokeObjectURL(playing.current);
      playing.current = URL.createObjectURL(chosen);
      setUrl(playing.current);
      const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
      signal.throwIfAborted();
      const audio = await decodeAudio(chosen, {
        sampleRate: ANALYSIS_RATE,
        expectedSeconds: await probeDuration(chosen),
        signal,
      });
      signal.throwIfAborted();
      setBusy(s.analysing);
      const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
      const rhythm = await worker.run((api) => api.analyseRhythm(transfer(audio, buffers)), signal);
      setAnalysed({ name: chosen.name, rhythm });
    } catch (caught) {
      if (!isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) setBusy(null);
    }
  }

  function take(files: File[]) {
    const chosen = files[0];
    if (!chosen) return;
    const refusal = checkFile(chosen);
    if (refusal) {
      setError(refusal);
      return;
    }
    void analyse(chosen);
  }

  function togglePlayback() {
    const element = player.current;
    if (!element) return;
    if (!element.paused) {
      element.pause();
      return;
    }
    element.play().catch(() => setError(new ToolError(s.cannotPlay)));
  }

  function tap() {
    const next = tapTempo(taps.times, performance.now());
    setTaps({ times: next.taps, bpm: next.bpm });
  }

  let readout = null;
  let estimateBpm: number | null = null;
  let tempoError: unknown = null;
  if (analysed) {
    try {
      const estimate = findTempo(analysed.rhythm, values.range);
      estimateBpm = estimate.bpm;
      readout = tempoReadout(analysed.rhythm, estimate, values.range);
    } catch (caught) {
      tempoError = caught;
    }
  }

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        onFiles={take}
        title={file ? s.changeFile : s.dropTitle}
        hint={s.dropHint}
        compact={Boolean(file)}
      />
      {busy ? <ProgressBar value={null} label={busy} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Pane title={s.player}>
          <div className="flex flex-col gap-4">
            {url ? (
              <div className="flex flex-wrap items-center gap-2">
                {/* Our own buttons rather than the browser's controls, which differ (and
                    misbehave in some engines) from one browser to the next. */}
                <audio
                  ref={player}
                  src={url}
                  preload="auto"
                  onPlay={() => setListening(true)}
                  onPause={() => setListening(false)}
                  onEnded={() => setListening(false)}
                />
                <Button
                  icon={listening ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                  onClick={togglePlayback}
                >
                  {listening ? s.pause : s.playSong}
                </Button>
                <Button
                  icon={<RotateCcw aria-hidden="true" />}
                  onClick={() => {
                    if (player.current) player.current.currentTime = 0;
                  }}
                >
                  {s.restart}
                </Button>
              </div>
            ) : null}
            <Button
              variant="primary"
              size="lg"
              className="min-h-24 w-full touch-manipulation text-xl select-none"
              aria-label={s.tapLabel}
              onClick={tap}
            >
              {s.tap}
            </Button>
            <Notice role="status">{tapMessage(taps.times.length, taps.bpm, estimateBpm)}</Notice>
            <p className="text-sm text-ink-soft">{s.tapHelp}</p>
            {taps.times.length > 0 ? (
              <div>
                <Button size="sm" onClick={() => setTaps({ times: [], bpm: null })}>
                  {s.resetTaps}
                </Button>
              </div>
            ) : null}
          </div>
        </Pane>
        <Pane title={s.results}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} />
            {readout ? (
              <Readout data={readout} />
            ) : tempoError ? (
              <ErrorNotice error={tempoError} />
            ) : !busy && !analysed ? (
              <EmptyState
                icon={<FileAudio aria-hidden="true" />}
                title={s.emptyTitle}
                actions={
                  <Button
                    icon={<Sparkles aria-hidden="true" />}
                    disabled={busy !== null}
                    onClick={() => void analyse(sampleFile)}
                  >
                    {s.trySample}
                  </Button>
                }
              >
                {s.emptyText}
              </EmptyState>
            ) : null}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
