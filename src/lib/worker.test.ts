import { expose } from 'comlink';
import { afterEach, describe, expect, it } from 'vitest';
import { isAbortError, isToolError } from './errors';
import { createWorkerClient } from './worker';

type Api = { echo(value: string): string; never(): Promise<string> };

const api: Api = {
  echo: (value) => value,
  never: () => new Promise(() => {}),
};

/** A stand-in for a Worker: Comlink talks to `api` over a real MessageChannel. */
class FakeWorker extends EventTarget {
  readonly channel = new MessageChannel();
  terminated = false;

  constructor() {
    super();
    expose(api, this.channel.port2);
    this.channel.port1.onmessage = (event) =>
      this.dispatchEvent(new MessageEvent('message', { data: event.data }));
  }

  postMessage(message: unknown, transfer: Transferable[] = []) {
    this.channel.port1.postMessage(message, transfer);
  }

  terminate() {
    this.terminated = true;
    this.channel.port1.close();
    this.channel.port2.close();
  }
}

const spawned: FakeWorker[] = [];

function client() {
  return createWorkerClient<Api>(() => {
    const worker = new FakeWorker();
    spawned.push(worker);
    return worker as unknown as Worker;
  });
}

/** Settles within a short time, or fails the test instead of hanging. */
function settles<R>(promise: Promise<R>): Promise<R> {
  return Promise.race([
    promise,
    new Promise<R>((_, reject) =>
      setTimeout(() => reject(new Error('still pending after 1 s')), 1000),
    ),
  ]);
}

afterEach(() => {
  for (const worker of spawned.splice(0)) worker.terminate();
});

describe('createWorkerClient', () => {
  it('resolves a call', async () => {
    expect(await client().run((remote) => remote.echo('hi'))).toBe('hi');
  });

  it('rejects calls in flight with a ToolError when the worker fails to load or crashes', async () => {
    const worker = client();
    const pending = worker.run((remote) => remote.never());
    spawned[0]!.dispatchEvent(new Event('error'));
    const error = await settles(pending).catch((reason: unknown) => reason);
    expect(isToolError(error)).toBe(true);
    expect((error as Error).message).toMatch(/stopped unexpectedly/);
    expect(spawned[0]!.terminated).toBe(true);
    // The next call starts a fresh worker.
    expect(await worker.run((remote) => remote.echo('again'))).toBe('again');
    expect(spawned).toHaveLength(2);
  });

  it('rejects with a ToolError on a message that cannot be read', async () => {
    const worker = client();
    const pending = worker.run((remote) => remote.never());
    spawned[0]!.dispatchEvent(new Event('messageerror'));
    const error = await settles(pending).catch((reason: unknown) => reason);
    expect(isToolError(error)).toBe(true);
  });

  it('rejects with a ToolError when the worker cannot be created', async () => {
    const worker = createWorkerClient<Api>(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const error = await settles(worker.run((remote) => remote.echo('x'))).catch(
      (reason: unknown) => reason,
    );
    expect(isToolError(error)).toBe(true);
  });

  it('settles every other call when one call is cancelled', async () => {
    const worker = client();
    const controller = new AbortController();
    const first = worker.run((remote) => remote.never(), controller.signal);
    const second = worker.run((remote) => remote.never());
    controller.abort();
    const [a, b] = await Promise.all([
      settles(first).catch((reason: unknown) => reason),
      settles(second).catch((reason: unknown) => reason),
    ]);
    expect(isAbortError(a)).toBe(true);
    expect(isToolError(b)).toBe(true);
  });

  it('rejects every call cancelled by one signal with an AbortError', async () => {
    const worker = client();
    const controller = new AbortController();
    const first = worker.run((remote) => remote.never(), controller.signal);
    const second = worker.run((remote) => remote.never(), controller.signal);
    controller.abort();
    const [a, b] = await Promise.all([
      settles(first).catch((reason: unknown) => reason),
      settles(second).catch((reason: unknown) => reason),
    ]);
    expect(isAbortError(a)).toBe(true);
    expect(isAbortError(b)).toBe(true);
  });

  it('rejects calls in flight with an AbortError on terminate()', async () => {
    const worker = client();
    const pending = worker.run((remote) => remote.never());
    worker.terminate();
    worker.terminate();
    const error = await settles(pending).catch((reason: unknown) => reason);
    expect(isAbortError(error)).toBe(true);
  });

  it('ignores events from a worker it has already replaced', async () => {
    const worker = client();
    const controller = new AbortController();
    const first = worker.run((remote) => remote.never(), controller.signal);
    controller.abort();
    await first.catch(() => {});
    const pending = worker.run((remote) => remote.echo('fresh'));
    spawned[0]!.dispatchEvent(new Event('error'));
    expect(await settles(pending)).toBe('fresh');
  });
});
