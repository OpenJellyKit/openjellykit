'use client';

import { AudioWaveform, Download, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AudioData } from '@/engines/audio-buffer';
import { downloadBlob } from '@/lib/download';
import { isAbortError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { formatNumber } from '@/lib/format';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Pane,
  ProgressBar,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { drawSpectrogram } from './draw';
import { fields } from './options';
import type { SpectrogramWorkerApi } from './spectrogram.worker';
import { s } from './strings';
import {
  IMAGE,
  SAMPLE_SPEC,
  imageName,
  spectrogramReadout,
  upperFrequency,
  type Analysis,
} from './view';

const worker = createWorkerClient<SpectrogramWorkerApi>(
  () => new Worker(new URL('./spectrogram.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { name: string; analysis: Analysis };

/*
 * A custom layout: the result is a picture plus a readout, from a sound. The
 * file is decoded once on the main thread (the only place the browser's
 * decoder runs) and analysed once in a worker at every window size, so that
 * changing any option only repaints.
 */
export default function AudioSpectrogram() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const job = useRef<AbortController | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const grid = loaded?.analysis.grids[values.windowSize] ?? null;
  const readout = useMemo(
    () => (loaded ? spectrogramReadout(loaded.analysis, values) : null),
    [loaded, values],
  );

  const hasCanvas = Boolean(loaded);
  useEffect(() => {
    if (!hasCanvas) return;
    const target = canvas.current;
    return () => {
      if (target) releaseCanvas(target);
    };
  }, [hasCanvas]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !grid || !loaded) return;
    if (target.width !== IMAGE.width) target.width = IMAGE.width;
    if (target.height !== IMAGE.height) target.height = IMAGE.height;
    const context = target.getContext('2d');
    if (context) drawSpectrogram(context, grid, loaded.analysis, values);
  }, [grid, loaded, values]);

  useEffect(() => () => job.current?.abort(), []);

  async function analyse(name: string, read: (signal: AbortSignal) => Promise<AudioData>) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setBusy(s.decoding);
    try {
      const audio = await read(signal);
      signal.throwIfAborted();
      setBusy(s.analysing);
      const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
      const analysis = await worker.run((api) => api.analyse(transfer(audio, buffers)), signal);
      setLoaded({ name, analysis });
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
    void analyse(file.name, async (signal) => {
      const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
      signal.throwIfAborted();
      return decodeAudio(file, { expectedSeconds: await probeDuration(file), signal });
    });
  }

  async function download() {
    if (!grid || !loaded) return;
    setError(null);
    try {
      const target = createCanvas(IMAGE.width, IMAGE.height);
      let blob: Blob;
      try {
        drawSpectrogram(context2d(target), grid, loaded.analysis, values);
        blob = await canvasToBlob(target, 'image/png');
      } finally {
        releaseCanvas(target);
      }
      downloadBlob(blob, imageName(loaded.name));
    } catch (caught) {
      setError(caught);
    }
  }

  const top = loaded ? upperFrequency(values, loaded.analysis.sampleRate) : 0;
  const bottom = values.scale === 'log' ? Math.min(20, top / 2) : 0;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.options}>
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
          </Pane>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Dropzone
            accept={runtime?.files?.accept}
            onFiles={take}
            title={loaded ? s.changeFile : s.dropTitle}
            hint={s.dropHint}
            compact={Boolean(loaded)}
            disabled={busy !== null}
          />
          {busy ? <ProgressBar value={null} label={busy} /> : null}
          {error ? <ErrorNotice error={error} /> : null}
          <Pane
            title={s.picture}
            actions={
              loaded ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Download aria-hidden="true" />}
                  onClick={() => void download()}
                >
                  {s.downloadPng}
                </Button>
              ) : null
            }
          >
            {loaded ? (
              <canvas
                ref={canvas}
                width={IMAGE.width}
                height={IMAGE.height}
                role="img"
                aria-label={s.pictureAlt(
                  loaded.name,
                  s.hz(formatNumber(bottom, 0)),
                  s.hz(formatNumber(top, 0)),
                )}
                className="block h-auto w-full rounded-md"
              />
            ) : (
              <EmptyState
                icon={<AudioWaveform aria-hidden="true" />}
                title={s.emptyTitle}
                actions={
                  <Button
                    icon={<Sparkles aria-hidden="true" />}
                    disabled={busy !== null}
                    onClick={() =>
                      void analyse(s.sampleName, async (signal) => {
                        const { synthesize } = await import('@/engines/tone-synth');
                        signal.throwIfAborted();
                        return synthesize(SAMPLE_SPEC);
                      })
                    }
                  >
                    {s.trySample}
                  </Button>
                }
              >
                {s.emptyText}
              </EmptyState>
            )}
          </Pane>
          {readout ? (
            <Pane title={s.readout}>
              <Readout data={readout} />
            </Pane>
          ) : null}
        </div>
      </div>
    </ToolLayout>
  );
}
