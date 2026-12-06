import {
  elementFrameTimes,
  planJob,
  rotationMatrix,
  type Capabilities,
  type SourceFacts,
} from '@/engines/video-transcode';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import { describePlan, outputName, progressLabel, requestFor, speedOf, speedText } from './logic';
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

function facts(over: Partial<SourceFacts> = {}): SourceFacts {
  return {
    container: 'mp4',
    demuxed: true,
    notDemuxed: null,
    duration: 60,
    size: 30_000_000,
    video: {
      codec: 'avc1.640028',
      family: 'avc',
      width: 1920,
      height: 1080,
      rotation: 0,
      mirrored: false,
      matrix: rotationMatrix(0),
      frameRate: 30,
      bitRate: 4_000_000,
      frameCount: 1800,
      keyframes: [0, 2],
      colorSpace: null,
    },
    audio: { codec: 'mp4a.40.2', family: 'aac', sampleRate: 48000, channels: 2, bitRate: 128_000 },
    ...over,
  };
}

const options = (over: Partial<Options> = {}): Options => ({
  speed: 2,
  audio: 'keep-pitch',
  ...over,
});

const notes = (sections: ReadoutSection[]) =>
  sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));

describe('speed', () => {
  it('holds the speed to 0.25–4 and two decimals', () => {
    expect(speedOf({ speed: 2 })).toBe(2);
    expect(speedOf({ speed: 0.1 })).toBe(0.25);
    expect(speedOf({ speed: 9 })).toBe(4);
    expect(speedOf({ speed: 1.3333 })).toBe(1.33);
    expect(speedOf({ speed: Number.NaN })).toBe(1);
    expect(speedText(0.25)).toBe('0.25');
    expect(speedText(2)).toBe('2');
    expect(speedText(1.5)).toBe('1.5');
  });

  it('refuses 1×, where nothing would change', () => {
    expect(() => requestFor(options({ speed: 1 }))).toThrow(s.nothingToDo);
    expect(() => requestFor(options({ speed: 1.001 }))).toThrow(s.nothingToDo);
  });

  it('maps each sound choice onto the engine', () => {
    expect(requestFor(options())).toMatchObject({
      speed: 2,
      audio: 'keep',
      speedAudio: 'keep-pitch',
    });
    expect(requestFor(options({ audio: 'change-pitch' }))).toMatchObject({
      audio: 'keep',
      speedAudio: 'change-pitch',
    });
    expect(requestFor(options({ audio: 'drop' }))).toMatchObject({ audio: 'drop' });
  });
});

describe('plans', () => {
  it('slows a file read by playing it without repeating a frame (as the copy says)', () => {
    const webm = facts({
      container: 'webm',
      demuxed: false,
      notDemuxed: 'not-mp4',
      video: { ...facts().video!, codec: 'vp8', family: 'vp8', matrix: null, keyframes: [] },
    });
    const plan = planJob(webm, requestFor(options({ speed: 0.25 })), CHROMIUM);
    expect(plan.source).toBe('element');
    expect(plan.video).toMatchObject({ mode: 'encode', frameRate: 7.5 });
    // One seek per output frame: 7.5 output frames a second at a quarter speed is 30 of source.
    const { rate, times } = elementFrameTimes(plan);
    expect(rate).toBe(30);
    expect(times).toHaveLength(60 * 30);
    expect(plan.outputDuration * 7.5).toBeCloseTo(times.length, 6);
    expect(speedOf({ speed: Number.POSITIVE_INFINITY })).toBe(1);
    expect(speedOf({ speed: -3 })).toBe(0.25);
  });

  it('halves the length at 2× and doubles it at 0.5×', () => {
    const fast = planJob(facts(), requestFor(options()), CHROMIUM);
    expect(fast.outputDuration).toBe(30);
    const slow = planJob(facts(), requestFor(options({ speed: 0.5 })), CHROMIUM);
    expect(slow.outputDuration).toBe(120);
    const quarter = planJob(facts(), requestFor(options({ speed: 0.25 })), CHROMIUM);
    expect(quarter.outputDuration).toBe(240);
    const four = planJob(facts(), requestFor(options({ speed: 4 })), CHROMIUM);
    expect(four.outputDuration).toBe(15);
  });

  it('describes the new length, the sound and the quality before saving', () => {
    const plan = planJob(facts(), requestFor(options()), CHROMIUM);
    const readout = describePlan(plan, facts(), 2);
    const stats = readout.sections[0];
    expect(stats).toMatchObject({ kind: 'stats' });
    if (stats?.kind === 'stats') {
      expect(stats.stats[0]).toMatchObject({ value: '0:30', hint: s.oldLength('1:00') });
      expect(stats.stats[1]?.value).toBe(s.factorValue('2'));
    }
    expect(notes(readout.sections)).toEqual([s.reencoded, s.soundStretched]);
  });

  it('says when the pitch follows, when sound is removed, and when frames are left out', () => {
    const tape = planJob(facts(), requestFor(options({ audio: 'change-pitch' })), CHROMIUM);
    expect(notes(describePlan(tape, facts(), 2).sections)).toContain(s.soundTape);
    const drop = planJob(facts(), requestFor(options({ audio: 'drop', speed: 4 })), CHROMIUM);
    const said = notes(describePlan(drop, facts(), 4).sections);
    expect(said).toContain(s.soundRemoved);
    expect(said).toContain(s.capped);
    const slow = planJob(facts(), requestFor(options({ speed: 0.5 })), CHROMIUM);
    expect(notes(describePlan(slow, facts(), 0.5).sections)).toContain(s.slower);
  });

  it('warns before saving when the browser cannot keep the sound', () => {
    const plan = planJob(facts(), requestFor(options()), SAFARI);
    expect(notes(describePlan(plan, facts(), 2).sections)).toContain(s.soundDropped);
    const silent = facts({ audio: null });
    const quiet = planJob(silent, requestFor(options()), SAFARI);
    expect(notes(describePlan(quiet, silent, 2).sections)).toContain(s.noSound);
  });

  it('names the file after the speed, Unicode kept', () => {
    expect(outputName('walk.MOV', 2, 'mp4')).toBe('walk-2x.mp4');
    expect(outputName('прогулка 🏃.mp4', 0.25, 'webm')).toBe('прогулка 🏃-0.25x.webm');
    const plan = planJob(facts(), requestFor(options()), CHROMIUM);
    expect(progressLabel(plan)).toBe(s.reencoding);
    expect(progressLabel({ ...plan, source: 'element' })).toBe(s.reencodingSlow);
  });

  it('says plainly when the browser cannot re-encode', () => {
    expect(() =>
      planJob(facts(), requestFor(options()), { ...CHROMIUM, webCodecs: false, encodeVideo: {} }),
    ).toThrow('This browser cannot re-encode video.');
  });
});
