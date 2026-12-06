// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { probeInBrowser } from './probe';

describe('probeInBrowser', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = () => 'blob:probe';
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function probe(type: string, known: Record<string, CanPlayTypeResult>) {
    vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((t) => known[t] ?? '');
    const pending = probeInBrowser(new Blob([]), type, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(10_000);
    return pending;
  }

  it('gives no codec answer when the browser does not know the container type at all', async () => {
    const report = await probe('video/quicktime; codecs="avc1.640028, mp4a.40.2"', {});
    expect(report.codecSupport).toBeNull();
    expect(report.playback).toEqual({ status: 'no-answer' });
  });

  it('passes on the answer about the codecs when it knows the container', async () => {
    const type = 'video/mp4; codecs="avc1.640028, mp4a.40.2"';
    expect((await probe(type, { 'video/mp4': 'maybe', [type]: 'probably' })).codecSupport).toBe(
      'probably',
    );
    expect((await probe(type, { 'video/mp4': 'maybe' })).codecSupport).toBe('no');
  });

  // Releasing the URL while the element still reads from it aborts that read, which a browser
  // reports as a failed request. The element is stopped first, every way the probe can end.
  describe('lets go of the file only after the element has stopped reading it', () => {
    function recordTeardown() {
      const steps: string[] = [];
      let video: HTMLVideoElement | null = null;
      vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (
        this: HTMLMediaElement,
      ) {
        steps.push(this.hasAttribute('src') ? 'load with source' : 'stop');
      });
      URL.revokeObjectURL = () => {
        steps.push('release');
      };
      const create = document.createElement.bind(document);
      vi.spyOn(document, 'createElement').mockImplementation((name: string) => {
        const element = create(name);
        if (element instanceof HTMLVideoElement) video = element;
        return element;
      });
      return { steps, video: () => video };
    }

    it('when the metadata loads', async () => {
      const { steps, video } = recordTeardown();
      const pending = probeInBrowser(new Blob([]), null, new AbortController().signal);
      video()?.dispatchEvent(new Event('loadedmetadata'));
      expect((await pending).playback.status).toBe('plays');
      expect(steps).toEqual(['stop', 'release']);
      expect(video()?.hasAttribute('src')).toBe(false);
    });

    it('when the browser refuses the file', async () => {
      const { steps, video } = recordTeardown();
      const pending = probeInBrowser(new Blob([]), null, new AbortController().signal);
      video()?.dispatchEvent(new Event('error'));
      expect((await pending).playback.status).toBe('refused');
      expect(steps).toEqual(['stop', 'release']);
    });

    it('when the person cancels', async () => {
      const { steps } = recordTeardown();
      const controller = new AbortController();
      const pending = probeInBrowser(new Blob([]), null, controller.signal);
      controller.abort(new DOMException('Cancelled', 'AbortError'));
      await expect(pending).rejects.toThrow('Cancelled');
      expect(steps).toEqual(['stop', 'release']);
    });

    it('when the browser never answers', async () => {
      const { steps } = recordTeardown();
      const pending = probeInBrowser(new Blob([]), null, new AbortController().signal);
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await pending).playback.status).toBe('no-answer');
      expect(steps).toEqual(['stop', 'release']);
    });
  });
});
