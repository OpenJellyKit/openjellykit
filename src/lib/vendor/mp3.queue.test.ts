import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canRetry, isAbortError, isToolError, type ToolError } from '../errors';
import { ENGINE_DOWNLOAD_KB } from './engine-size';
import { encodeMp3, lameSettings, mp3Settings, type EncodeMp3Options } from './mp3';
import { BLOCK_SAMPLES, type Mp3WorkerMessage, type Mp3WorkerRequest } from './mp3-protocol';
import { s } from '@/strings/vendor/mp3';

/*
 * encodeMp3's own work, with a stand-in for the worker: the options it
 * refuses, one job at a time, the samples streamed a block at a time with no
 * more than two in flight, cancellation, and failures in plain words. The real
 * encoder is tested in mp3-engine.test.ts, and in a browser in
 * e2e/dependencies/mp3.check.ts.
 */

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: MessageEvent<Mp3WorkerMessage>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  requests: Mp3WorkerRequest[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: Mp3WorkerRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  send(message: Mp3WorkerMessage) {
    this.onmessage?.({ data: message } as MessageEvent<Mp3WorkerMessage>);
  }
  get blocks() {
    return this.requests.filter((request) => request.type === 'block');
  }
  /** Plays the worker's part to the end: ready, every block encoded, done. */
  async complete(samplesPerBlock: number[]) {
    this.send({ type: 'ready' });
    let done = 0;
    for (const count of samplesPerBlock) {
      done += count;
      this.send({ type: 'encoded', samples: done });
    }
    this.send({ type: 'done', mp3: new Uint8Array([0xff, 0xfb]) });
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const outcome = (promise: Promise<unknown>) =>
  promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error }),
  );
const mono = (length: number) => [new Float32Array(length).fill(0.25)];
const job = (extra: Partial<EncodeMp3Options> = {}) =>
  ({ channels: mono(1000), sampleRate: 44100, bitrateKbps: 128, ...extra }) as EncodeMp3Options;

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

describe('the options encodeMp3 takes', () => {
  it('turns them into the encoder’s settings', () => {
    expect(lameSettings(job())).toEqual({
      channels: 1,
      inputSampleRate: 44100,
      outputSampleRate: 44100,
      bitrateKbps: 128,
    });
    expect(lameSettings(job({ bitrateKbps: undefined, quality: 2 }))).toMatchObject({ quality: 2 });
    expect(lameSettings(job({ sampleRate: 96000, bitrateKbps: 500 }))).toMatchObject({
      inputSampleRate: 96000,
      outputSampleRate: 48000,
      bitrateKbps: 320,
    });
    expect(mp3Settings({ sampleRate: 11025, bitrateKbps: 128 })).toEqual({
      sampleRate: 11025,
      bitrateKbps: 64,
    });
    expect(mp3Settings({ sampleRate: 88200 })).toEqual({ sampleRate: 44100 });
  });

  it.each([
    [{ channels: [] }, s.noAudio],
    [{ channels: mono(0) }, s.noAudio],
    [{ channels: [...mono(10), ...mono(10), ...mono(10)] }, s.tooManyChannels(3)],
    [{ channels: [...mono(10), ...mono(11)] }, s.unevenChannels],
    [{ sampleRate: 0 }, s.badSampleRate(0)],
    [{ sampleRate: Number.NaN }, s.badSampleRate(Number.NaN)],
    [{ quality: 3 }, s.badSetting],
    [{ bitrateKbps: undefined }, s.badSetting],
    [{ bitrateKbps: -5 }, s.badBitrate(-5)],
    [{ bitrateKbps: undefined, quality: 10 }, s.badQuality(10)],
    [{ bitrateKbps: undefined, quality: -1 }, s.badQuality(-1)],
  ] as const)('refuses %o in plain words, before any worker starts', async (change, message) => {
    const error = await failureOf(encodeMp3(job(change as Partial<EncodeMp3Options>)));
    expect(error.message).toBe(message);
    expect(FakeWorker.all).toHaveLength(0);
  });
});

describe('encodeMp3', () => {
  it('streams the samples a block at a time, two at most in flight, and leaves them alone', async () => {
    const length = BLOCK_SAMPLES * 3 + 10;
    const left = new Float32Array(length).map((_, index) => index / length);
    const right = left.slice();
    const progress: number[] = [];
    const result = encodeMp3({
      channels: [left, right],
      sampleRate: 48000,
      quality: 4,
      onProgress: (fraction) => progress.push(fraction),
    });
    await settle();
    const worker = FakeWorker.all[0]!;
    expect(worker.requests).toEqual([
      expect.objectContaining({ type: 'start', wasmUrl: 'http://localhost/vendor/mp3/mp3.wasm' }),
    ]);
    worker.send({ type: 'ready' });
    expect(worker.blocks).toHaveLength(2);
    worker.send({ type: 'encoded', samples: BLOCK_SAMPLES });
    expect(worker.blocks).toHaveLength(3);
    worker.send({ type: 'encoded', samples: BLOCK_SAMPLES * 2 });
    worker.send({ type: 'encoded', samples: BLOCK_SAMPLES * 3 });
    worker.send({ type: 'encoded', samples: length });
    expect(worker.requests.at(-1)).toEqual({ type: 'end' });

    const blocks = worker.blocks as Extract<Mp3WorkerRequest, { type: 'block' }>[];
    expect(blocks.map((block) => block.samples[0]!.length)).toEqual([
      BLOCK_SAMPLES,
      BLOCK_SAMPLES,
      BLOCK_SAMPLES,
      10,
    ]);
    expect(blocks[3]!.samples[1]![9]).toBe(left[length - 1]);
    // Copies were sent: the caller's arrays are whole and unchanged.
    expect(blocks[0]!.samples[0]!.buffer).not.toBe(left.buffer);
    expect(left.length).toBe(length);

    worker.send({ type: 'done', mp3: new Uint8Array([1, 2, 3]) });
    expect(await result).toEqual(new Uint8Array([1, 2, 3]));
    expect(progress.at(-1)).toBe(1);
    expect(worker.terminated).toBe(true);
  });

  it('runs one job at a time, each in a worker of its own', async () => {
    const first = encodeMp3(job());
    const second = encodeMp3(job());
    await settle();
    expect(FakeWorker.all).toHaveLength(1);
    await FakeWorker.all[0]!.complete([1000]);
    await first;
    await settle();
    expect(FakeWorker.all).toHaveLength(2);
    await FakeWorker.all[1]!.complete([1000]);
    await second;
    expect(FakeWorker.all.every((worker) => worker.terminated)).toBe(true);
  });

  it('ends the worker at once when cancelled, and the next job still runs', async () => {
    const controller = new AbortController();
    const running = outcome(encodeMp3(job({ signal: controller.signal })));
    const after = encodeMp3(job());
    await settle();
    FakeWorker.all[0]!.send({ type: 'ready' });
    controller.abort();
    const result = (await running) as { error: unknown };
    expect(isAbortError(result.error)).toBe(true);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
    await settle();
    await FakeWorker.all[1]!.complete([1000]);
    await expect(after).resolves.toBeInstanceOf(Uint8Array);
  });

  it('gives up a job still waiting its turn, without starting it', async () => {
    const running = encodeMp3(job());
    const controller = new AbortController();
    const waiting = outcome(encodeMp3(job({ signal: controller.signal })));
    await settle();
    controller.abort();
    expect(isAbortError(((await waiting) as { error: unknown }).error)).toBe(true);
    await FakeWorker.all[0]!.complete([1000]);
    await running;
    await settle();
    expect(FakeWorker.all).toHaveLength(1);
    const aborted = new AbortController();
    aborted.abort();
    expect(
      isAbortError(
        ((await outcome(encodeMp3(job({ signal: aborted.signal })))) as { error: unknown }).error,
      ),
    ).toBe(true);
  });

  it.each([
    [
      { kind: 'start', code: 0, reason: 'Could not load it (404).' },
      s.startFailed,
      s.startFailedDetail('Could not load it (404).'),
    ],
    [{ kind: 'memory', code: 0, reason: 'x' }, s.outOfMemory, s.outOfMemoryDetail],
    [{ kind: 'encode', code: -3, reason: 'x' }, s.failed, s.failedDetail(-3)],
  ] as const)('says what went wrong when the encoder fails (%o)', async (message, text, detail) => {
    const result = encodeMp3(job());
    await settle();
    FakeWorker.all[0]!.send({ type: 'failed', ...message });
    const error = await failureOf(result);
    expect([error.message, error.detail]).toEqual([text, detail]);
    expect(FakeWorker.all[0]!.terminated).toBe(true);
  });

  it('says so when the worker cannot start or its result is lost', async () => {
    const broken = encodeMp3(job());
    await settle();
    FakeWorker.all[0]!.onerror?.({ message: '', preventDefault() {} } as ErrorEvent);
    expect((await failureOf(broken)).detail).toBe(s.workerStopped);

    const lost = encodeMp3(job());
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
    const blocked = await failureOf(encodeMp3(job()));
    expect(blocked.message).toBe(s.startFailed);
    expect(blocked.detail).toBe(s.startFailedDetail('Blocked by CSP'));

    // The queue still runs later jobs once Worker works again.
    vi.stubGlobal('Worker', FakeWorker);
    const next = encodeMp3(job());
    await settle();
    await FakeWorker.all.at(-1)!.complete([1000]);
    await expect(next).resolves.toBeInstanceOf(Uint8Array);
  });

  it('blames the connection and offers retry when startup fails offline, while keeping encode errors intact', async () => {
    vi.stubGlobal('navigator', { onLine: false });

    // Worker startup fetch failure while offline -> retryable offline message.
    const startFail = encodeMp3(job());
    await settle();
    FakeWorker.all.at(-1)!.send({
      type: 'failed',
      kind: 'start',
      code: 0,
      reason: 'Could not load it (offline).',
    });
    const startError = await failureOf(startFail);
    expect(startError.message).toBe(s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3));
    expect(canRetry(startError)).toBe(true);

    // Worker script load error while offline -> retryable offline message.
    const scriptFail = encodeMp3(job());
    await settle();
    FakeWorker.all.at(-1)!.onerror?.({ message: '', preventDefault() {} } as ErrorEvent);
    const scriptError = await failureOf(scriptFail);
    expect(scriptError.message).toBe(s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3));
    expect(canRetry(scriptError)).toBe(true);

    // Worker constructor throwing while offline -> retryable offline message.
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('Failed to fetch worker');
        }
      },
    );
    const ctorError = await failureOf(encodeMp3(job()));
    expect(ctorError.message).toBe(s.offlineFirstRun(ENGINE_DOWNLOAD_KB.mp3));
    expect(canRetry(ctorError)).toBe(true);

    // Genuine encode / memory / message errors stay non-retryable even offline.
    vi.stubGlobal('Worker', FakeWorker);
    const encodeFail = encodeMp3(job());
    await settle();
    FakeWorker.all.at(-1)!.send({ type: 'failed', kind: 'encode', code: -3, reason: 'x' });
    const encodeError = await failureOf(encodeFail);
    expect(encodeError.message).toBe(s.failed);
    expect(canRetry(encodeError)).toBe(false);

    const memFail = encodeMp3(job());
    await settle();
    FakeWorker.all.at(-1)!.send({ type: 'failed', kind: 'memory', code: 0, reason: 'x' });
    const memError = await failureOf(memFail);
    expect(memError.message).toBe(s.outOfMemory);
    expect(canRetry(memError)).toBe(false);
  });
});
