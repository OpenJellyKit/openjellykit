import { expose } from 'comlink';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAbortError, isToolError } from './errors';
import { createWorkerClient, type WorkerClientOptions } from './worker';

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

function client(options?: WorkerClientOptions) {
  return createWorkerClient<Api>(() => {
    const worker = new FakeWorker();
    spawned.push(worker);
    return worker as unknown as Worker;
  }, options);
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

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

afterEach(() => {
  vi.unstubAllGlobals();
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

  it('terminates an idle worker after idleMs and respawns cleanly on the next call', async () => {
    const worker = client({ idleMs: 30 });
    expect(await worker.run((remote) => remote.echo('first'))).toBe('first');
    expect(spawned).toHaveLength(1);
    expect(spawned[0]!.terminated).toBe(false);

    await wait(60);
    expect(spawned[0]!.terminated).toBe(true);

    expect(await worker.run((remote) => remote.echo('second'))).toBe('second');
    expect(spawned).toHaveLength(2);
    expect(spawned[1]!.terminated).toBe(false);
    worker.terminate();
  });

  it('resets the idle timer on new activity and does not reclaim while a call is in flight', async () => {
    const worker = client({ idleMs: 50 });
    expect(await worker.run((remote) => remote.echo('one'))).toBe('one');
    await wait(25);
    expect(spawned[0]!.terminated).toBe(false);
    // Activity resets the timer; worker stays reused.
    expect(await worker.run((remote) => remote.echo('two'))).toBe('two');
    expect(spawned).toHaveLength(1);

    // An in-flight call prevents idle reclamation indefinitely.
    const pending = worker.run((remote) => remote.never());
    await wait(80);
    expect(spawned[0]!.terminated).toBe(false);

    worker.terminate();
    await pending.catch(() => {});
  });

  it('disables idle reclamation when idleMs is 0', async () => {
    const worker = client({ idleMs: 0 });
    expect(await worker.run((remote) => remote.echo('stateful'))).toBe('stateful');
    await wait(60);
    expect(spawned[0]!.terminated).toBe(false);
    worker.terminate();
  });

  it('reclaims idle workers on pagehide while leaving busy and opt-out workers alone', async () => {
    const fakeWindow = new EventTarget();
    vi.stubGlobal('window', fakeWindow);

    const idleClient = client({ idleMs: 60_000 });
    const busyClient = client({ idleMs: 60_000 });
    const statefulClient = client({ idleMs: 0 });

    expect(await idleClient.run((remote) => remote.echo('idle'))).toBe('idle');
    const busyPending = busyClient.run((remote) => remote.never());
    expect(await statefulClient.run((remote) => remote.echo('state'))).toBe('state');

    expect(spawned).toHaveLength(3);
    fakeWindow.dispatchEvent(new Event('pagehide'));

    expect(spawned[0]!.terminated).toBe(true);
    expect(spawned[1]!.terminated).toBe(false);
    expect(spawned[2]!.terminated).toBe(false);

    busyClient.terminate();
    statefulClient.terminate();
    await busyPending.catch(() => {});
  });
});
