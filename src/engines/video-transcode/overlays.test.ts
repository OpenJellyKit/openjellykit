import { describe, expect, it } from 'vitest';
import {
  makeRequest,
  MAX_OVERLAYS,
  NO_CAPABILITIES,
  planJob,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
  type VideoOverlay,
} from './index';
import { s } from './strings';

/*
 * Overlays: images composited over the picture between two times. The planner is tested here;
 * the drawing (in output pixels, inside its times only) is checked by media/add-text-to-video's
 * browser test, pixel by pixel.
 */

const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.64001f', hardware: true } },
  encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
};

function facts(video: object = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 10,
    size: 10_000_000,
    video: {
      codec: 'avc1.64001f',
      family: 'avc',
      width: 1280,
      height: 720,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 7_000_000,
      frameCount: 300,
      keyframes: [0, 2, 4, 6, 8],
      colorSpace: null,
      ...video,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
  };
}

/** Planning never looks at the image itself: a stand-in will do in Node. */
const image = {} as ImageBitmap;
const caption = (changes: Partial<VideoOverlay> = {}): VideoOverlay => ({
  start: 1,
  end: 3,
  x: 10,
  y: 600,
  width: 400,
  height: 80,
  image,
  ...changes,
});

function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
}

describe('planning overlays', () => {
  it('re-encodes with a drawing step that carries the overlays; the sound is copied', () => {
    const overlays = [caption(), caption({ start: 4, end: 6 })];
    const plan = planJob(facts(), makeRequest({ overlays }), CHROMIUM);
    expect(plan.video.mode).toBe('encode');
    if (plan.video.mode !== 'encode') return;
    expect(plan.video.overlays).toEqual(overlays);
    expect(plan.video.transform).not.toBeNull();
    expect([plan.video.width, plan.video.height]).toEqual([1280, 720]);
    expect(plan.audio.mode).toBe('copy');
    expect(plan.notes).toContain('overlays');
  });

  it('draws in the output’s pixels: a turned phone video is drawn upright', () => {
    const plan = planJob(
      facts({ width: 1920, height: 1080, rotation: 90 }),
      makeRequest({ overlays: [caption()] }),
      CHROMIUM,
    );
    expect(plan.video.mode === 'encode' && [plan.video.width, plan.video.height]).toEqual([
      1080, 1920,
    ]);
    expect(plan.video.mode === 'encode' && plan.video.rotation).toBe(0);
  });

  it('plans exactly as before with no overlays', () => {
    const a = planJob(facts(), makeRequest({}), CHROMIUM);
    expect(planJob(facts(), makeRequest({ overlays: [] }), CHROMIUM)).toEqual(a);
    expect(a.video.mode).toBe('copy');
  });

  it('needs WebCodecs, and says what still works without', () => {
    expect(
      thrown(() => planJob(facts(), makeRequest({ overlays: [caption()] }), NO_CAPABILITIES))
        .message,
    ).toBe(s.cannotReencode);
  });

  it('refuses overlays without a size or a time span, and too many of them', () => {
    for (const bad of [
      caption({ end: 1 }),
      caption({ end: 0.5 }),
      caption({ width: 0 }),
      caption({ height: -4 }),
      caption({ x: Number.NaN }),
      caption({ start: Number.POSITIVE_INFINITY }),
    ]) {
      expect(
        thrown(() => planJob(facts(), makeRequest({ overlays: [bad] }), CHROMIUM)).message,
      ).toBe(s.badOverlay);
    }
    const many = Array.from({ length: MAX_OVERLAYS + 1 }, () => caption());
    expect(thrown(() => planJob(facts(), makeRequest({ overlays: many }), CHROMIUM)).message).toBe(
      s.tooManyOverlays(MAX_OVERLAYS),
    );
    expect(() =>
      planJob(facts(), makeRequest({ overlays: many.slice(1) }), CHROMIUM),
    ).not.toThrow();
  });
});
