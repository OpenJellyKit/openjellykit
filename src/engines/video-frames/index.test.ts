import { describe, expect, it } from 'vitest';
import type { CanvasLike } from '@/lib/files';
import {
  centredTimes,
  checkCanvasSize,
  checkFrameCount,
  checkFrameMemory,
  clampTime,
  clipRange,
  fitText,
  fitWidth,
  formatTimecode,
  gridLayout,
  intervalTimes,
  lastFrameTime,
  openVideoWith,
  scaleSize,
  spreadTimes,
  timecodeForName,
  type VideoEnv,
  type VideoLike,
} from './index';

describe('times', () => {
  it('stops a frame short of the end, and never goes below 0', () => {
    expect(lastFrameTime(10)).toBeCloseTo(10 - 1 / 30, 9);
    expect(lastFrameTime(0.04)).toBeCloseTo(0.02, 9);
    expect(lastFrameTime(0)).toBe(0);
    expect(lastFrameTime(Number.NaN)).toBe(0);
    expect(lastFrameTime(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('clamps times into the video', () => {
    expect(clampTime(-3, 10)).toBe(0);
    expect(clampTime(Number.NaN, 10)).toBe(0);
    expect(clampTime(4.5, 10)).toBe(4.5);
    expect(clampTime(10, 10)).toBeCloseTo(10 - 1 / 30, 9);
    expect(clampTime(99, 10)).toBe(lastFrameTime(10));
  });

  it('spreads times evenly with both ends included', () => {
    expect(spreadTimes(0, 10, 5)).toEqual([0, 2.5, 5, 7.5, 10]);
    expect(spreadTimes(1, 2, 1)).toEqual([1]);
    expect(spreadTimes(0, 1, 0)).toEqual([]);
    expect(spreadTimes(3, 3, 3)).toEqual([3, 3, 3]);
    expect(spreadTimes(0, 0.3, 4)).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it('centres times in equal parts, as a contact sheet does', () => {
    expect(centredTimes(0, 10, 4)).toEqual([1.25, 3.75, 6.25, 8.75]);
    expect(centredTimes(0, 60, 1)).toEqual([30]);
    expect(centredTimes(5, 5, 2)).toEqual([5, 5]);
  });

  it('steps every N seconds, landing exactly on the end when it divides', () => {
    expect(intervalTimes(0, 1, 0.1, 100)).toEqual([
      0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1,
    ]);
    expect(intervalTimes(2, 9, 3, 100)).toEqual([2, 5, 8]);
    expect(intervalTimes(4, 4, 1, 100)).toEqual([4]);
    expect(intervalTimes(0, 5, 0, 100)).toEqual([0]);
  });

  it('refuses too many frames before building the list', () => {
    expect(() => intervalTimes(0, 3600 * 10, 0.001, 500)).toThrow(
      'That would take 36,000,001 frames; the most this tool takes at once is 500.',
    );
    expect(() => intervalTimes(5, 1, 1, 10)).toThrow(
      'The end of the part to use must come after its start.',
    );
    expect(() => checkFrameCount(501, 500)).toThrow(/501 frames/);
    expect(() => checkFrameCount(500, 500)).not.toThrow();
  });

  it('works out the part of the video to use', () => {
    expect(clipRange(10, 2, 5)).toEqual({ start: 2, end: 5 });
    expect(clipRange(10, 2, 0)).toEqual({ start: 2, end: lastFrameTime(10) });
    expect(clipRange(10, -1, 50)).toEqual({ start: 0, end: lastFrameTime(10) });
    expect(() => clipRange(10, 5, 5)).toThrow(
      'The end of the part to use must come after its start.',
    );
    expect(() => clipRange(10, 6, 3)).toThrow(/must come after its start/);
    expect(() => clipRange(10, 20, 0)).not.toThrow();
  });
});

describe('sizes', () => {
  it('fits a width without enlarging', () => {
    expect(fitWidth({ width: 1920, height: 1080 }, 480)).toEqual({ width: 480, height: 270 });
    expect(fitWidth({ width: 320, height: 240 }, 480)).toEqual({ width: 320, height: 240 });
    expect(fitWidth({ width: 1000, height: 1 }, 10)).toEqual({ width: 10, height: 1 });
    expect(fitWidth({ width: 7, height: 3 }, 0)).toEqual({ width: 1, height: 1 });
  });

  it('scales by a factor', () => {
    expect(scaleSize({ width: 1920, height: 1080 }, 0.5)).toEqual({ width: 960, height: 540 });
    expect(scaleSize({ width: 3, height: 3 }, 0.1)).toEqual({ width: 1, height: 1 });
    expect(scaleSize({ width: 30, height: 20 }, 0)).toEqual({ width: 30, height: 20 });
  });

  it('refuses a canvas past the area or the side limit', () => {
    expect(() => checkCanvasSize({ width: 4096, height: 4096 }, 4096 * 4096)).not.toThrow();
    expect(() => checkCanvasSize({ width: 4097, height: 4096 }, 4096 * 4096)).toThrow(
      'A 4,097 × 4,096 pixel picture is more than this browser can draw.',
    );
    expect(() => checkCanvasSize({ width: 20_000, height: 10 }, 1e9)).toThrow(/20,000 × 10/);
  });

  it('refuses frames that would not fit in memory together', () => {
    expect(() => checkFrameMemory(100, { width: 480, height: 270 }, 48e6)).not.toThrow();
    expect(() => checkFrameMemory(1000, { width: 480, height: 270 }, 48e6)).toThrow(
      '1,000 frames of 480 × 270 pixels are too much to hold in memory.',
    );
  });
});

describe('gridLayout', () => {
  it('lays out cells in rows with gaps, labels and a header', () => {
    const grid = gridLayout({
      count: 5,
      columns: 2,
      cellWidth: 160,
      aspect: 16 / 9,
      gap: 8,
      padding: 10,
      labelHeight: 20,
      headerHeight: 40,
    });
    expect(grid.columns).toBe(2);
    expect(grid.rows).toBe(3);
    expect(grid.width).toBe(10 + 160 + 8 + 160 + 10);
    // Header 40 + gap, three rows of 90 + 20, two gaps between rows.
    expect(grid.height).toBe(10 + 48 + 3 * 110 + 2 * 8 + 10);
    expect(grid.header).toEqual({ x: 10, y: 10, width: 328, height: 40 });
    expect(grid.cells[0]).toEqual({ x: 10, y: 58, width: 160, height: 90, labelY: 148 });
    expect(grid.cells[1]).toEqual({ x: 178, y: 58, width: 160, height: 90, labelY: 148 });
    expect(grid.cells[4]).toEqual({ x: 10, y: 58 + 2 * 118, width: 160, height: 90, labelY: 384 });
  });

  it('keeps columns between 1 and the count, and survives a bad aspect', () => {
    const grid = gridLayout({
      count: 3,
      columns: 10,
      cellWidth: 100,
      aspect: Number.NaN,
      gap: 0,
      padding: 0,
      labelHeight: 0,
      headerHeight: 0,
    });
    expect(grid.columns).toBe(3);
    expect(grid.rows).toBe(1);
    expect(grid.header).toBeNull();
    expect(grid.height).toBe(56);
    expect(
      gridLayout({
        ...grid,
        count: 2,
        columns: 0,
        cellWidth: 10,
        aspect: 1,
        gap: 0,
        padding: 0,
        labelHeight: 0,
        headerHeight: 0,
      }).columns,
    ).toBe(1);
  });

  it('handles a single picture and a very tall video', () => {
    const grid = gridLayout({
      count: 1,
      columns: 4,
      cellWidth: 100,
      aspect: 9 / 16,
      gap: 4,
      padding: 4,
      labelHeight: 0,
      headerHeight: 0,
    });
    expect([grid.width, grid.height]).toEqual([108, 186]);
  });
});

describe('formatting', () => {
  it('formats timecodes', () => {
    expect(formatTimecode(0)).toBe('0:00');
    expect(formatTimecode(65)).toBe('1:05');
    expect(formatTimecode(3723.25, 3)).toBe('1:02:03.250');
    expect(formatTimecode(59.9996, 3)).toBe('1:00.000');
    expect(formatTimecode(1.05, 1)).toBe('0:01.1');
    expect(formatTimecode(-4)).toBe('0:00');
    expect(formatTimecode(Number.NaN, 2)).toBe('0:00.00');
  });

  it('writes sortable file-name times without colons', () => {
    expect(timecodeForName(0)).toBe('00h00m00.000s');
    expect(timecodeForName(3723.25)).toBe('01h02m03.250s');
    expect(timecodeForName(0.0336)).toBe('00h00m00.034s');
  });

  it('fits text to a width by whole characters', () => {
    const measure = (text: string) => [...text].length * 10;
    expect(fitText('short.mp4', 200, measure)).toBe('short.mp4');
    expect(fitText('a-very-long-name.mp4', 100, measure)).toBe('a-very-lo…');
    expect(fitText('🎬🎬🎬🎬🎬', 30, measure)).toBe('🎬🎬…');
    expect(fitText('abc', 5, measure)).toBe('…');
    expect(fitText('', 0, measure)).toBe('');
  });
});

/* A stand-in for a <video> element: events are dispatched on a timer, as a browser does. */

type Script = {
  width?: number;
  height?: number;
  duration?: number;
  /** The duration a far seek reveals. */
  realDuration?: number;
  error?: number;
  /** Seconds at which seeking never finishes. */
  stuckAt?: number;
  frameCallbacks?: boolean;
  silent?: boolean;
};

class FakeVideo implements VideoLike {
  private listeners = new Map<string, Set<() => void>>();
  private time = 0;
  private callbacks: (() => void)[] = [];
  srcValue = '';
  duration = Number.NaN;
  videoWidth = 0;
  videoHeight = 0;
  readyState = 0;
  error: { code: number } | null = null;
  muted = false;
  playsInline = false;
  preload = '';
  loads = 0;
  seeks: number[] = [];
  requestVideoFrameCallback?: (callback: () => void) => number;

  constructor(private script: Script) {
    if (script.frameCallbacks) {
      this.requestVideoFrameCallback = (callback) => {
        this.callbacks.push(callback);
        return this.callbacks.length;
      };
    }
  }

  get src() {
    return this.srcValue;
  }
  set src(value: string) {
    this.srcValue = value;
    setTimeout(() => {
      if (this.script.silent) return;
      if (this.script.error) {
        this.error = { code: this.script.error };
        this.emit('error');
        return;
      }
      this.videoWidth = this.script.width ?? 640;
      this.videoHeight = this.script.height ?? 360;
      this.duration = this.script.duration ?? 10;
      this.readyState = 1;
      this.emit('loadedmetadata');
    }, 1);
  }
  get currentTime() {
    return this.time;
  }
  set currentTime(value: number) {
    this.time = value;
    this.seeks.push(value);
    this.readyState = 1;
    if (this.script.stuckAt !== undefined && Math.abs(value - this.script.stuckAt) < 1e-9) return;
    setTimeout(() => {
      if (value >= 1e6 && this.script.realDuration !== undefined) {
        this.duration = this.script.realDuration;
        this.emit('durationchange');
      }
      this.readyState = 4;
      this.emit('seeked');
      const pending = this.callbacks;
      this.callbacks = [];
      for (const callback of pending) callback();
    }, 1);
  }
  addEventListener(type: string, listener: () => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(listener);
  }
  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener);
  }
  removeAttribute(name: string) {
    if (name === 'src') this.srcValue = '';
  }
  load() {
    this.loads += 1;
  }
  listenerCount() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
  private emit(type: string) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }
}

function fakeEnv(script: Script) {
  const video = new FakeVideo(script);
  const state = { attached: false, revoked: [] as string[], paints: 0, draws: [] as number[][] };
  const env: VideoEnv = {
    createVideo: () => video,
    attach: () => {
      state.attached = true;
      return () => {
        state.attached = false;
      };
    },
    createObjectURL: () => 'blob:fake',
    revokeObjectURL: (url) => state.revoked.push(url),
    nextPaint: async () => {
      state.paints += 1;
    },
    createCanvas: (width, height) => ({ width, height }) as unknown as CanvasLike,
    context: () => ({ clearRect: () => undefined }) as unknown as CanvasRenderingContext2D,
    draw: (_context, v, x, y, w, h) => state.draws.push([v.currentTime, x, y, w, h]),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  return { video, env, state };
}

const blob = new Blob(['not really a video']);

describe('openVideoWith', () => {
  it('opens a video muted and inline, and reports its size and length', async () => {
    const { video, env, state } = fakeEnv({ width: 1280, height: 720, duration: 12.5 });
    const opened = await openVideoWith(blob, env);
    expect([opened.width, opened.height, opened.duration]).toEqual([1280, 720, 12.5]);
    expect([video.muted, video.playsInline, video.preload]).toEqual([true, true, 'auto']);
    expect(state.attached).toBe(true);
    opened.close();
    opened.close();
    expect(state.revoked).toEqual(['blob:fake']);
    expect(state.attached).toBe(false);
    expect(video.src).toBe('');
    expect(video.loads).toBe(1);
    expect(video.listenerCount()).toBe(0);
  });

  it('says in words when the browser cannot play the file, and cleans up', async () => {
    const { env, state } = fakeEnv({ error: 4 });
    await expect(openVideoWith(blob, env)).rejects.toThrow(
      'This browser cannot play this video file.',
    );
    expect(state.revoked).toEqual(['blob:fake']);
    expect(state.attached).toBe(false);
  });

  it('says so when a file has sound but no picture', async () => {
    const { env } = fakeEnv({ width: 0, height: 0 });
    await expect(openVideoWith(blob, env)).rejects.toThrow(
      'This browser can play the sound of this file but cannot show its picture.',
    );
    // Usually a picture codec this browser lacks: say that another browser may show it.
    await expect(openVideoWith(blob, fakeEnv({ width: 0, height: 0 }).env)).rejects.toMatchObject({
      detail: expect.stringMatching(/another browser/),
    });
  });

  it('finds the real end of a recording that states no length', async () => {
    const { video, env } = fakeEnv({ duration: Number.POSITIVE_INFINITY, realDuration: 7.2 });
    const opened = await openVideoWith(blob, env);
    expect(opened.duration).toBe(7.2);
    expect(video.seeks[0]).toBeGreaterThanOrEqual(1e6);
  });

  it('gives up in words when the length cannot be found', async () => {
    const { env } = fakeEnv({ duration: Number.POSITIVE_INFINITY });
    await expect(openVideoWith(blob, env, { timeoutMs: 30 })).rejects.toThrow(
      'This browser cannot tell how long this video is, so it cannot pick frames from it.',
    );
  });

  it('times out in words when the file never loads', async () => {
    const { env, state } = fakeEnv({ silent: true });
    await expect(openVideoWith(blob, env, { timeoutMs: 20 })).rejects.toThrow(
      'This browser cannot play this video file.',
    );
    expect(state.revoked).toHaveLength(1);
  });

  it('stops when aborted before or while opening', async () => {
    const before = new AbortController();
    before.abort();
    await expect(openVideoWith(blob, fakeEnv({}).env, { signal: before.signal })).rejects.toThrow();
    const during = new AbortController();
    const { env, state } = fakeEnv({ silent: true });
    const opening = openVideoWith(blob, env, { signal: during.signal });
    during.abort();
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    expect(state.revoked).toHaveLength(1);
  });
});

describe('seeking and frames', () => {
  it('seeks to a clamped time and waits for the frame to be shown', async () => {
    const { video, env, state } = fakeEnv({ duration: 10, frameCallbacks: true });
    const opened = await openVideoWith(blob, env);
    expect(await opened.seek(4)).toBe(4);
    expect(await opened.seek(10)).toBe(lastFrameTime(10));
    expect(await opened.seek(-2)).toBe(0);
    expect(video.seeks).toEqual([4, lastFrameTime(10), 0]);
    // The frame callback came, so no paint was needed.
    expect(state.paints).toBe(0);
    opened.close();
  });

  it('waits two paints where there is no frame callback', async () => {
    const { env, state } = fakeEnv({ duration: 10 });
    const opened = await openVideoWith(blob, env);
    await opened.seek(1);
    expect(state.paints).toBe(2);
    opened.close();
  });

  it('does not seek again to the frame already shown', async () => {
    const { video, env } = fakeEnv({ duration: 10 });
    const opened = await openVideoWith(blob, env);
    await opened.seek(3);
    await opened.seek(3);
    expect(video.seeks).toEqual([3]);
    opened.close();
  });

  it('resolves a same-timestamp seek via loadeddata/canplay without waiting for seeked', async () => {
    const { video, env, state } = fakeEnv({ duration: 10, stuckAt: 0 });
    const opened = await openVideoWith(blob, env, { timeoutMs: 200 });
    setTimeout(() => {
      video.readyState = 2;
      (video as unknown as { emit(type: string): void }).emit('loadeddata');
    }, 5);
    expect(await opened.seek(0)).toBe(0);
    // Did not assign currentTime (which would hang on Safari when already at 0).
    expect(video.seeks).toEqual([]);
    expect(state.paints).toBe(2);
    opened.close();
  });

  it('runs overlapping seeks one after another', async () => {
    const { video, env } = fakeEnv({ duration: 10 });
    const opened = await openVideoWith(blob, env);
    const results = await Promise.all([opened.seek(1), opened.seek(2), opened.seek(3)]);
    expect(results).toEqual([1, 2, 3]);
    expect(video.seeks).toEqual([1, 2, 3]);
    opened.close();
  });

  it('says which time failed when a seek never finishes', async () => {
    const { env } = fakeEnv({ duration: 10, stuckAt: 5 });
    const opened = await openVideoWith(blob, env, { timeoutMs: 30 });
    await expect(opened.seek(5)).rejects.toThrow(
      'This browser could not show the frame at 0:05.000.',
    );
    // The next seek still works.
    expect(await opened.seek(6)).toBe(6);
    opened.close();
  });

  it('draws each frame at the size asked for, with progress, and stops on abort', async () => {
    const { env, state } = fakeEnv({ duration: 10 });
    const opened = await openVideoWith(blob, env);
    const progress: number[] = [];
    const times: number[] = [];
    for await (const frame of opened.frames([1, 2, 99], {
      width: 64,
      height: 36,
      onProgress: (fraction) => progress.push(fraction),
    })) {
      times.push(frame.time);
      expect([frame.canvas.width, frame.canvas.height]).toEqual([64, 36]);
    }
    expect(times).toEqual([1, 2, lastFrameTime(10)]);
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
    expect(state.draws.map((draw) => draw.slice(1))).toEqual([
      [0, 0, 64, 36],
      [0, 0, 64, 36],
      [0, 0, 64, 36],
    ]);

    const controller = new AbortController();
    const seen: number[] = [];
    await expect(async () => {
      for await (const frame of opened.frames([1, 2, 3], { signal: controller.signal })) {
        seen.push(frame.index);
        controller.abort();
      }
    }).rejects.toThrow();
    expect(seen).toEqual([0]);

    const canvas = await opened.frameAt(4.5);
    expect([canvas.width, canvas.height]).toEqual([640, 360]);
    expect(state.draws.at(-1)?.[0]).toBe(4.5);
    opened.close();
  });
});
