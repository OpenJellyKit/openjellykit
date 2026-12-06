import {
  makeRequest,
  planJob,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import { describe, expect, it } from 'vitest';
import { describeFacts, outputName, progressLabel, requestFor, shownOf, targetSize } from './logic';
import type { Options } from './options';
import { s } from './strings';

const CHROMIUM: Capabilities = {
  webCodecs: true,
  decodeVideo: true,
  decodeAudio: true,
  playsInElement: true,
  encodeVideo: { avc: { codec: 'avc1.640028', hardware: false } },
  encodeAudio: { aac: { codec: 'mp4a.40.2', sampleRate: 48000, channels: 2 } },
};

function facts(width: number, height: number, rotation: 0 | 90 = 0): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 75,
    size: 50_000_000,
    video: {
      codec: 'avc1.640028',
      family: 'avc',
      width,
      height,
      rotation,
      mirrored: false,
      matrix: rotationMatrix(rotation),
      frameRate: 30,
      bitRate: 5_000_000,
      frameCount: 2250,
      keyframes: [0, 2],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
  };
}

const options = (over: Partial<Options> = {}): Options => ({
  size: '720',
  width: 1280,
  height: 720,
  keepAspect: true,
  upscale: false,
  ...over,
});

describe('targetSize', () => {
  it('sets the shorter side for a preset, landscape or portrait', () => {
    const hd = { width: 1920, height: 1080 };
    expect(targetSize(hd, options({ size: '720' }))).toMatchObject({ width: 1280, height: 720 });
    expect(targetSize(hd, options({ size: '480' }))).toMatchObject({ width: 854, height: 480 });
    expect(targetSize(hd, options({ size: '360' }))).toMatchObject({ width: 640, height: 360 });
    const phone = { width: 1080, height: 1920 };
    expect(targetSize(phone, options({ size: '720' }))).toMatchObject({
      width: 720,
      height: 1280,
    });
    const uhd = { width: 3840, height: 2160 };
    expect(targetSize(uhd, options({ size: '1080' }))).toMatchObject({
      width: 1920,
      height: 1080,
    });
  });

  it('fits an exact size inside the box with the shape kept, or takes it as it is', () => {
    const hd = { width: 1920, height: 1080 };
    expect(targetSize(hd, options({ size: 'custom', width: 800, height: 800 }))).toMatchObject({
      width: 800,
      height: 450,
    });
    expect(
      targetSize(hd, options({ size: 'custom', width: 800, height: 800, keepAspect: false })),
    ).toMatchObject({ width: 800, height: 800 });
    expect(targetSize(hd, options({ size: 'custom', width: 0, height: 540 }))).toMatchObject({
      width: 960,
      height: 540,
    });
  });

  it('keeps sides even and whole for odd sources, tiny boxes and emptied fields', () => {
    const odd = { width: 1919, height: 1079 };
    expect(targetSize(odd, options({ size: '720' }))).toMatchObject({ width: 1280, height: 720 });
    const hd = { width: 1920, height: 1080 };
    const tiny = targetSize(hd, options({ size: 'custom', width: 1, height: 1 }));
    expect(tiny.width % 2).toBe(0);
    expect(tiny.height % 2).toBe(0);
    expect(tiny.width).toBeGreaterThanOrEqual(2);
    expect(
      targetSize(hd, options({ size: 'custom', width: Number.NaN, height: Number.NaN })),
    ).toMatchObject({ width: 1920, height: 1080 });
    expect(() =>
      requestFor(facts(1920, 1080), options({ size: 'custom', width: Number.NaN, height: 0 })),
    ).toThrow(s.sameSize(1920, 1080));
  });

  it('does not enlarge unless allowed', () => {
    const small = { width: 640, height: 360 };
    expect(targetSize(small, options({ size: '1080' }))).toEqual({
      width: 640,
      height: 360,
      limited: true,
    });
    expect(targetSize(small, options({ size: '1080', upscale: true }))).toEqual({
      width: 1920,
      height: 1080,
      limited: false,
    });
  });
});

describe('requestFor', () => {
  it('asks for the new size of the picture as shown', () => {
    expect(requestFor(facts(1920, 1080), options()).size).toEqual({ width: 1280, height: 720 });
    // Stored 1920 × 1080 with a quarter turn: shown portrait.
    expect(shownOf(facts(1920, 1080, 90))).toEqual({ width: 1080, height: 1920 });
    expect(requestFor(facts(1920, 1080, 90), options()).size).toEqual({
      width: 720,
      height: 1280,
    });
  });

  it('refuses a video already that size or smaller, saying what to do', () => {
    expect(() => requestFor(facts(1280, 720), options())).toThrow(s.sameSize(1280, 720));
    expect(() => requestFor(facts(640, 360), options({ size: '1080' }))).toThrow(
      s.alreadySmaller(640, 360),
    );
    try {
      requestFor(facts(640, 360), options({ size: '1080' }));
    } catch (error) {
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).detail).toBe(s.alreadySmallerDetail);
    }
  });

  it('plans a re-encode at the new size, at a bit rate scaled to it, sound copied', () => {
    const source = facts(1920, 1080);
    const plan = planJob(source, requestFor(source, options()), CHROMIUM);
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1280, height: 720 });
    if (plan.video.mode === 'encode') {
      expect(plan.video.bitrate).toBeLessThan(5_000_000);
      expect(plan.video.bitrate).toBe(Math.round(5_000_000 * ((1280 * 720) / (1920 * 1080))));
    }
    expect(plan.audio).toEqual({ mode: 'copy' });
    expect(outputName('Beach Day.MOV', plan)).toBe('Beach Day-1280x720.mp4');
    expect(progressLabel(plan)).toBe(s.reencoding(1280, 720));
    expect(progressLabel({ ...plan, source: 'element' })).toBe(s.reencodingSlow(1280, 720));
  });

  it('says why a browser without encoders cannot resize', () => {
    const source = facts(1920, 1080);
    expect(() =>
      planJob(source, requestFor(source, options()), {
        ...CHROMIUM,
        webCodecs: false,
        encodeVideo: {},
      }),
    ).toThrow('This browser cannot re-encode video.');
  });
});

describe('names and facts', () => {
  it('keeps Unicode names and describes the shown size', () => {
    const plan = planJob(
      facts(1920, 1080),
      makeRequest({ size: { width: 640, height: 360 } }),
      CHROMIUM,
    );
    expect(outputName('été 🎥.mp4', plan)).toBe('été 🎥-640x360.mp4');
    expect(outputName('noext', plan)).toBe('noext-640x360.mp4');
    expect(describeFacts(facts(1920, 1080, 90))).toBe(s.facts('1:15', 1080, 1920));
    expect(describeFacts({ ...facts(10, 10), duration: null })).toBeUndefined();
  });
});
