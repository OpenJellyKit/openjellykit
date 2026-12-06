/**
 * qpdf (PDF encryption, decryption and permissions), self-hosted.
 *
 *   import { encrypt, runQpdf } from '@/lib/vendor/qpdf';
 *
 *   const locked = await runQpdf({
 *     args: encrypt({ userPassword, ownerPassword, bits: 256, permissions: { printing: 'none' } }),
 *     input: file,
 *     signal,
 *     onProgress: (fraction) => progress(fraction),
 *   });
 *
 * Jobs: `encrypt(…)` and `decrypt({ password })` resolve to the new file's
 * bytes; `check()` resolves to a `QpdfReport` (encrypted or not, which
 * password matched, the permissions). Pass `password` beside `encrypt` or
 * `check` to open a file that is already protected.
 *
 * Every job runs in a worker of its own, one at a time, and the worker is
 * ended when the job is: that is how its memory is given back, and how a job
 * is cancelled. Expected failures are `ToolError`s in plain words (wrong or
 * missing password, damaged file, out of memory). The first job downloads the
 * engine, about 1.4 MB.
 */
import { abortError } from '../errors';
import {
  checkResult,
  qpdfArgv,
  writeResult,
  type QpdfCheckJob,
  type QpdfJob,
  type QpdfReport,
  type QpdfRun,
  type QpdfWorkerMessage,
  type QpdfWorkerRequest,
  type QpdfWriteJob,
} from './qpdf-jobs';
import { absoluteVendorUrl, vendorUrls } from './urls';
import { s } from '@/strings/vendor/qpdf';

export { ALL_PERMISSIONS, check, decrypt, encrypt } from './qpdf-jobs';
export type {
  QpdfCheckJob,
  QpdfDecryptJob,
  QpdfEncryptJob,
  QpdfJob,
  QpdfPermissions,
  QpdfReport,
  QpdfWriteJob,
} from './qpdf-jobs';

export type RunQpdfOptions<J extends QpdfJob> = {
  /** The job: `encrypt(…)`, `decrypt(…)` or `check()`. */
  args: J;
  /** The PDF. It is copied to the worker; yours is left as it was. */
  input: Blob | Uint8Array;
  /** Opens an input that is already protected (for `encrypt` and `check`). */
  password?: string;
  signal?: AbortSignal;
  /** 0 to 1, as the output is written. */
  onProgress?: (fraction: number) => void;
};

/** Jobs wait for the one before them: each may need as much memory as the browser allows. */
let queue: Promise<unknown> = Promise.resolve();

export function runQpdf(options: RunQpdfOptions<QpdfCheckJob>): Promise<QpdfReport>;
export function runQpdf(options: RunQpdfOptions<QpdfWriteJob>): Promise<Uint8Array>;
export function runQpdf(options: RunQpdfOptions<QpdfJob>): Promise<Uint8Array | QpdfReport> {
  const { args: job, password, signal } = options;
  if (signal?.aborted) return Promise.reject(abortError());
  let argv: string[];
  try {
    argv = qpdfArgv(job, password);
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error(String(error)));
  }

  const turn = queue.then(async () => {
    if (signal?.aborted) throw abortError();
    const run = await runInWorker(argv, options);
    return job.kind === 'check' ? checkResult(job, run, password) : writeResult(job, run, password);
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

function runInWorker(argv: string[], options: RunQpdfOptions<QpdfJob>): Promise<QpdfRun> {
  const { signal, onProgress } = options;
  const worker = new Worker(new URL('./qpdf.worker.ts', import.meta.url), { type: 'module' });
  return new Promise<QpdfRun>((resolve, reject) => {
    const finish = () => {
      worker.terminate();
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      finish();
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    worker.onmessage = (event: MessageEvent<QpdfWorkerMessage>) => {
      const message = event.data;
      if (message.type === 'progress') {
        onProgress?.(message.fraction);
        return;
      }
      finish();
      resolve(message.run);
    };
    // The worker script itself failed to load or run: report it as a start
    // failure, which the result readers turn into words.
    worker.onerror = (event) => {
      event.preventDefault();
      finish();
      resolve({
        code: null,
        stdout: [],
        stderr: [],
        crash: { stage: 'start', message: event.message || s.workerStopped },
      });
    };
    worker.onmessageerror = () => {
      finish();
      resolve({
        code: null,
        stdout: [],
        stderr: [],
        crash: { stage: 'run', message: s.resultLost },
      });
    };

    const request: QpdfWorkerRequest = {
      argv,
      input: options.input,
      readOutput: options.args.kind !== 'check',
      scriptUrl: absoluteVendorUrl(vendorUrls.qpdf.script),
      wasmUrl: absoluteVendorUrl(vendorUrls.qpdf.wasm),
    };
    worker.postMessage(request);
  });
}
