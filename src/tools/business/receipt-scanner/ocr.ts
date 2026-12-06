import { decodeBitmap, releaseCanvas } from '@/engines/image-canvas';
import { canvasToBlob, readBytes, renderScaled } from '@/lib/files';
import { createOcrWorker, type OcrWorker } from '@/lib/vendor/tesseract';
import { recognitionError, recognitionSize } from './logic';
import { s } from './strings';

/*
 * The engine takes a moment to start, so one instance is kept for the visit
 * and reused for every receipt. Its progress goes to whichever read is current.
 */
let engine: Promise<OcrWorker> | null = null;
let report: (fraction: number, label: string) => void = () => undefined;

function getEngine(): Promise<OcrWorker> {
  engine ??= createOcrWorker({ onProgress: (fraction, label) => report(fraction, label) }).catch(
    (error: unknown) => {
      engine = null;
      throw error;
    },
  );
  return engine;
}

export type Progress = (fraction: number | null, label: string) => void;
export type Recognition = { text: string; confidence: number };

/**
 * The engine is given a PNG the browser drew, never the file: the browser turns
 * the photo upright as the camera recorded it, opens every format it can, and
 * the picture is scaled down to a size a phone can hold.
 */
async function drawForEngine(file: File, signal: AbortSignal): Promise<Uint8Array> {
  const bitmap = await decodeBitmap(file, { signal });
  try {
    signal.throwIfAborted();
    const size = recognitionSize(bitmap);
    // White behind transparent areas, like the paper.
    const canvas = renderScaled(bitmap, size.width, size.height, { background: '#ffffff' });
    try {
      return await readBytes(await canvasToBlob(canvas, 'image/png'));
    } finally {
      // A phone counts a canvas against its budget until it is collected; free it now, so
      // that a queue of photos does not run out of canvas memory.
      releaseCanvas(canvas);
    }
  } finally {
    bitmap.close();
  }
}

export async function readReceipt(
  file: File,
  signal: AbortSignal,
  progress: Progress,
): Promise<Recognition> {
  progress(null, s.preparingPhoto);
  const image = await drawForEngine(file, signal);
  signal.throwIfAborted();

  report = (fraction, label) => progress(fraction, label);
  progress(null, s.loadingEngine);
  const worker = await getEngine();
  signal.throwIfAborted();

  // The engine cannot drop a picture part-way, so stopping a read stops the
  // engine itself. The next read starts a fresh one.
  const stop = () => {
    engine = null;
    void worker.terminate();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    // Bytes go to the engine's worker at once; a Blob would first be read there,
    // and stopping during that read throws where nothing can catch it.
    const { data } = await worker.recognize(image as Buffer);
    signal.throwIfAborted();
    return { text: data.text, confidence: data.confidence };
  } catch (cause) {
    signal.throwIfAborted();
    throw recognitionError(cause);
  } finally {
    signal.removeEventListener('abort', stop);
    report = () => undefined;
  }
}
