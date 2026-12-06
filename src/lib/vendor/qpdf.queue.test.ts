import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isToolError } from '../errors';
import type { QpdfRun, QpdfWorkerMessage, QpdfWorkerRequest } from './qpdf-jobs';
import { check, decrypt, runQpdf } from './qpdf';
import { s } from '@/strings/vendor/qpdf';

/*
 * runQpdf's own work, with a stand-in for the worker: one job at a time, a
 * fresh worker per job ended when it is done, cancellation at every stage,
 * and a failed or cancelled job never holding up the next. The real worker
 * and engine are tested in qpdf.test.ts and e2e/dependencies/qpdf.check.ts.
 */

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<QpdfWorkerMessage>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  request: QpdfWorkerRequest | null = null;
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: QpdfWorkerRequest) {
    this.request = request;
  }
  terminate() {
    this.terminated = true;
  }
  send(message: QpdfWorkerMessage) {
    this.onmessage?.({ data: message } as MessageEvent<QpdfWorkerMessage>);
  }
  finish(run: Partial<QpdfRun>) {
    this.send({ type: 'done', run: { code: 0, stdout: [], stderr: [], ...run } });
  }
  fail(message?: string) {
    this.onerror?.({ message, preventDefault() {} } as ErrorEvent);
  }
}

const REPORT = JSON.stringify({ encrypt: { encrypted: false } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('runQpdf', () => {
  it('runs one job at a time, each in a worker of its own that is ended afterwards', async () => {
    const first = runQpdf({ args: check(), input: new Uint8Array([1]) });
    const second = runQpdf({ args: check(), input: new Uint8Array([2]) });
    await settle();
    expect(FakeWorker.all).toHaveLength(1);
    FakeWorker.all[0]!.finish({ stdout: [REPORT] });
    expect((await first).encrypted).toBe(false);
    await settle();
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    FakeWorker.all[1]!.finish({ stdout: [REPORT] });
    expect((await second).encrypted).toBe(false);
    expect(FakeWorker.all[1]!.terminated).toBe(true);
  });

  it('gives up a waiting job at once, and never starts it', async () => {
    const running = runQpdf({ args: check(), input: new Uint8Array([1]) });
    const controller = new AbortController();
    const waiting = outcome(
      runQpdf({ args: check(), input: new Uint8Array([2]), signal: controller.signal }),
    );
    const after = runQpdf({ args: check(), input: new Uint8Array([3]) });
    await settle();
    controller.abort();
    expect(await waiting).toEqual({ error: expect.objectContaining({ name: 'AbortError' }) });

    FakeWorker.all[0]!.finish({ stdout: [REPORT] });
    await running;
    await settle();
    // The cancelled job was skipped: the next worker is the third job's.
    expect(FakeWorker.all).toHaveLength(2);
    expect(FakeWorker.all[1]!.request?.argv.at(-1)).toBe('/input.pdf');
    FakeWorker.all[1]!.finish({ stdout: [REPORT] });
    expect((await after).encrypted).toBe(false);
  });

  it('ends the worker of a running job that is cancelled, and goes on to the next', async () => {
    const controller = new AbortController();
    const progress: number[] = [];
    const running = outcome(
      runQpdf({
        args: check(),
        input: new Uint8Array([1]),
        signal: controller.signal,
        onProgress: (fraction) => progress.push(fraction),
      }),
    );
    const next = runQpdf({ args: check(), input: new Uint8Array([2]) });
    await settle();
    controller.abort();
    expect(await running).toEqual({ error: expect.objectContaining({ name: 'AbortError' }) });
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    expect(progress).toEqual([]);
    await settle();
    FakeWorker.all[1]!.finish({ stdout: [REPORT] });
    expect((await next).encrypted).toBe(false);
  });

  it('refuses a job whose signal is already aborted without starting a worker', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await outcome(
      runQpdf({ args: check(), input: new Uint8Array([1]), signal: controller.signal }),
    );
    expect(result).toEqual({ error: expect.objectContaining({ name: 'AbortError' }) });
    await settle();
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('turns a worker that fails to load into plain words, and the queue carries on', async () => {
    const failed = outcome(runQpdf({ args: decrypt(), input: new Uint8Array([1]) }));
    const next = runQpdf({ args: check(), input: new Uint8Array([2]) });
    await settle();
    FakeWorker.all[0]!.fail();
    const result = await failed;
    expect(isToolError((result as { error: unknown }).error)).toBe(true);
    expect((result as { error: Error }).error.message).toBe(s.startFailed);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    await settle();
    FakeWorker.all[1]!.finish({ stdout: [REPORT] });
    expect((await next).encrypted).toBe(false);
  });

  it('passes progress on while the job runs', async () => {
    const progress: number[] = [];
    const job = runQpdf({
      args: decrypt(),
      input: new Uint8Array([1]),
      onProgress: (fraction) => progress.push(fraction),
    });
    await settle();
    FakeWorker.all[0]!.send({ type: 'progress', fraction: 0.25 });
    FakeWorker.all[0]!.send({ type: 'progress', fraction: 1 });
    FakeWorker.all[0]!.finish({ output: new Uint8Array([9]) });
    expect(await job).toEqual(new Uint8Array([9]));
    expect(progress).toEqual([0.25, 1]);
  });

  it('refuses a password it cannot pass to qpdf before starting a worker', async () => {
    const result = await outcome(
      runQpdf({ args: check(), input: new Uint8Array([1]), password: 'a\u0000b' }),
    );
    expect((result as { error: Error }).error.message).toBe(s.passwordHasNul);
    expect(FakeWorker.all).toHaveLength(0);
  });
});
