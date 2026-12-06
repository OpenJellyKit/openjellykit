import {
  makeRequest,
  planJob,
  rotationMatrix,
  type Capabilities,
  type JobReport,
  type SourceFacts,
  LevelChange,
} from '@/engines/video-transcode';
import { ToolError } from '@/lib/errors';
import type { ReadoutSection } from '@/lib/readout';
import { describe, expect, it } from 'vitest';
import {
  dbText,
  describePlan,
  describeReport,
  gainOf,
  outputName,
  progressLabel,
  requestFor,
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
/** Firefox on Linux: Opus but no AAC encoder. */
const FIREFOX: Capabilities = {
  ...CHROMIUM,
  encodeAudio: { opus: { codec: 'opus', sampleRate: 48000, channels: 2 } },
};
const NO_AUDIO_ENCODER: Capabilities = { ...CHROMIUM, encodeAudio: {} };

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

const options = (over: Partial<Options> = {}): Options => ({ gain: 6, guard: true, ...over });

function texts(sections: ReadoutSection[]): string[] {
  return sections.flatMap((section) => (section.kind === 'note' ? [section.text] : []));
}

function thrown(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error('nothing was thrown');
}

describe('gainOf and dbText', () => {
  it('holds the change to the slider’s range and to half a decibel', () => {
    expect(gainOf({ gain: 6 })).toBe(6);
    expect(gainOf({ gain: 6.3 })).toBe(6.5);
    expect(gainOf({ gain: 99 })).toBe(20);
    expect(gainOf({ gain: -99 })).toBe(-20);
    expect(gainOf({ gain: Number.NaN })).toBe(0);
  });

  it('writes a change with its sign', () => {
    expect(dbText(6)).toBe('+6');
    expect(dbText(-3.5)).toBe('-3.5');
    expect(dbText(4.123)).toBe('+4.1');
    expect(dbText(0.01)).toBe('0');
  });
});

describe('requestFor', () => {
  it('asks the engine for the change and the guard, and nothing else', () => {
    expect(requestFor(options())).toEqual(makeRequest({ audioGain: 6, gainGuard: true }));
    expect(requestFor(options({ gain: -10, guard: false }))).toEqual(
      makeRequest({ audioGain: -10, gainGuard: false }),
    );
  });

  it('refuses 0 dB in words', () => {
    const error = thrown(() => requestFor(options({ gain: 0 })));
    expect(error).toBeInstanceOf(ToolError);
    expect(error.message).toBe(s.nothingToDo);
  });
});

describe('outputName', () => {
  it('says which way the volume went', () => {
    expect(outputName('party.MOV', 6, 'mp4')).toBe('party-louder.mp4');
    expect(outputName('talk.webm', -6, 'webm')).toBe('talk-quieter.webm');
  });
});

describe('the plan, in words', () => {
  it('copies the picture of an MP4 and re-encodes only the sound', () => {
    const plan = planJob(facts(), requestFor(options()), CHROMIUM);
    expect(plan.video.mode).toBe('copy');
    expect(plan.audio.mode).toBe('encode');
    expect(progressLabel(plan)).toBe(s.working);
    const readout = describePlan(plan, 6, true);
    expect(texts(readout.sections)).toEqual([s.pictureCopied, s.soundAac, s.guardOn]);
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats[0]?.value).toBe(s.db('+6'));
    expect(stats?.kind === 'stats' && stats.stats[1]?.value).toBe('1:00');
  });

  it('says when the sound goes into the MP4 as Opus, and when the guard is off', () => {
    const plan = planJob(facts(), requestFor(options({ guard: false })), FIREFOX);
    expect(plan.notes).toContain('audio-opus-in-mp4');
    expect(texts(describePlan(plan, 6, false).sections)).toEqual([
      s.pictureCopied,
      s.soundOpus,
      s.guardOff,
    ]);
  });

  it('a quieter change never needs the guard', () => {
    const plan = planJob(facts(), requestFor(options({ gain: -6 })), CHROMIUM);
    expect(texts(describePlan(plan, -6, true).sections)).toContain(s.quieter);
  });

  it('refuses in words where there is no sound or no audio encoder', () => {
    expect(
      thrown(() => planJob(facts({ audio: null }), requestFor(options()), CHROMIUM)).message,
    ).toMatch(/sound/i);
    expect(thrown(() => planJob(facts(), requestFor(options()), NO_AUDIO_ENCODER))).toBeInstanceOf(
      ToolError,
    );
  });
});

describe('describeReport', () => {
  const report = (audio: NonNullable<JobReport['audio']>): JobReport => ({ audio });

  it('says what was applied, from what the job measured', () => {
    const base = { requestedDb: 6, appliedDb: 6, limited: false, peakDb: -12, clippedSamples: 0 };
    expect(describeReport(report(base), 6)).toBe(s.applied('+6'));
    expect(describeReport(report({ ...base, appliedDb: 3.37, limited: true }), 6)).toBe(
      s.limited('+3.4', '+6'),
    );
    expect(describeReport(report({ ...base, appliedDb: 0, limited: true, peakDb: -0.5 }), 6)).toBe(
      s.noRoom('-0.5'),
    );
    expect(describeReport(report({ ...base, clippedSamples: 1 }), 6)).toBe(s.clipped(1, '+6'));
    expect(s.clipped(1, '+6')).toMatch(/1 sample was/);
    expect(s.clipped(1200, '+6')).toMatch(/1,200 samples were/);
    expect(describeReport(report({ ...base, peakDb: null }), 6)).toBe(s.silent('+6'));
    expect(describeReport(null, -3)).toBe(s.applied('-3'));
  });
});

describe('review probes: the level against known sample values', () => {
  it('+6.02 dB doubles a sample; a guard holds +12 dB on a -6 dBFS peak to 5.02 dB', () => {
    const level = new LevelChange(20 * Math.log10(2), true);
    const plane = new Float32Array([0.25, -0.25, 0.1]);
    level.measure([plane]);
    level.apply([plane]);
    expect(Array.from(plane).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.5, -0.5, 0.2]);

    const held = new LevelChange(12, true);
    const loud = new Float32Array([0.5, -0.5, 0.25]);
    held.measure([loud]);
    held.apply([loud]);
    const report = held.report();
    expect(report.appliedDb).toBe(5.02);
    expect(report.limited).toBe(true);
    expect(report.clippedSamples).toBe(0);
    // The loudest sample ends just under -1 dBFS.
    expect(20 * Math.log10(Math.abs(loud[0]!))).toBeLessThanOrEqual(-1 + 1e-6);
    expect(describeReport({ audio: report }, 12)).toBe(s.limited('+5', '+12'));
  });

  it('with the guard off counts every sample pushed past full scale', () => {
    const level = new LevelChange(20, false);
    const plane = new Float32Array([0.05, 0.2, -0.3, 0.09]);
    level.measure([plane]);
    level.apply([plane]);
    expect(Array.from(plane).map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.5, 1, -1, 0.9]);
    expect(level.report().clippedSamples).toBe(2);
    expect(describeReport({ audio: level.report() }, 20)).toBe(s.clipped(2, '+20'));
  });

  it('refuses a tiny or non-numeric change as nothing to do, and never asks for more than 20 dB', () => {
    expect(() => requestFor({ gain: -0.2, guard: true })).toThrow(s.nothingToDo);
    expect(() => requestFor({ gain: Number.POSITIVE_INFINITY, guard: true })).toThrow(
      s.nothingToDo,
    );
    expect(requestFor({ gain: 1e9, guard: false }).audioGain).toBe(20);
  });
});

describe('review probes: the words without an audio encoder', () => {
  it('name the same browsers as the page’s own answer, not fewer', () => {
    const error = thrown(() => planJob(facts(), requestFor(options()), NO_AUDIO_ENCODER));
    expect((error as ToolError).detail).toMatch(/Chrome, Edge and Firefox/);
  });
});
