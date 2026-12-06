/**
 * HEIF and HEIC decoding with libheif, self-hosted.
 *
 *   import { decodeHeif } from '@/lib/vendor/heif';
 *
 *   const [primary, ...others] = await decodeHeif(bytes, { signal });
 *   const image = new ImageData(primary.data, primary.width, primary.height);
 *
 * Resolves to every top-level image in the file, the primary first, each as
 * RGBA pixels (`{ width, height, data, primary, alpha }`); `primaryOnly: true`
 * decodes the primary alone. The file's rotation, mirroring and crop are
 * applied, so the pixels are upright. It decodes HEVC-coded files (HEIC, the
 * photos phones save); a HEIF file in another coding is refused in words.
 *
 * At most HEIF_MAX_PIXELS pixels (8192 x 8192, about 67 megapixels) are
 * decoded per call, all images together, and a file over that is refused
 * before any is decoded. A tool still declares its own file size limit in
 * meta.ts: the pixels take four bytes each, on top of the file itself.
 *
 * Every job runs in a worker of its own, one at a time, and the worker is
 * ended when the job is: that frees the decoder's memory, and is how a job is
 * cancelled. Expected failures are `ToolError`s. The first job downloads the
 * decoder, about 1.5 MB.
 *
 * libheif and libde265 are under the GNU LGPL. They are served as their own
 * unmodified files and loaded by URL in the worker; never import their npm
 * package (a test and the build both fail if anything does).
 */
import { abortError, ToolError } from '../errors';
import { ENGINE_DOWNLOAD_MB, engineUnavailable } from './engine-size';
import { effectiveMaxPixels, type DecodeOptions, type HeifImage } from './heif-decode';
import type { HeifWorkerMessage, HeifWorkerRequest } from './heif-protocol';
import { absoluteVendorUrl, vendorUrls } from './urls';
import { s } from '@/strings/vendor/heif';

export { HEIF_MAX_PIXELS } from './heif-decode';
export type { HeifImage } from './heif-decode';

export type DecodeHeifOptions = DecodeOptions & { signal?: AbortSignal };

/** Jobs wait for the one before them: each may need as much memory as the browser allows. */
let queue: Promise<unknown> = Promise.resolve();

export function decodeHeif(
  bytes: Uint8Array | ArrayBuffer,
  options: DecodeHeifOptions = {},
): Promise<HeifImage[]> {
  const { signal, ...decode } = options;
  if (signal?.aborted) return Promise.reject(abortError());
  const turn = queue.then(() => {
    if (signal?.aborted) throw abortError();
    return runInWorker(bytes, decode, signal);
  });
  queue = turn.catch(() => undefined);

  if (!signal) return turn;
  // A job still waiting its turn is given up at once, not when its turn comes.
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    turn.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

const megapixels = (pixels: number) => Math.round(pixels / 100_000) / 10;

function failure(
  message: Extract<HeifWorkerMessage, { type: 'failed' }>,
  /** The ceiling this job had: the caller's, when lower than HEIF_MAX_PIXELS. */
  limit: number,
): ToolError {
  switch (message.kind) {
    case 'not-heif':
      return new ToolError(s.notHeif, { detail: s.notHeifDetail });
    case 'unsupported':
      return new ToolError(s.unsupported, { detail: s.unsupportedDetail });
    case 'empty':
      return new ToolError(s.empty);
    case 'too-large':
      // libheif's own security limits stop a file without saying how many pixels it holds.
      return message.pixels > 0
        ? new ToolError(s.tooLarge, {
            detail: s.tooLargeDetail(megapixels(message.pixels), megapixels(limit)),
          })
        : new ToolError(s.tooLarge);
    case 'memory':
      return new ToolError(s.outOfMemory, { detail: s.outOfMemoryDetail });
    case 'start':
      return engineUnavailable(
        s.offlineFirstRun(ENGINE_DOWNLOAD_MB.heif),
        () => new ToolError(s.startFailed, { detail: s.startFailedDetail(message.reason) }),
        message.reason,
      );
    default:
      return new ToolError(s.damaged, { detail: s.damagedDetail(message.reason) });
  }
}

function runInWorker(
  bytes: Uint8Array | ArrayBuffer,
  options: DecodeOptions,
  signal: AbortSignal | undefined,
): Promise<HeifImage[]> {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./heif.worker.ts', import.meta.url), { type: 'module' });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return Promise.reject(
      engineUnavailable(
        s.offlineFirstRun(ENGINE_DOWNLOAD_MB.heif),
        () => new ToolError(s.startFailed, { detail: s.startFailedDetail(reason), cause }),
        cause,
      ),
    );
  }
  return new Promise<HeifImage[]>((resolve, reject) => {
    let settled = false;
    const finish = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
      outcome();
    };
    const onAbort = () => finish(() => reject(abortError()));
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<HeifWorkerMessage>) => {
      const message = event.data;
      const limit = effectiveMaxPixels(options.maxPixels);
      finish(() =>
        message.type === 'done' ? resolve(message.images) : reject(failure(message, limit)),
      );
    };
    // The worker script itself failed to load or run.
    worker.onerror = (event) => {
      event.preventDefault();
      finish(() =>
        reject(
          engineUnavailable(
            s.offlineFirstRun(ENGINE_DOWNLOAD_MB.heif),
            () => new ToolError(s.startFailed, { detail: event.message || s.workerStopped }),
            event,
          ),
        ),
      );
    };
    worker.onmessageerror = () =>
      finish(() => reject(new ToolError(s.damaged, { detail: s.resultLost })));

    // A copy goes to the worker, so the caller's bytes are untouched.
    const copy = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes.slice(0));
    const request: HeifWorkerRequest = {
      scriptUrl: absoluteVendorUrl(vendorUrls.heif.script),
      wasmUrl: absoluteVendorUrl(vendorUrls.heif.wasm),
      bytes: copy,
      options,
    };
    worker.postMessage(request, [copy.buffer]);
  });
}
