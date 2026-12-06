import { describe, expect, it } from 'vitest';
import { createRenderQueue, type RenderJob } from './render-queue';

/** A queue whose jobs finish only when the test says so. */
function harness(concurrency: number) {
  const started: string[] = [];
  const cancelled: string[] = [];
  const finishers = new Map<string, () => void>();
  const queue = createRenderQueue<string>({
    concurrency,
    start(key): RenderJob {
      started.push(key);
      let finish = (): void => undefined;
      const done = new Promise<void>((resolve) => {
        finish = resolve;
      });
      finishers.set(key, finish);
      return {
        done,
        cancel() {
          cancelled.push(key);
          finish();
        },
      };
    },
  });
  const finish = async (key: string): Promise<void> => {
    finishers.get(key)?.();
    await Promise.resolve();
    await Promise.resolve();
  };
  return { queue, started, cancelled, finish };
}

describe('createRenderQueue', () => {
  it('draws a batch in the order given, a few at a time', async () => {
    const { queue, started, finish } = harness(2);
    queue.request(['a', 'b', 'c', 'd']);
    expect(started).toEqual(['a', 'b']);
    await finish('a');
    expect(started).toEqual(['a', 'b', 'c']);
    await finish('b');
    await finish('c');
    await finish('d');
    expect(started).toEqual(['a', 'b', 'c', 'd']);
    expect(queue.size).toBe(0);
  });

  it('puts the newest batch ahead of what is still waiting', async () => {
    const { queue, started, finish } = harness(1);
    queue.request(['a', 'b', 'c']);
    queue.request(['x', 'y']);
    await finish('a');
    await finish('x');
    await finish('y');
    await finish('b');
    expect(started).toEqual(['a', 'x', 'y', 'b', 'c']);
  });

  it('does not queue a key twice', async () => {
    const { queue, started, finish } = harness(1);
    queue.request(['a', 'b', 'b']);
    queue.request(['b', 'a']);
    expect(queue.size).toBe(2);
    await finish('a');
    await finish('b');
    expect(started).toEqual(['a', 'b']);
  });

  it('drops a page that left before its turn', async () => {
    const { queue, started, cancelled, finish } = harness(1);
    queue.request(['a', 'b', 'c']);
    queue.cancel('b');
    expect(queue.has('b')).toBe(false);
    await finish('a');
    expect(started).toEqual(['a', 'c']);
    expect(cancelled).toEqual([]);
  });

  it('stops a page that left while it was being drawn, and moves on', () => {
    const { queue, started, cancelled } = harness(1);
    queue.request(['a', 'b']);
    queue.cancel('a');
    expect(cancelled).toEqual(['a']);
    expect(started).toEqual(['a', 'b']);
  });

  it('can draw a page again after it was stopped', async () => {
    const { queue, started, finish } = harness(1);
    queue.request(['a']);
    queue.cancel('a');
    queue.request(['a']);
    expect(started).toEqual(['a', 'a']);
    await finish('a');
    expect(queue.size).toBe(0);
  });

  it('clears everything at once', () => {
    const { queue, started, cancelled } = harness(2);
    queue.request(['a', 'b', 'c', 'd']);
    queue.clear();
    expect(cancelled.sort()).toEqual(['a', 'b']);
    expect(queue.size).toBe(0);
    expect(started).toEqual(['a', 'b']);
  });

  it('survives a job that fails to start and one that rejects', async () => {
    const started: string[] = [];
    const queue = createRenderQueue<string>({
      concurrency: 1,
      start(key) {
        started.push(key);
        if (key === 'bad') throw new Error('no canvas');
        return { cancel: () => undefined, done: Promise.reject(new Error('render failed')) };
      },
    });
    queue.request(['bad', 'a', 'b']);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toEqual(['bad', 'a', 'b']);
    expect(queue.size).toBe(0);
  });

  it('follows a limit that changes, once poked', async () => {
    let limit = 1;
    const started: string[] = [];
    const finishers = new Map<string, () => void>();
    const queue = createRenderQueue<string>({
      concurrency: () => limit,
      start(key) {
        started.push(key);
        return {
          cancel: () => undefined,
          done: new Promise<void>((resolve) => finishers.set(key, resolve)),
        };
      },
    });
    queue.request(['a', 'b', 'c']);
    expect(started).toEqual(['a']);
    limit = 2;
    // Nothing starts by itself: the queue is told when there is room for more.
    expect(started).toEqual(['a']);
    queue.poke();
    expect(started).toEqual(['a', 'b']);
    limit = 1;
    finishers.get('a')?.();
    await Promise.resolve();
    await Promise.resolve();
    // One is still running and the limit is one again, so the third waits.
    expect(started).toEqual(['a', 'b']);
    finishers.get('b')?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(started).toEqual(['a', 'b', 'c']);
  });

  it('starts nothing while the limit is none, and catches up when poked', () => {
    let limit = 0;
    const started: string[] = [];
    const queue = createRenderQueue<string>({
      concurrency: () => limit,
      start(key) {
        started.push(key);
        return { cancel: () => undefined, done: new Promise<void>(() => undefined) };
      },
    });
    queue.request(['a', 'b', 'c']);
    queue.cancel('b');
    expect(started).toEqual([]);
    expect(queue.size).toBe(2);
    limit = 2;
    queue.poke();
    expect(started).toEqual(['a', 'c']);
  });

  it('treats a concurrency below one as one', () => {
    const { queue, started } = harness(0);
    queue.request(['a', 'b']);
    expect(started).toEqual(['a']);
  });

  it('keeps up with a thousand pages flying past', async () => {
    const { queue, started, cancelled, finish } = harness(2);
    for (let page = 0; page < 1000; page += 1) {
      queue.request([`p${page}`]);
      // Each page leaves the screen as the next arrives.
      if (page > 0) queue.cancel(`p${page - 1}`);
    }
    expect(queue.size).toBe(1);
    expect(cancelled).toHaveLength(999);
    await finish('p999');
    expect(queue.size).toBe(0);
    expect(started).toContain('p999');
  });
});
