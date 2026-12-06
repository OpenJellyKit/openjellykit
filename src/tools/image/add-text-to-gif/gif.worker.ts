import type { GifFile } from '@/engines/gif-decode';
import { exposeWorker, transfer } from '@/lib/worker';
import {
  addTextToGif,
  previewFrame,
  readEditableGif,
  summarize,
  type GifSummary,
  type JobReport,
  type JobSettings,
  type StampImage,
} from './logic';

/** The GIF the preview is showing, read once so each frame asked for costs only its composing. */
let opened: GifFile | null = null;

function open(bytes: Uint8Array): GifSummary {
  opened = null;
  opened = readEditableGif(bytes);
  return summarize(opened);
}

/** One frame of the opened GIF as a viewer shows it, on `background`. */
function frame(index: number, background: string): Uint8ClampedArray | null {
  if (!opened) return null;
  const rgba = previewFrame(opened, index, background);
  return transfer(rgba, [rgba.buffer]);
}

/** Composing and encoding every frame is the slow part, so it runs here, off the page. */
async function run(
  bytes: Uint8Array,
  settings: JobSettings,
  stamp: StampImage,
  onProgress: (fraction: number, frame: number | null) => void,
): Promise<{ bytes: Uint8Array; report: JobReport }> {
  const result = await addTextToGif(bytes, settings, stamp, {
    onProgress: (fraction, frame) => void onProgress(fraction, frame),
  });
  return transfer(result, [result.bytes.buffer]);
}

const api = { open, frame, run };
export type GifWorkerApi = typeof api;
exposeWorker(api);
