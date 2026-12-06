'use client';

import { FileAudio, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { decodeAudio, probeDuration } from '@/engines/audio-buffer';
import { synthToWav } from '@/engines/tone-synth';
import { isAbortError, ToolError } from '@/lib/errors';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type { LevelsWorkerApi } from './levels.worker';
import {
  WAVE_SIZE,
  blobSource,
  inspectorReadout,
  readContainer,
  waveformPath,
  type ContainerInfo,
  type Levels,
} from './logic';
import { s } from './strings';

const worker = createWorkerClient<LevelsWorkerApi>(
  () => new Worker(new URL('./levels.worker.ts', import.meta.url), { type: 'module' }),
);

const MAX_DECODE_BYTES = 512 * 1024 * 1024;

type Inspection = {
  name: string;
  size: number;
  info: ContainerInfo;
  levels: Levels | null;
  decodeFailed: boolean;
};

/** A short sample: a WAV of a gliding tone, made here, so its headers are real. */
function sampleFile(): File {
  const bytes = synthToWav(
    {
      sampleRate: 44_100,
      seconds: 3,
      channels: [
        { tones: [{ waveform: 'sine', frequency: 220, endFrequency: 880, gain: 0.5 }] },
        { tones: [{ waveform: 'triangle', frequency: 330, gain: 0.3 }] },
      ],
      ramp: 0.2,
    },
    { bitDepth: '16' },
  );
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, { type: 'audio/wav' });
}

/*
 * A custom layout: the readout comes with a waveform, which the inspector
 * shell has no place for. The headers are read first, a slice at a time, so
 * the facts appear at once; the audio is then decoded (on the main thread,
 * where the browser's decoder runs) and measured in a worker.
 */
export default function AudioInspector() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const job = useRef<AbortController | null>(null);

  useEffect(() => () => job.current?.abort(), []);

  async function inspect(file: File) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setInspection(null);
    setBusy(s.reading);
    try {
      const info = await readContainer(blobSource(file));
      signal.throwIfAborted();
      const base = { name: file.name, size: file.size, info, levels: null, decodeFailed: false };
      setInspection(base);
      setBusy(s.decoding);
      try {
        // Decoding reads the whole file into memory first; past this the headers are enough.
        if (file.size > MAX_DECODE_BYTES) throw new ToolError(s.tooLargeToDecode);
        const audio = await decodeAudio(file, {
          expectedSeconds: await probeDuration(file),
          signal,
        });
        setBusy(s.measuring);
        const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
        const levels = await worker.run(
          (api) => api.measureLevels(transfer(audio, buffers)),
          signal,
        );
        setInspection({ ...base, levels });
      } catch (caught) {
        if (isAbortError(caught)) throw caught;
        // The headers still stand; the reason decoding failed is shown beside them.
        setInspection({ ...base, decodeFailed: true });
        setError(caught);
      }
    } catch (caught) {
      if (!isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) setBusy(null);
    }
  }

  function take(files: File[]) {
    const file = files[0];
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    void inspect(file);
  }

  const readout = inspection
    ? inspectorReadout(inspection.size, inspection.info, inspection.levels, inspection.decodeFailed)
    : null;
  const path = inspection?.levels
    ? waveformPath(inspection.levels.peaks, WAVE_SIZE.width, WAVE_SIZE.height)
    : '';

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        onFiles={take}
        title={inspection ? s.changeFile : s.dropTitle}
        hint={s.dropHint}
        compact={Boolean(inspection)}
        disabled={busy === s.reading}
      />
      {busy ? <ProgressBar value={null} label={busy} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      {inspection && readout ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Pane title={s.waveform}>
            {path ? (
              <svg
                role="img"
                aria-label={s.waveformAlt(inspection.name)}
                viewBox={`0 0 ${WAVE_SIZE.width} ${WAVE_SIZE.height}`}
                className="block h-auto w-full text-accent"
              >
                <line
                  x1={0}
                  x2={WAVE_SIZE.width}
                  y1={WAVE_SIZE.height / 2}
                  y2={WAVE_SIZE.height / 2}
                  className="stroke-line"
                  strokeWidth={1}
                />
                <path d={path} fill="currentColor" />
              </svg>
            ) : inspection.decodeFailed ? (
              <Notice tone="warn">{s.noWaveform}</Notice>
            ) : null}
          </Pane>
          <Pane title={s.readout}>
            <Readout data={readout} />
          </Pane>
        </div>
      ) : !busy ? (
        <Pane title={s.readout}>
          <EmptyState
            icon={<FileAudio aria-hidden="true" />}
            title={s.emptyTitle}
            actions={
              <Button
                icon={<Sparkles aria-hidden="true" />}
                onClick={() => void inspect(sampleFile())}
              >
                {s.trySample}
              </Button>
            }
          >
            {s.emptyText}
          </EmptyState>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
