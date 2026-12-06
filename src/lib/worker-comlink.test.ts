import { expose } from 'comlink';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Api = {
  size(buffer: ArrayBuffer): number;
  report(callback: (value: number) => void): Promise<void>;
};

const api: Api = {
  size: (buffer) => buffer.byteLength,
  report: async (callback) => {
    await callback(7);
  },
};

/** A stand-in for a Worker: Comlink talks to `api` over a real MessageChannel. */
class FakeWorker extends EventTarget {
  readonly channel = new MessageChannel();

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
    this.channel.port1.close();
    this.channel.port2.close();
  }
}

const spawned: FakeWorker[] = [];

/**
 * The page's side of `@/lib/worker` as a page first meets it: Comlink not loaded yet. (The
 * barrel would also evaluate the worker side, which imports Comlink at once.)
 */
async function freshWorkerModule() {
  vi.resetModules();
  const { createWorkerClient } = await import('./worker-client');
  const { comlinkNow, transfer, workerCallback } = await import('./worker-comlink');
  expect(comlinkNow()).toBeNull();
  const client = createWorkerClient<Api>(() => {
    const worker = new FakeWorker();
    spawned.push(worker);
    return worker as unknown as Worker;
  });
  return { client, transfer, workerCallback };
}

afterEach(() => {
  vi.doUnmock('comlink');
  for (const worker of spawned.splice(0)) worker.terminate();
});

describe('Comlink loaded on first use', () => {
  it('moves a buffer marked for transfer before Comlink had loaded', async () => {
    const { client, transfer } = await freshWorkerModule();
    const buffer = new ArrayBuffer(8);
    const marked = transfer(buffer, [buffer]);
    expect(await client.run((remote) => remote.size(marked))).toBe(8);
    // Moved, not copied: the page's copy is detached.
    expect(buffer.byteLength).toBe(0);
  });

  it('passes a callback wrapped before Comlink had loaded', async () => {
    const { client, workerCallback } = await freshWorkerModule();
    const seen: number[] = [];
    const callback = workerCallback((value: number) => {
      seen.push(value);
    });
    await client.run((remote) => remote.report(callback));
    expect(seen).toEqual([7]);
  });

  it('starts the worker at once, before Comlink has loaded', async () => {
    const { client } = await freshWorkerModule();
    const pending = client.run((remote) => remote.size(new ArrayBuffer(2)));
    expect(spawned).toHaveLength(1);
    expect(await pending).toBe(2);
  });

  it('rejects with a ToolError when Comlink cannot be loaded, and tries again next time', async () => {
    vi.doMock('comlink', () => {
      throw new Error('offline');
    });
    const { client } = await freshWorkerModule();
    const { isToolError } = await import('./errors');
    const error = await client
      .run((remote) => remote.size(new ArrayBuffer(1)))
      .catch((reason: unknown) => reason);
    expect(isToolError(error)).toBe(true);
    expect((error as Error).message).toMatch(/could not be loaded/);
    vi.doUnmock('comlink');
    expect(await client.run((remote) => remote.size(new ArrayBuffer(3)))).toBe(3);
  });

  it('cancels a call whose signal aborts while Comlink loads', async () => {
    const { client } = await freshWorkerModule();
    const { isAbortError } = await import('./errors');
    const controller = new AbortController();
    const pending = client.run((remote) => remote.size(new ArrayBuffer(1)), controller.signal);
    controller.abort();
    expect(isAbortError(await pending.catch((reason: unknown) => reason))).toBe(true);
  });
});
