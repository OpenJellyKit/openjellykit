'use client';

import { AudioLines, Download, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob } from '@/lib/download';
import { isAbortError } from '@/lib/errors';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { formatDuration } from '@/lib/format';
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
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { drawGeometry } from './draw';
import { geometryToSvg, imageName, waveformGeometry, type FilePeaks } from './geometry';
import { fields } from './options';
import { s } from './strings';
import type { WaveformWorkerApi } from './waveform.worker';

const worker = createWorkerClient<WaveformWorkerApi>(
  () => new Worker(new URL('./waveform.worker.ts', import.meta.url), { type: 'module' }),
);

type Loaded = { name: string; peaks: FilePeaks };

/*
 * A custom layout: the visual shell's source is an image, and this tool's is
 * a sound. The file is decoded once (the browser's decoder only runs on the
 * main thread) and measured once in a worker; every change of options then
 * redraws from those measurements without reading the audio again.
 */
export default function AudioWaveformImage() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const job = useRef<AbortController | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const geometry = useMemo(() => {
    if (!loaded) return null;
    const source =
      values.channel === 'left'
        ? loaded.peaks.left
        : values.channel === 'right'
          ? loaded.peaks.right
          : loaded.peaks.mix;
    return waveformGeometry(source, values);
  }, [loaded, values]);

  const hasCanvas = Boolean(loaded && geometry);

  useEffect(() => {
    if (!hasCanvas) return;
    const element = canvas.current;
    return () => releaseCanvas(element);
  }, [hasCanvas]);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !geometry) return;
    if (element.width !== geometry.width) element.width = geometry.width;
    if (element.height !== geometry.height) element.height = geometry.height;
    const context = element.getContext('2d');
    if (context) drawGeometry(context, geometry);
  }, [geometry]);

  useEffect(
    () => () => {
      job.current?.abort();
      job.current = null;
    },
    [],
  );

  async function load(file: File) {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setBusy(s.decoding);
    try {
      const { decodeAudio, probeDuration } = await import('@/engines/audio-buffer');
      signal.throwIfAborted();
      const expectedSeconds = await probeDuration(file);
      signal.throwIfAborted();
      const audio = await decodeAudio(file, { expectedSeconds, signal });
      signal.throwIfAborted();
      setBusy(s.measuring);
      const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
      const peaks = await worker.run((api) => api.measureFile(transfer(audio, buffers)), signal);
      signal.throwIfAborted();
      setLoaded({ name: file.name, peaks });
    } catch (caught) {
      if (!signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setBusy(null);
      }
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
    void load(file);
  }

  async function trySample() {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    setError(null);
    setBusy(s.measuring);
    try {
      const { sampleAudio } = await import('./sample');
      signal.throwIfAborted();
      const audio = sampleAudio();
      const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
      const peaks = await worker.run((api) => api.measureFile(transfer(audio, buffers)), signal);
      signal.throwIfAborted();
      setLoaded({ name: s.sampleName, peaks });
    } catch (caught) {
      if (!signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (job.current === controller) {
        job.current = null;
        setBusy(null);
      }
    }
  }

  async function download() {
    if (!geometry || !loaded) return;
    setError(null);
    try {
      const name = imageName(loaded.name, values.format);
      if (values.format === 'svg') {
        downloadBlob(new Blob([geometryToSvg(geometry)], { type: 'image/svg+xml' }), name);
        return;
      }
      const target = createCanvas(geometry.width, geometry.height);
      let blob: Blob;
      try {
        drawGeometry(context2d(target), geometry);
        blob = await canvasToBlob(target, 'image/png');
      } finally {
        releaseCanvas(target);
      }
      downloadBlob(blob, name);
    } catch (caught) {
      setError(caught);
    }
  }

  const formatLabel = values.format === 'svg' ? s.svg : s.png;

  return (
    <ToolLayout>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Pane title={s.options}>
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>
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
            title={s.preview}
            actions={
              loaded ? (
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Download aria-hidden="true" />}
                  onClick={() => void download()}
                >
                  {s.download(formatLabel)}
                </Button>
              ) : null
            }
          >
            {loaded && geometry ? (
              <div className="flex flex-col gap-3">
                <p role="status" className="text-sm text-ink-soft">
                  {s.fileFacts(
                    loaded.name,
                    formatDuration(loaded.peaks.seconds),
                    loaded.peaks.channels,
                  )}
                </p>
                <div className={geometry.background ? '' : 'checker rounded-md'}>
                  <canvas
                    ref={canvas}
                    width={geometry.width}
                    height={geometry.height}
                    role="img"
                    aria-label={s.previewAlt(loaded.name, formatDuration(loaded.peaks.seconds))}
                    className="block h-auto w-full"
                  />
                </div>
                {loaded.peaks.channels === 1 && values.channel !== 'mix' ? (
                  <Notice tone="info">{s.monoNote}</Notice>
                ) : null}
              </div>
            ) : (
              <EmptyState
                icon={<AudioLines aria-hidden="true" />}
                title={s.emptyTitle}
                actions={
                  <Button
                    icon={<Sparkles aria-hidden="true" />}
                    disabled={busy !== null}
                    onClick={() => void trySample()}
                  >
                    {s.trySample}
                  </Button>
                }
              >
                {s.emptyText}
              </EmptyState>
            )}
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
