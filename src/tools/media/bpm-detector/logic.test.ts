import { describe, expect, it } from 'vitest';
import { synthesize } from '@/engines/tone-synth';
import { ToolError } from '@/lib/errors';
import {
  RANGES,
  SAMPLE_BPM,
  analyseRhythm,
  sampleGroove,
  clarityLevel,
  exactBpm,
  findTempo,
  tapMessage,
  tempoReadout,
  wholeBpm,
  type Rhythm,
} from './logic';
import { fields } from './options';
import { s } from './strings';

/** An autocorrelation with a clean peak at every multiple of `period` frames. */
function rhythmWithPeriod(period: number, seconds = 30, frameRate = 86): Rhythm {
  const acf = new Float64Array(2000);
  for (let lag = 0; lag < acf.length; lag += 1) {
    const distance = Math.abs(lag / period - Math.round(lag / period)) * period;
    acf[lag] = Math.exp(-(distance * distance) / 4);
  }
  return { acf, frameRate, seconds, analysedSeconds: Math.min(seconds, 600) };
}

describe('findTempo', () => {
  it('reads the tempo of a regular pulse', () => {
    // 43 frames at 86 frames a second is 120 BPM.
    const estimate = findTempo(rhythmWithPeriod(43), '80-160');
    expect(estimate.bpm).toBeCloseTo(120, 1);
    expect(clarityLevel(estimate.clarity)).toBe('strong');
  });

  it('reports the same pulse at half time in a slower range', () => {
    expect(findTempo(rhythmWithPeriod(43), '60-120').bpm).toBeCloseTo(60, 1);
  });

  it('refuses audio too short to judge', () => {
    expect(() => findTempo(rhythmWithPeriod(43, 3), '80-160')).toThrow(
      new ToolError(s.tooShort(6)),
    );
  });

  it('says when no beat repeats', () => {
    const flat: Rhythm = {
      acf: new Float64Array(2000),
      frameRate: 86,
      seconds: 20,
      analysedSeconds: 20,
    };
    expect(() => findTempo(flat, '80-160')).toThrow(new ToolError(s.noBeat));
  });

  it('has a range for every option', () => {
    for (const option of fields.range.options) {
      const [min, max] = RANGES[option.value];
      expect(max).toBe(min * 2);
    }
  });
});

describe('readout', () => {
  it('shows the tempo, its half and double, and the analysed length', () => {
    const rhythm = rhythmWithPeriod(43, 700);
    const readout = tempoReadout(rhythm, findTempo(rhythm, '80-160'), '80-160');
    expect(readout.summary?.text).toBe(s.summary('120'));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' ? stats.stats.map((stat) => stat.value) : []).toEqual([
      s.bpm('120'),
      s.bpm('60.0'),
      s.bpm('240.0'),
      s.clarityStrong,
    ]);
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toContain(s.firstMinutes(10, '11:40'));
  });

  it('warns when the beat is weak', () => {
    const rhythm = rhythmWithPeriod(43);
    const readout = tempoReadout(rhythm, { bpm: 97.04, clarity: 0.05, others: [] }, '80-160');
    expect(readout.summary?.tone).toBe('warn');
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toContain(s.weakNote);
  });

  it('lists other tempos that fit', () => {
    const rhythm = rhythmWithPeriod(43);
    const readout = tempoReadout(
      rhythm,
      { bpm: 120, clarity: 0.5, others: [{ bpm: 90, strength: 0.71 }] },
      '80-160',
    );
    const others = readout.sections.find(
      (section) => section.kind === 'rows' && section.title === s.othersTitle,
    );
    expect(others?.kind === 'rows' ? others.rows[0] : null).toEqual({
      label: s.bpm('90.0'),
      value: s.otherRow('71 %'),
    });
  });

  it('rounds tempos for display', () => {
    expect(wholeBpm(127.6)).toBe('128');
    expect(exactBpm(127.96)).toBe('128.0');
    expect(exactBpm(99.94)).toBe('99.9');
    expect(clarityLevel(0.1)).toBe('moderate');
    expect(clarityLevel(0.05)).toBe('weak');
  });
});

describe('tap messages', () => {
  it('walks from no taps to a comparison', () => {
    expect(tapMessage(0, null, null)).toBe(s.tapIdle);
    expect(tapMessage(1, null, 120)).toBe(s.tapOne);
    expect(tapMessage(2, 119.6, null)).toBe(s.tapped('119.6'));
    expect(tapMessage(4, 121, 120)).toBe(s.tapAgrees('121.0'));
    expect(tapMessage(4, 60, 120)).toBe(s.tapHalf('60.0'));
    expect(tapMessage(4, 240, 120)).toBe(s.tapDouble('240.0'));
    expect(tapMessage(4, 90, 120)).toBe(s.tapDiffers('90.0'));
  });
});

describe('sample', () => {
  it('is found at its own tempo', () => {
    const rhythm = analyseRhythm(synthesize(sampleGroove()));
    const estimate = findTempo(rhythm, '80-160');
    expect(Math.abs(estimate.bpm - SAMPLE_BPM)).toBeLessThan(0.3);
    expect(clarityLevel(estimate.clarity)).toBe('strong');
  });
});
