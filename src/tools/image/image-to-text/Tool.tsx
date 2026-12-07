'use client';

import { useEffect, useRef } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { abortError, isAbortError } from '@/lib/errors';
import { canvasToBlob, readBytes, releaseCanvas, renderScaled } from '@/lib/files';
import { createOcrWorker, type OcrWorker } from '@/lib/vendor/tesseract';
import { InspectorShell } from '@/shells';
import {
  createRecogniser,
  ocrReadout,
  recognitionError,
  recognitionSize,
  type Recognition,
  type RecognitionJob,
} from './logic';
import { s } from './strings';
import { fields } from './options';

/*
 * The engine takes a moment to start, so one instance is kept for the whole
 * visit and reused. Progress callbacks are routed to whichever job is current.
 */
let engine: Promise<OcrWorker> | null = null;
let report: (fraction: number, label: string) => void = () => undefined;

function getEngine(): Promise<OcrWorker> {
  if (engine) return engine;
  const pending = createOcrWorker({
    onProgress: (fraction, label) => report(fraction, label),
  }).catch((error: unknown) => {
    if (engine === pending) engine = null;
    throw error;
  });
  engine = pending;
  return pending;
}

function terminateEngine(): void {
  report = () => undefined;
  if (engine) {
    const pending = engine;
    engine = null;
    void pending.then((worker) => worker.terminate()).catch(() => {});
  }
}

function linkSignals(
  primary: AbortSignal,
  secondary?: AbortSignal,
): { signal: AbortSignal; unlink: () => void } {
  if (!secondary) return { signal: primary, unlink: () => undefined };
  const combined = new AbortController();
  if (primary.aborted || secondary.aborted) {
    combined.abort();
    return { signal: combined.signal, unlink: () => undefined };
  }
  const onAbort = () => combined.abort();
  primary.addEventListener('abort', onAbort, { once: true });
  secondary.addEventListener('abort', onAbort, { once: true });
  return {
    signal: combined.signal,
    unlink: () => {
      primary.removeEventListener('abort', onAbort);
      secondary.removeEventListener('abort', onAbort);
    },
  };
}

/**
 * The engine is given a PNG drawn by the browser, never the file itself. On
 * its own it misses the rotation many cameras store, cannot open every format
 * the browser can, and refuses very large pictures.
 */
async function drawForEngine(file: File, signal: AbortSignal): Promise<Uint8Array> {
  const bitmap = await decodeBitmap(file, { signal });
  try {
    signal.throwIfAborted();
    const size = recognitionSize(bitmap);
    // White behind transparent areas, like the page the text was printed on.
    const canvas = renderScaled(bitmap, size.width, size.height, { background: '#ffffff' });
    try {
      return await readBytes(await canvasToBlob(canvas, 'image/png'));
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    bitmap.close();
  }
}

async function readImage(file: File, { signal, progress }: RecognitionJob): Promise<Recognition> {
  progress(null, s.preparingImage);
  const image = await drawForEngine(file, signal);
  signal.throwIfAborted();

  report = (fraction, label) => {
    if (!signal.aborted) progress(label === 'Reading text' ? fraction : null, label);
  };
  progress(null, s.loadingTextRecognitionEngine);
  const enginePromise = getEngine();
  const worker = await enginePromise;
  signal.throwIfAborted();

  // The engine cannot drop an image part-way, so abandoning one means stopping
  // the engine itself. The next image starts a fresh one.
  const stop = () => {
    if (engine === enginePromise) engine = null;
    void worker.terminate();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    // Bytes, which the engine's types know by their Node name, are passed to
    // its worker at once. It would first have to read a Blob, and being stopped
    // during that read makes it throw where nothing can catch it.
    const { data } = await worker.recognize(image as Buffer);
    signal.throwIfAborted();
    return { text: data.text, confidence: data.confidence };
  } catch (cause) {
    if (signal.aborted || isAbortError(cause)) throw abortError();
    throw recognitionError(cause);
  } finally {
    signal.removeEventListener('abort', stop);
    report = () => undefined;
  }
}

export default function ImageToText() {
  const lifecycle = useRef<AbortController | null>(null);
  const recogniser = useRef<ReturnType<typeof createRecogniser<File>> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    lifecycle.current = controller;
    return () => {
      controller.abort();
      if (lifecycle.current === controller) lifecycle.current = null;
      recogniser.current = null;
      terminateEngine();
    };
  }, []);

  function getRecogniser() {
    // Recognition is the slow part, so each image is read once. Asking for the
    // same image again, as flipping an option does, waits for that one read or
    // re-formats its text; only a different image or unmount stops a read under way.
    recogniser.current ??= createRecogniser(async (file: File, job: RecognitionJob) => {
      const { signal, unlink } = linkSignals(job.signal, lifecycle.current?.signal);
      try {
        return await readImage(file, { ...job, signal });
      } finally {
        unlink();
      }
    });
    return recogniser.current;
  }

  return (
    <InspectorShell
      fields={fields}
      source="file"
      optionsPlacement="side"
      file={{
        title: s.dropAnImageWithText,
        hint: s.aScreenshotPhotoOr,
      }}
      resultTitle={s.text}
      emptyHint={s.chooseAnImageAnd}
      inspect={async ({ file }, options, { progress }) => {
        if (!file) return { sections: [] };
        if (lifecycle.current?.signal.aborted) throw abortError();
        // The shell's signal is deliberately not passed on: it fires on every
        // option change, and the read of this image must survive those.
        const { text, confidence } = await getRecogniser()(file, progress);
        return ocrReadout(text, confidence, options);
      }}
    />
  );
}
