import {
  planJob,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import {
  centreRect,
  describeFacts,
  describePlan,
  effectiveRect,
  moveRect,
  nudgeStep,
  outputName,
  overlayBox,
  progressLabel,
  ratioOf,
  requestFor,
  shownOf,
  startingRect,
  typedRect,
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

function facts(rotation: 0 | 90 = 0, over: Partial<SourceFacts> = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 30,
    size: 20_000_000,
    video: {
      codec: 'avc1.640028',
      family: 'avc',
      width: 1920,
      height: 1080,
      rotation,
      mirrored: false,
      matrix: rotationMatrix(rotation),
      frameRate: 30,
      bitRate: 5_000_000,
      frameCount: 900,
      keyframes: [0, 2],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...over,
  };
}

const hd = { width: 1920, height: 1080 };

const options = (over: Partial<Options> = {}): Options => ({
  ratio: '1:1',
  x: 420,
  y: 0,
  width: 1080,
  height: 1080,
  ...over,
});

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));

describe('shapes', () => {
  it('reads each ratio', () => {
    expect(ratioOf('16:9')).toBeCloseTo(16 / 9);
    expect(ratioOf('9:16')).toBeCloseTo(9 / 16);
    expect(ratioOf('1:1')).toBe(1);
    expect(ratioOf('4:5')).toBe(0.8);
    expect(ratioOf('4:3')).toBeCloseTo(4 / 3);
    expect(ratioOf('free')).toBeNull();
  });

  it('starts from the largest centred rectangle of the shape', () => {
    expect(startingRect(hd, '1:1')).toEqual({ x: 420, y: 0, width: 1080, height: 1080 });
    expect(startingRect(hd, '9:16')).toEqual({ x: 657, y: 0, width: 606, height: 1080 });
    expect(startingRect(hd, '4:5')).toEqual({ x: 528, y: 0, width: 864, height: 1080 });
    expect(startingRect(hd, '16:9')).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    expect(startingRect(hd, 'free')).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
    // A portrait phone video at 16:9 keeps a landscape band across the middle.
    expect(startingRect({ width: 1080, height: 1920 }, '16:9')).toEqual({
      x: 0,
      y: 657,
      width: 1080,
      height: 606,
    });
  });
});

describe('editing the rectangle', () => {
  it('keeps the shape as a side is typed, without correcting the typing', () => {
    const square = { x: 420, y: 0, width: 1080, height: 1080 };
    expect(typedRect({ ...square, width: 500 }, 'width', '1:1')).toEqual({
      x: 420,
      y: 0,
      width: 500,
      height: 500,
    });
    expect(typedRect({ ...square, height: 400 }, 'height', '16:9')).toMatchObject({
      width: 711,
      height: 400,
    });
    // Mid-typing "150": the 1 stays a 1, so the next keys make 15 and 150.
    expect(typedRect({ ...square, width: 1 }, 'width', 'free')).toMatchObject({ width: 1 });
    expect(typedRect({ ...square, width: 1 }, 'width', '1:1')).toMatchObject({
      width: 1,
      height: 1,
    });
    expect(typedRect({ ...square, x: 7 }, 'x', '1:1')).toEqual({ ...square, x: 7 });
    expect(typedRect({ ...square, width: Number.NaN }, 'width', '1:1').height).toBe(1080);
  });

  it('crops a safe rectangle: shape scaled to fit, inside, even', () => {
    const square = { x: 420, y: 0, width: 1500, height: 1500 };
    // Too large for the picture at 1:1: scaled down to the tallest square that fits.
    expect(effectiveRect(square, '1:1', hd)).toEqual({ x: 420, y: 0, width: 1080, height: 1080 });
    expect(effectiveRect({ x: 1900, y: 5, width: 301, height: 99 }, 'free', hd)).toEqual({
      x: 1620,
      y: 5,
      width: 300,
      height: 98,
    });
    expect(effectiveRect({ x: -10, y: -10, width: 0, height: 0 }, '1:1', hd)).toEqual({
      x: 0,
      y: 0,
      width: 2,
      height: 2,
    });
    expect(
      effectiveRect({ x: Number.NaN, y: 0, width: 640, height: 360 }, 'free', hd),
    ).toMatchObject({ x: 0 });
  });

  it('moves in steps and stops at the edges', () => {
    expect(nudgeStep(hd)).toBe(54);
    expect(nudgeStep({ width: 10, height: 10 })).toBe(2);
    const square = { x: 420, y: 0, width: 1080, height: 1080 };
    expect(moveRect(square, -54, 0, hd)).toMatchObject({ x: 366, y: 0 });
    expect(moveRect(square, 5000, 0, hd)).toMatchObject({ x: 840 });
    expect(moveRect(square, 0, -54, hd)).toMatchObject({ y: 0 });
    expect(centreRect({ x: 0, y: 0, width: 1080, height: 1080 }, hd)).toEqual(square);
  });

  it('places the preview overlay in percent', () => {
    expect(overlayBox({ x: 480, y: 270, width: 960, height: 540 }, hd)).toEqual({
      left: '25%',
      top: '25%',
      width: '50%',
      height: '50%',
    });
    expect(overlayBox({ x: 1, y: 1, width: 1, height: 1 }, { width: 0, height: 0 })).toEqual({
      left: '0%',
      top: '0%',
      width: '0%',
      height: '0%',
    });
  });
});

describe('plans', () => {
  it('crops to the rectangle at its own size, re-encoded, sound copied', () => {
    const plan = planJob(facts(), requestFor(facts(), options()), CHROMIUM);
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1080, height: 1080 });
    if (plan.video.mode === 'encode') {
      expect(plan.video.transform).toMatchObject({ sx: 420, sy: 0, sw: 1080, sh: 1080 });
    }
    const readout = describePlan(plan, facts());
    const stats = readout.sections[0];
    if (stats?.kind === 'stats') {
      expect(stats.stats[0]).toMatchObject({
        value: s.sizeValue(1080, 1080),
        hint: s.kept(56),
      });
    }
    expect(notes(readout.sections)).toEqual([s.reencoded, s.soundCopied]);
    expect(progressLabel(plan)).toBe(s.reencoding);
  });

  it('crops a sideways-stored phone video as it is shown', () => {
    const phone = facts(90);
    expect(shownOf(phone)).toEqual({ width: 1080, height: 1920 });
    const rect = startingRect(shownOf(phone), '1:1');
    const plan = planJob(phone, requestFor(phone, options(rect)), CHROMIUM);
    expect(plan.video).toMatchObject({ mode: 'encode', width: 1080, height: 1080, rotation: 0 });
  });

  it('refuses a rectangle that keeps the whole picture', () => {
    expect(() => requestFor(facts(), options({ x: 0, y: 0, width: 1920, height: 1080 }))).toThrow(
      s.nothingToDo,
    );
    expect(() =>
      requestFor(facts(), options({ ratio: 'free', x: -5, y: -5, width: 99_999, height: 99_999 })),
    ).toThrow(s.nothingToDo);
  });

  it('refuses an emptied or zero side instead of cropping to a 2-pixel strip', () => {
    for (const over of [
      { width: Number.NaN },
      { height: Number.NaN },
      { width: 0, height: 0 },
      { ratio: 'free' as const, width: 0 },
      { ratio: 'free' as const, height: -40 },
    ]) {
      expect(() => requestFor(facts(), options(over))).toThrow(s.noRect);
    }
    // A side of a few pixels that was typed is still honoured.
    const thin = requestFor(facts(), options({ ratio: 'free', width: 4, height: 1080 }));
    expect(thin.crop).toEqual({ x: 420, y: 0, width: 4, height: 1080 });
  });

  it('says plainly when the browser cannot re-encode or keep the sound', () => {
    expect(() =>
      planJob(facts(), requestFor(facts(), options()), {
        ...CHROMIUM,
        webCodecs: false,
        encodeVideo: {},
      }),
    ).toThrow('This browser cannot re-encode video.');
    const mp3 = facts(0, {
      audio: { codec: 'mp3', family: 'mp3', sampleRate: 44100, channels: 2, bitRate: 128_000 },
    });
    const plan = planJob(mp3, requestFor(mp3, options()), {
      ...CHROMIUM,
      decodeAudio: false,
      encodeAudio: {},
    });
    expect(notes(describePlan(plan, mp3).sections)).toContain(s.soundDropped);
  });
});

describe('names and facts', () => {
  it('names the file and describes the shown size', () => {
    expect(outputName('dog.MOV', 'mp4')).toBe('dog-cropped.mp4');
    expect(outputName('chien 🐕.webm', 'webm')).toBe('chien 🐕-cropped.webm');
    expect(describeFacts(facts(90))).toBe(s.facts('0:30', 1080, 1920));
    expect(describeFacts(facts(0, { duration: null }))).toBeUndefined();
  });
});
