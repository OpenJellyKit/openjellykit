import { afterEach, describe, expect, it, vi } from 'vitest';
import { playSynth, type SynthSpec } from './index';

const spec: SynthSpec = {
  sampleRate: 48_000,
  seconds: 1,
  channels: [{ tones: [{ waveform: 'sine', frequency: 440, gain: 0.1 }] }],
};

type FakeSource = { started: number[]; stopped: number; onended: (() => void) | null };

/**
 * An AudioContext as Firefox gives one on a machine with no sound device: it
 * never finishes resuming, and closing it rejects the pending resume.
 */
function fakeContext(sources: FakeSource[], resumes: 'hang' | 'run') {
  return class {
    sampleRate = 48_000;
    currentTime = 0;
    state = 'suspended';
    destination = {};
    #reject: ((reason: unknown) => void) | undefined;
    resume() {
      if (resumes === 'run') {
        this.state = 'running';
        return Promise.resolve();
      }
      return new Promise<void>((_, reject) => {
        this.#reject = reject;
      });
    }
    close() {
      this.state = 'closed';
      this.#reject?.(new Error('Closed before resume completed'));
      return Promise.resolve();
    }
    createBuffer(channels: number, frames: number) {
      const data = Array.from({ length: channels }, () => new Float32Array(frames));
      return { getChannelData: (index: number) => data[index] };
    }
    createBufferSource() {
      const source: FakeSource & { buffer: unknown; connect: () => void } = {
        buffer: null,
        started: [],
        stopped: 0,
        onended: null,
        connect: () => undefined,
      };
      sources.push(source);
      return Object.assign(source, {
        start: (at: number) => source.started.push(at),
        stop: () => {
          source.stopped++;
        },
      });
    }
  };
}

describe('playSynth', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stopped before the context starts, leaves no uncaught rejection', async () => {
    const unhandled: unknown[] = [];
    const listener = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', listener);
    try {
      vi.stubGlobal('AudioContext', fakeContext([], 'hang'));
      const onEnd = vi.fn();
      const playback = playSynth(spec, onEnd);
      playback.stop();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', listener);
    }
  });

  it('on a working output, queues the sound from 50 ms on and stops it all at once', () => {
    const sources: FakeSource[] = [];
    vi.stubGlobal('AudioContext', fakeContext(sources, 'run'));
    const onEnd = vi.fn();
    const playback = playSynth(spec, onEnd);
    // One second in quarter-second pieces, back to back.
    expect(sources.map((source) => source.started[0])).toEqual([0.05, 0.3, 0.55, 0.8]);
    playback.stop();
    playback.stop();
    expect(sources.every((source) => source.stopped === 1)).toBe(true);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
