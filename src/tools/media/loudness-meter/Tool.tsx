'use client';

import { FileAudio, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { decodeAudio, probeDuration } from '@/engines/audio-buffer';
import { synthToWav } from '@/engines/tone-synth';
import { isAbortError } from '@/lib/errors';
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
import type { LoudnessWorkerApi } from './loudness.worker';
import { CURVE, curvePath, curveY, loudnessReadout, type Loudness } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<LoudnessWorkerApi>(
  () => new Worker(new URL('./loudness.worker.ts', import.meta.url), { type: 'module' }),
);

/** Twelve seconds that change level: a quiet passage, a loud one, then quiet again. */
function sampleFile(): File {
  const tone = (frequency: number, gain: number, start: number, end: number) => ({
    waveform: 'triangle' as const,
    frequency,
    gain,
    start,
    end,
  });
  const channel = {
    tones: [tone(220, 0.12, 0, 4), tone(440, 0.5, 4, 8), tone(330, 0.2, 8, 12)],
    noise: { color: 'pink' as const, gain: 0.03 },
  };
  const bytes = synthToWav(
    { sampleRate: 48_000, seconds: 12, channels: [channel, channel], ramp: 0.05, seed: 7 },
    { bitDepth: '16' },
  );
  return new File([bytes as Uint8Array<ArrayBuffer>], s.sampleName, { type: 'audio/wav' });
}

type Measured = { name: string; result: Loudness };

/*
 * A custom layout: the figures come with a loudness curve and a target the
 * person sets, which the inspector shell has no place for. Decoding runs on
 * the main thread (where the browser's decoder lives); the measurement runs
 * in a worker.
 */
export default function LoudnessMeter() {
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const { values, set } = useFieldValues(fields);
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const job = useRef<AbortController | null>(null);

  useEffect(() => () => job.current?.abort(), []);

  async function measure(file: File) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setMeasured(null);
    setBusy(s.reading);
    try {
      const audio = await decodeAudio(file, {
        expectedSeconds: await probeDuration(file),
        signal,
      });
      signal.throwIfAborted();
      setBusy(s.measuring);
      const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
      const result = await worker.run(
        (api) => api.measureLoudness(transfer(audio, buffers)),
        signal,
      );
      setMeasured({ name: file.name, result });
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
    void measure(file);
  }

  const readout = measured ? loudnessReadout(measured.result, values) : null;
  const path = measured ? curvePath(measured.result.shortTerm) : '';
  const integrated = measured?.result.integrated ?? null;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept}
        onFiles={take}
        title={measured ? s.changeFile : s.dropTitle}
        hint={s.dropHint}
        compact={Boolean(measured)}
      />
      {busy ? <ProgressBar value={null} label={busy} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      {measured && readout ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Pane title={s.curveTitle}>
              {path ? (
                <svg
                  role="img"
                  aria-label={s.curveAlt(measured.name, String(CURVE.top), String(CURVE.bottom))}
                  viewBox={`0 0 ${CURVE.width} ${CURVE.height}`}
                  className="block h-auto w-full text-accent"
                >
                  {[-10, -20, -30, -40, -50].map((level) => (
                    <line
                      key={level}
                      x1={0}
                      x2={CURVE.width}
                      y1={curveY(level)}
                      y2={curveY(level)}
                      className="stroke-line"
                      strokeWidth={1}
                    />
                  ))}
                  {integrated !== null ? (
                    <line
                      x1={0}
                      x2={CURVE.width}
                      y1={curveY(integrated)}
                      y2={curveY(integrated)}
                      className="stroke-ink-soft"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                    />
                  ) : null}
                  <path d={path} fill="none" stroke="currentColor" strokeWidth={2} />
                </svg>
              ) : (
                <Notice tone="info">{s.curveTooShort}</Notice>
              )}
            </Pane>
            <Pane title={s.targetsTitle}>
              <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
            </Pane>
          </div>
          <Pane title={s.results}>
            <Readout data={readout} />
          </Pane>
        </div>
      ) : !busy ? (
        <Pane title={s.results}>
          <EmptyState
            icon={<FileAudio aria-hidden="true" />}
            title={s.emptyTitle}
            actions={
              <Button
                icon={<Sparkles aria-hidden="true" />}
                onClick={() => void measure(sampleFile())}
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
