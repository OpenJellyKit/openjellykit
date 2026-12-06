import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAbortError, isToolError, type ToolError } from '../errors';
import { decodeHeif, HEIF_MAX_PIXELS } from './heif';
import type { HeifWorkerMessage, HeifWorkerRequest } from './heif-protocol';
import { s } from '@/strings/vendor/heif';

/*
 * decodeHeif's own work, with a stand-in for the worker: one job at a time,
 * a fresh worker per job ended when it is done, the caller's bytes left
 * alone, cancellation, and every failure in plain words. The real decoder is
 * tested in heif-decode.test.ts, and in a browser in e2e/dependencies/heif.check.ts.
 */

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<HeifWorkerMessage>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  request: HeifWorkerRequest | null = null;
  transfer: Transferable[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: HeifWorkerRequest, transfer: Transferable[]) {
    this.request = request;
    this.transfer = transfer;
  }
  terminate() {
    this.terminated = true;
  }
  send(message: HeifWorkerMessage) {
    this.onmessage?.({ data: message } as MessageEvent<HeifWorkerMessage>);
  }
  finish() {
    this.send({
      type: 'done',
      images: [
        { width: 1, height: 1, data: new Uint8ClampedArray(4), primary: true, alpha: false },
      ],
    });
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
async function failureOf(promise: Promise<unknown>): Promise<ToolError> {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isToolError(error)) throw new Error(`expected a ToolError, got ${String(error)}`);
  return error;
}

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('decodeHeif', () => {
  it('sends a copy of the file and the engine’s addresses, and returns the images', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const result = decodeHeif(bytes, { primaryOnly: true });
    await settle();
    const worker = FakeWorker.all[0]!;
    expect(worker.request).toEqual({
      scriptUrl: 'http://localhost/vendor/heif/libheif.js',
      wasmUrl: 'http://localhost/vendor/heif/libheif.wasm',
      bytes: new Uint8Array([1, 2, 3]),
      options: { primaryOnly: true },
    });
    expect(worker.request!.bytes.buffer).not.toBe(bytes.buffer);
    expect(worker.transfer).toEqual([worker.request!.bytes.buffer]);
    worker.finish();
    expect((await result)[0]).toMatchObject({ width: 1, primary: true });
    expect(worker.terminated).toBe(true);
    expect([...bytes]).toEqual([1, 2, 3]);
  });

  it('takes an ArrayBuffer too', async () => {
    const result = decodeHeif(new Uint8Array([9]).buffer);
    await settle();
    expect(FakeWorker.all[0]!.request!.bytes).toEqual(new Uint8Array([9]));
    FakeWorker.all[0]!.finish();
    await result;
  });

  it('runs one job at a time, each in a worker of its own', async () => {
    const first = decodeHeif(new Uint8Array([1]));
    const second = decodeHeif(new Uint8Array([2]));
    await settle();
    expect(FakeWorker.all).toHaveLength(1);
    FakeWorker.all[0]!.finish();
    await first;
    await settle();
    expect(FakeWorker.all).toHaveLength(2);
    FakeWorker.all[1]!.finish();
    await second;
    expect(FakeWorker.all.every((worker) => worker.terminated)).toBe(true);
  });

  it('ends the worker when cancelled, gives up a waiting job, and carries on', async () => {
    const controller = new AbortController();
    const running = outcome(decodeHeif(new Uint8Array([1]), { signal: controller.signal }));
    const waitingControl = new AbortController();
    const waiting = outcome(decodeHeif(new Uint8Array([2]), { signal: waitingControl.signal }));
    const after = decodeHeif(new Uint8Array([3]));
    await settle();
    waitingControl.abort();
    controller.abort();
    expect(isAbortError(((await running) as { error: unknown }).error)).toBe(true);
    expect(isAbortError(((await waiting) as { error: unknown }).error)).toBe(true);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    await settle();
    // The waiting job never started a worker; the next one did.
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1]!.request!.bytes).toEqual(new Uint8Array([3]));
    FakeWorker.all[1]!.finish();
    await after;
  });

  it.each([
    ['not-heif', s.notHeif, s.notHeifDetail],
    ['unsupported', s.unsupported, s.unsupportedDetail],
    ['empty', s.empty, undefined],
    ['memory', s.outOfMemory, s.outOfMemoryDetail],
    ['damaged', s.damaged, s.damagedDetail('Unexpected end of file')],
    ['start', s.startFailed, s.startFailedDetail('Unexpected end of file')],
  ] as const)('says what went wrong: %s', async (kind, message, detail) => {
    const result = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[0]!.send({ type: 'failed', kind, reason: 'Unexpected end of file', pixels: 0 });
    const error = await failureOf(result);
    expect([error.message, error.detail]).toEqual([message, detail]);
  });

  it('names the size of an image over the ceiling, in megapixels', async () => {
    const result = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[0]!.send({ type: 'failed', kind: 'too-large', reason: '', pixels: 100_000_000 });
    const error = await failureOf(result);
    expect(error.message).toBe(s.tooLarge);
    expect(error.detail).toBe(s.tooLargeDetail(100, 67.1));
    expect(HEIF_MAX_PIXELS).toBe(67_108_864);
  });

  it('names the ceiling the caller set, and no size it does not know', async () => {
    const lowered = decodeHeif(new Uint8Array([1]), { maxPixels: 12_000_000 });
    await settle();
    FakeWorker.all[0]!.send({ type: 'failed', kind: 'too-large', reason: '', pixels: 20_000_000 });
    expect((await failureOf(lowered)).detail).toBe(s.tooLargeDetail(20, 12));

    // libheif's own security limits report no pixel count: say nothing of one.
    const unknown = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[1]!.send({
      type: 'failed',
      kind: 'too-large',
      reason: 'Security limit exceeded',
      pixels: 0,
    });
    const error = await failureOf(unknown);
    expect(error.message).toBe(s.tooLarge);
    expect(error.detail).toBeUndefined();
  });

  it('says so when the worker cannot start or its result is lost', async () => {
    const broken = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[0]!.onerror?.({ message: '', preventDefault() {} } as ErrorEvent);
    expect((await failureOf(broken)).detail).toBe(s.workerStopped);
    const lost = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[1]!.onmessageerror?.();
    expect((await failureOf(lost)).detail).toBe(s.resultLost);

    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new DOMException('Blocked by CSP', 'SecurityError');
        }
      },
    );
    const blocked = await failureOf(decodeHeif(new Uint8Array([1])));
    expect(blocked.message).toBe(s.startFailed);
    expect(blocked.detail).toBe(s.startFailedDetail('Blocked by CSP'));

    // The queue still runs later jobs once Worker works again.
    vi.stubGlobal('Worker', FakeWorker);
    const next = decodeHeif(new Uint8Array([2]));
    await settle();
    FakeWorker.all.at(-1)!.finish();
    await expect(next).resolves.toHaveLength(1);
  });

  it('blames the connection with a retryable error when the engine cannot load offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const expected = s.offlineFirstRun(1);

    const startFail = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[0]!.send({ type: 'failed', kind: 'start', reason: 'fetch failed', pixels: 0 });
    const startError = await failureOf(startFail);
    expect(startError.message).toBe(expected);
    expect(startError.retry).toBe(true);

    const workerFail = decodeHeif(new Uint8Array([1]));
    await settle();
    FakeWorker.all[1]!.onerror?.({ message: '', preventDefault() {} } as ErrorEvent);
    const workerError = await failureOf(workerFail);
    expect(workerError.message).toBe(expected);
    expect(workerError.retry).toBe(true);

    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('offline');
        }
      },
    );
    const ctorError = await failureOf(decodeHeif(new Uint8Array([1])));
    expect(ctorError.message).toBe(expected);
    expect(ctorError.retry).toBe(true);
  });
});
