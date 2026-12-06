import {
  MIN_VIDEO_BITRATE,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import {
  describeCompression,
  largerThanOriginal,
  MB,
  outputName,
  percentOf,
  planCompression,
  presetBitrate,
  progressLabel,
  shapeRequest,
  sourceVideoBits,
} from './logic';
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
const SAFARI: Capabilities = { ...CHROMIUM, decodeAudio: false, encodeAudio: {} };

/** A typical phone clip: 1080p at 30 fps, 16 Mb/s picture, 128 kb/s AAC, one minute, ~121 MB. */
function phone(over: Partial<SourceFacts> = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 60,
    size: Math.round(((16_000_000 + 128_000) * 60) / 8),
    video: {
      codec: 'avc1.640028',
      family: 'avc',
      width: 1920,
      height: 1080,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 16_000_000,
      frameCount: 1800,
      keyframes: [0, 1],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...over,
  };
}

const options = (over: Partial<Options> = {}): Options => ({
  mode: 'balanced',
  targetMb: 8,
  maxSide: 'keep',
  maxRate: 'keep',
  ...over,
});

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));

describe('presets', () => {
  it('give a share of the source bit rate, held under a bits-per-pixel ceiling', () => {
    const facts = phone();
    const request = shapeRequest(facts, options());
    const pps = 1920 * 1080 * 30;
    // 16 Mb/s × 0.5 = 8 Mb/s, above the 0.08 bpp ceiling (~4.98 Mb/s): the ceiling wins.
    expect(presetBitrate(facts, request, 'balanced')).toBe(Math.round(pps * 0.08));
    expect(presetBitrate(facts, request, 'smaller')).toBe(Math.round(pps * 0.05));
    expect(presetBitrate(facts, request, 'better')).toBe(Math.round(pps * 0.12));
  });

  it('never inflate a tightly compressed video', () => {
    const tight = phone({ video: { ...phone().video!, bitRate: 2_000_000 } });
    const request = shapeRequest(tight, options());
    expect(presetBitrate(tight, request, 'balanced')).toBe(1_000_000);
    expect(presetBitrate(tight, request, 'smaller')).toBe(600_000);
    expect(presetBitrate(tight, request, 'better')).toBe(1_400_000);
  });

  it('scale with a size and frame-rate cap', () => {
    const facts = phone();
    const request = shapeRequest(facts, options({ maxSide: '720', maxRate: '15' }));
    expect(request.size).toEqual({ width: 1280, height: 720 });
    expect(request.frameRate).toBe(15);
    expect(presetBitrate(facts, request, 'balanced')).toBe(Math.round(1280 * 720 * 15 * 0.08));
  });

  it('works from the file size when the index has no bit rate, and never goes below the minimum', () => {
    const unknown = phone({ video: { ...phone().video!, bitRate: null } });
    expect(sourceVideoBits(unknown)).toBeCloseTo(16_000_000, -3);
    expect(
      sourceVideoBits(phone({ duration: null, video: { ...phone().video!, bitRate: null } })),
    ).toBeNull();
    const tiny = phone({ video: { ...phone().video!, bitRate: 20_000, width: 64, height: 36 } });
    expect(presetBitrate(tiny, shapeRequest(tiny, options()), 'smaller')).toBe(MIN_VIDEO_BITRATE);
  });

  it('keep size and rate caps that would enlarge or raise', () => {
    const small = phone({ video: { ...phone().video!, width: 640, height: 360, frameRate: 24 } });
    const request = shapeRequest(small, options({ maxSide: '1080', maxRate: '30' }));
    expect(request.size).toBeNull();
    const plan = planCompression(small, options({ maxSide: '1080', maxRate: '30' }), CHROMIUM).plan;
    expect(plan.video).toMatchObject({ mode: 'encode', width: 640, height: 360, frameRate: null });
  });

  it('cap a portrait video by its shorter side', () => {
    const portrait = phone({
      video: { ...phone().video!, rotation: 90, matrix: rotationMatrix(90) },
    });
    expect(shapeRequest(portrait, options({ maxSide: '720' })).size).toEqual({
      width: 720,
      height: 1280,
    });
  });
});

describe('planCompression', () => {
  it('estimates a much smaller file for a phone clip and copies the sound', () => {
    const facts = phone();
    const result = planCompression(facts, options(), CHROMIUM);
    expect(result.plan.audio).toEqual({ mode: 'copy' });
    expect(result.plan.estimatedBytes).toBeLessThan(facts.size / 2);
    const readout = describeCompression(result, facts, options());
    expect(notes(readout.sections)).toEqual([s.qualityBalanced, s.reencoded, s.soundCopied]);
    const stats = readout.sections[0];
    if (stats?.kind === 'stats') {
      expect(stats.stats[0]?.hint).toBe(
        s.ofOriginal(percentOf(result.plan.estimatedBytes, facts.size)),
      );
      expect(stats.stats[3]?.value).toBe(s.bitrateValue(4977));
    }
  });

  it('aims at a target size in MB', () => {
    const facts = phone();
    const result = planCompression(facts, options({ mode: 'size', targetMb: 8 }), CHROMIUM);
    expect(result.targetBytes).toBe(8 * MB);
    expect(result.plan.estimatedBytes).toBeLessThanOrEqual(8 * MB);
    expect(result.plan.estimatedBytes).toBeGreaterThan(8 * MB * 0.9);
    // 8 MB for a minute of 1080p is below what stays watchable.
    expect(result.poor).toBe(true);
    expect(notes(describeCompression(result, facts, options({ mode: 'size' })).sections)).toContain(
      s.poor,
    );
  });

  it('refuses a target nothing fits, and warns about one larger than the file', () => {
    expect(() =>
      planCompression(phone(), options({ mode: 'size', targetMb: 0.1 }), CHROMIUM),
    ).toThrow(/That size is too small for this video/);
    const facts = phone();
    const big = planCompression(facts, options({ mode: 'size', targetMb: 500 }), CHROMIUM);
    expect(notes(describeCompression(big, facts, options({ mode: 'size' })).sections)).toContain(
      s.targetNotSmaller,
    );
  });

  it('warns before encoding when a preset will not make the file smaller', () => {
    // A file far smaller than its index claims: the estimate exceeds it.
    const odd = phone({ size: 1_000_000 });
    const result = planCompression(odd, options({ mode: 'better' }), CHROMIUM);
    expect(notes(describeCompression(result, odd, options({ mode: 'better' })).sections)).toContain(
      s.estimateNotSmaller,
    );
  });

  it('says when the sound is lost, and when there was none', () => {
    const facts = phone({
      audio: { codec: 'mp3', family: 'mp3', sampleRate: 44100, channels: 2, bitRate: 192_000 },
    });
    const lost = planCompression(facts, options(), SAFARI);
    expect(notes(describeCompression(lost, facts, options()).sections)).toContain(s.soundDropped);
    const silent = phone({ audio: null });
    const quiet = planCompression(silent, options(), CHROMIUM);
    expect(notes(describeCompression(quiet, silent, options()).sections)).toContain(s.noSound);
  });

  it('says plainly when the browser cannot re-encode', () => {
    expect(() =>
      planCompression(phone(), options(), { ...CHROMIUM, webCodecs: false, encodeVideo: {} }),
    ).toThrow('This browser cannot re-encode video.');
  });
});

describe('results', () => {
  it('offers the original when the result is not smaller', () => {
    expect(largerThanOriginal(1000, 999)).toBe(true);
    expect(largerThanOriginal(1000, 1000)).toBe(true);
    expect(largerThanOriginal(999, 1000)).toBe(false);
    expect(percentOf(25, 100)).toBe(25);
    expect(percentOf(1, 0)).toBe(0);
  });

  it('names the file, Unicode kept', () => {
    expect(outputName('Holiday.MOV', 'mp4')).toBe('Holiday-compressed.mp4');
    expect(outputName('夏休み 🎬.webm', 'webm')).toBe('夏休み 🎬-compressed.webm');
    const plan = planCompression(phone(), options(), CHROMIUM).plan;
    expect(progressLabel(plan)).toBe(s.reencoding);
    expect(progressLabel({ ...plan, source: 'element' })).toBe(s.reencodingSlow);
  });
});

describe('hostile and boundary input', () => {
  it('refuses an emptied or nonsensical target size in words', () => {
    for (const targetMb of [Number.NaN, 0, -5, Number.POSITIVE_INFINITY]) {
      expect(() => planCompression(phone(), options({ mode: 'size', targetMb }), CHROMIUM)).toThrow(
        /That size is too small for this video/,
      );
    }
  });

  it('names the smallest size that could work for a ten-hour video', () => {
    const long = phone({ duration: 36_000, size: 72_000_000_000 });
    expect(() => planCompression(long, options({ mode: 'size', targetMb: 25 }), CHROMIUM)).toThrow(
      /needs about \d+(\.\d)? MB/,
    );
  });

  it('a 4K clip with the largest caps comes out even-sided at 1080p and 15 fps', () => {
    const uhd = phone({
      video: { ...phone().video!, width: 3840, height: 2160, frameRate: 59.94 },
    });
    const plan = planCompression(uhd, options({ maxSide: '1080', maxRate: '15' }), CHROMIUM).plan;
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1920, height: 1080, frameRate: 15 });
    expect(plan.estimatedBytes).toBeLessThan(uhd.size);
  });
});
