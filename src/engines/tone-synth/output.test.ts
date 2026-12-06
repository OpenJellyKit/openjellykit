import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeOutput } from './index';

function fakeContext(sampleRate: number, maxChannelCount: number, closed: string[]) {
  return class {
    sampleRate = sampleRate;
    destination = { maxChannelCount };
    close() {
      closed.push('closed');
      return Promise.reject(new Error('already closed'));
    }
  };
}

describe('probeOutput', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports the sample rate and channel count, and closes the context it opened', async () => {
    const closed: string[] = [];
    vi.stubGlobal('AudioContext', fakeContext(44_100, 6, closed));
    expect(probeOutput()).toEqual({ sampleRate: 44_100, maxChannelCount: 6 });
    expect(closed).toEqual(['closed']);
    // A refused close is not an uncaught error.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('uses the prefixed constructor of older Safari', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', fakeContext(48_000, 2, []));
    expect(probeOutput()).toEqual({ sampleRate: 48_000, maxChannelCount: 2 });
  });

  it('is null where the browser has no Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(probeOutput()).toBeNull();
  });
});
