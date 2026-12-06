import { describe, expect, it } from 'vitest';
import {
  CURVE,
  channelWeights,
  curvePath,
  customTarget,
  decibels,
  integratedLoudness,
  interpolator,
  judge,
  kWeighting,
  loudnessReadout,
  loudnessRange,
  measureLoudness,
  oversampling,
  percentile,
  samplePeak,
  standardTargets,
  toDb,
  truePeak,
  verdict,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const OPTIONS: Options = { target: -14, ceiling: -1, tolerance: 1 };

/** A sine of `dbfs` peak level, `seconds` long. */
function sine(rate: number, seconds: number, dbfs: number, frequency = 1000, phase = 0) {
  const amplitude = 10 ** (dbfs / 20);
  const out = new Float32Array(Math.round(rate * seconds));
  for (let n = 0; n < out.length; n += 1) {
    out[n] = amplitude * Math.sin((2 * Math.PI * frequency * n) / rate + phase);
  }
  return out;
}

function join(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function stereo(channel: Float32Array) {
  return [channel, channel.slice()];
}

describe('K-weighting', () => {
  it('gives the coefficients tabulated in BS.1770 at 48 kHz', () => {
    const { shelf, highPass } = kWeighting(48_000);
    expect(shelf.b0).toBeCloseTo(1.53512485958697, 10);
    expect(shelf.b1).toBeCloseTo(-2.69169618940638, 10);
    expect(shelf.b2).toBeCloseTo(1.19839281085285, 10);
    expect(shelf.a1).toBeCloseTo(-1.69065929318241, 10);
    expect(shelf.a2).toBeCloseTo(0.73248077421585, 10);
    expect(highPass.a1).toBeCloseTo(-1.99004745483398, 10);
    expect(highPass.a2).toBeCloseTo(0.99007225036621, 10);
    expect([highPass.b0, highPass.b1, highPass.b2]).toEqual([1, -2, 1]);
  });

  it('weights surround channels and leaves out the LFE', () => {
    expect(channelWeights(1)).toEqual([1]);
    expect(channelWeights(2)).toEqual([1, 1]);
    expect(channelWeights(5)).toEqual([1, 1, 1, 1.41, 1.41]);
    expect(channelWeights(6)).toEqual([1, 1, 1, 0, 1.41, 1.41]);
    expect(channelWeights(3)).toEqual([1, 1, 1]);
  });

  it('reads four channels as quad, with the rear pair weighted as surrounds', () => {
    expect(channelWeights(4)).toEqual([1, 1, 1.41, 1.41]);
    const rate = 48_000;
    const tone = sine(rate, 5, -23);
    const silent = new Float32Array(tone.length);
    const front = measureLoudness({ sampleRate: rate, channels: [tone, silent, silent, silent] });
    const rear = measureLoudness({ sampleRate: rate, channels: [silent, silent, tone, silent] });
    expect((rear.integrated ?? 0) - (front.integrated ?? 0)).toBeCloseTo(10 * Math.log10(1.41), 2);
  });
});

describe('EBU Tech 3341 minimum requirements', () => {
  it('case 1: stereo 1 kHz at -23 dBFS reads -23 LUFS everywhere', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: stereo(sine(48_000, 20, -23)) });
    expect(result.integrated).toBeCloseTo(-23, 1);
    expect(result.maxMomentary).toBeCloseTo(-23, 1);
    expect(result.maxShortTerm).toBeCloseTo(-23, 1);
  });

  it('case 2: stereo 1 kHz at -33 dBFS reads -33 LUFS', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: stereo(sine(48_000, 20, -33)) });
    expect(result.integrated).toBeCloseTo(-33, 1);
  });

  it('case 3: the relative gate ignores the quiet ends (-36, -23, -36 dBFS)', () => {
    const rate = 48_000;
    const signal = join(sine(rate, 10, -36), sine(rate, 60, -23), sine(rate, 10, -36));
    const result = measureLoudness({ sampleRate: rate, channels: stereo(signal) });
    expect(Math.abs((result.integrated ?? 0) + 23)).toBeLessThan(0.1);
  });

  it('case 4: the absolute and relative gates together (-72 … -23 … -72 dBFS)', () => {
    const rate = 48_000;
    const signal = join(
      sine(rate, 10, -72),
      sine(rate, 10, -36),
      sine(rate, 60, -23),
      sine(rate, 10, -36),
      sine(rate, 10, -72),
    );
    const result = measureLoudness({ sampleRate: rate, channels: stereo(signal) });
    expect(Math.abs((result.integrated ?? 0) + 23)).toBeLessThan(0.1);
  });

  it('true peak of a 12 kHz sine at 45° (samples at -9 dB, true peak -6 dB)', () => {
    const rate = 48_000;
    const tone = sine(rate, 1, -6.0206, rate / 4, Math.PI / 4);
    expect(toDb(samplePeak([tone]))).toBeCloseTo(-9.03, 1);
    const peak = toDb(truePeak([tone], rate));
    expect(peak).toBeGreaterThan(-6.0206 - 0.4);
    expect(peak).toBeLessThan(-6.0206 + 0.2);
  });

  it('true peak above full scale for a sine whose samples stay under it', () => {
    const rate = 44_100;
    const tone = sine(rate, 1, 0, rate / 4, Math.PI / 4);
    const peak = toDb(truePeak([tone], rate));
    expect(peak).toBeGreaterThan(-0.4);
    expect(peak).toBeLessThan(0.2);
  });
});

describe('EBU Tech 3342 loudness range', () => {
  it('case 1: 20 s at -20 dBFS then 20 s at -30 dBFS is 10 LU', () => {
    const rate = 48_000;
    const signal = join(sine(rate, 20, -20), sine(rate, 20, -30));
    const result = measureLoudness({ sampleRate: rate, channels: stereo(signal) });
    expect(Math.abs((result.range ?? 0) - 10)).toBeLessThan(1);
  });

  it('case 2: 20 s at -20 dBFS then 20 s at -15 dBFS is 5 LU', () => {
    const rate = 48_000;
    const signal = join(sine(rate, 20, -20), sine(rate, 20, -15));
    const result = measureLoudness({ sampleRate: rate, channels: stereo(signal) });
    expect(Math.abs((result.range ?? 0) - 5)).toBeLessThan(1);
  });

  it('a steady tone has no range', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: stereo(sine(48_000, 10, -20)) });
    expect(result.range).toBeCloseTo(0, 1);
  });
});

describe('measurement', () => {
  it('does not depend on the sample rate', () => {
    for (const rate of [8_000, 22_050, 32_000, 44_100, 96_000]) {
      const result = measureLoudness({ sampleRate: rate, channels: stereo(sine(rate, 5, -23)) });
      expect(Math.abs((result.integrated ?? 0) + 23)).toBeLessThan(0.1);
    }
  });

  it('reads a mono full-scale 1 kHz sine as about -3 LUFS', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: [sine(48_000, 5, 0)] });
    expect(result.integrated).toBeCloseTo(-3.01, 1);
  });

  it('weights a surround channel 1.41 and ignores the LFE', () => {
    const rate = 48_000;
    const tone = sine(rate, 5, -23);
    const silent = new Float32Array(tone.length);
    const front = measureLoudness({
      sampleRate: rate,
      channels: [tone, silent, silent, silent, silent, silent],
    });
    const rear = measureLoudness({
      sampleRate: rate,
      channels: [silent, silent, silent, silent, tone, silent],
    });
    const lfe = measureLoudness({
      sampleRate: rate,
      channels: [silent, silent, silent, tone, silent, silent],
    });
    expect((rear.integrated ?? 0) - (front.integrated ?? 0)).toBeCloseTo(10 * Math.log10(1.41), 2);
    expect(lfe.integrated).toBeNull();
  });

  it('gives no figures for silence, and nothing breaks on empty audio', () => {
    const silent = measureLoudness({
      sampleRate: 48_000,
      channels: stereo(new Float32Array(96_000)),
    });
    expect(silent.integrated).toBeNull();
    expect(silent.range).toBeNull();
    expect(silent.truePeak).toBe(0);
    const empty = measureLoudness({ sampleRate: 48_000, channels: [new Float32Array(0)] });
    expect(empty.integrated).toBeNull();
    expect(empty.maxMomentary).toBeNull();
    expect(empty.shortTerm.length).toBe(0);
    expect(measureLoudness({ sampleRate: 48_000, channels: [] }).integrated).toBeNull();
  });

  it('needs a whole 400 ms block for an integrated figure, and 3 s for a range', () => {
    expect(
      measureLoudness({ sampleRate: 48_000, channels: [sine(48_000, 0.39, -10)] }).integrated,
    ).toBeNull();
    const short = measureLoudness({ sampleRate: 48_000, channels: [sine(48_000, 1, -10)] });
    expect(short.integrated).not.toBeNull();
    expect(short.range).toBeNull();
  });

  it('keeps samples beyond full scale (float files) in the true peak', () => {
    const loud = sine(48_000, 1, 6);
    expect(toDb(truePeak([loud], 48_000))).toBeGreaterThan(5.9);
  });

  it('measures five minutes of stereo, one short-term value every 100 ms', () => {
    const rate = 48_000;
    const tone = sine(rate, 300, -18);
    const result = measureLoudness({ sampleRate: rate, channels: stereo(tone) });
    expect(result.shortTerm.length).toBe(3000 - 29);
    expect(result.integrated).toBeCloseTo(-18, 1);
  }, 60_000);
});

describe('gates and percentiles', () => {
  it('gates blocks at -70 LUFS absolute and 10 LU relative', () => {
    expect(integratedLoudness(new Float64Array([-80, -80]))).toBeNull();
    expect(integratedLoudness(new Float64Array([-20, -20, -40]))).toBeCloseTo(-20, 6);
    expect(integratedLoudness(new Float64Array([]))).toBeNull();
  });

  it('interpolates percentiles', () => {
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([0, 10], 0.95)).toBeCloseTo(9.5, 10);
    expect(percentile([], 0.5)).toBeNaN();
    expect(loudnessRange(new Float64Array([-90, -95]))).toBeNull();
  });
});

describe('true-peak interpolator', () => {
  it('oversamples to at least 192 kHz', () => {
    expect(oversampling(44_100)).toBe(4);
    expect(oversampling(48_000)).toBe(4);
    expect(oversampling(96_000)).toBe(2);
    expect(oversampling(192_000)).toBe(1);
  });

  it('reproduces the samples on phase 0 and has unit DC gain on every phase', () => {
    const phases = interpolator(4);
    expect(phases).toHaveLength(4);
    const zero = phases[0] ?? new Float64Array();
    expect(Array.from(zero).filter((tap) => Math.abs(tap) > 1e-12)).toEqual([1]);
    for (const taps of phases) {
      expect(taps.reduce((sum, tap) => sum + tap, 0)).toBeCloseTo(1, 12);
    }
  });

  it('never reads under the sample peak, at any rate', () => {
    const impulse = new Float32Array(100);
    impulse[50] = 0.5;
    expect(truePeak([impulse], 48_000)).toBeGreaterThanOrEqual(0.5);
    expect(truePeak([impulse], 192_000)).toBe(0.5);
  });
});

describe('targets', () => {
  const streaming = standardTargets()[0] ?? customTarget(OPTIONS);
  const ebu = standardTargets()[2] ?? customTarget(OPTIONS);

  it('reports a loud master that peaks over the ceiling', () => {
    const judgement = judge({ integrated: -10, truePeak: 10 ** (-0.5 / 20) }, streaming);
    expect(judgement.gainDb).toBeCloseTo(-4, 10);
    expect(judgement.loudness).toBe('loud');
    expect(judgement.peakOverDb).toBeCloseTo(0.5, 6);
    expect(verdict(judgement)).toBe(s.verdictBoth(s.tooLoud('4.0'), s.peakOver('0.5')));
  });

  it('says when raising a quiet file would need a limiter', () => {
    const judgement = judge({ integrated: -20, truePeak: 10 ** (-3 / 20) }, streaming);
    expect(judgement.gainDb).toBeCloseTo(6, 10);
    expect(judgement.peakAfterDb).toBeCloseTo(3, 6);
    expect(judgement.needsLimiting).toBe(true);
    expect(verdict(judgement)).toBe(s.verdictBoth(s.tooQuiet('6.0'), s.needsLimiting));
  });

  it('counts the edge of the tolerance as on target', () => {
    const judgement = judge({ integrated: -23.5, truePeak: 0.5 }, ebu);
    expect(judgement.loudness).toBe('on');
    expect(verdict(judgement)).toBe(s.onTarget);
    expect(judge({ integrated: -23.6, truePeak: 0.5 }, ebu).loudness).toBe('quiet');
  });

  it('has nothing to say without an integrated figure', () => {
    const judgement = judge({ integrated: null, truePeak: 0 }, streaming);
    expect(judgement.gainDb).toBeNull();
    expect(verdict(judgement)).toBe(s.noVerdict);
  });

  it('builds the custom target from the options', () => {
    expect(customTarget({ target: -18, ceiling: -2, tolerance: 0.5 })).toEqual({
      label: s.targetCustom('-18', '-2'),
      loudness: -18,
      tolerance: 0.5,
      ceiling: -2,
    });
    expect(fields.target.default).toBe(-14);
  });
});

describe('readout', () => {
  it('summarises the figures and judges every target', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: stereo(sine(48_000, 10, -23)) });
    const readout = loudnessReadout(result, OPTIONS);
    expect(readout.summary?.text).toBe(s.summary('-23.0', '0.0', '-23.0'));
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' ? table.rows.length : 0).toBe(5);
    const ebuRow = table?.kind === 'table' ? table.rows[2] : undefined;
    expect(ebuRow?.[3]).toBe(s.onTarget);
    expect(ebuRow?.[1]).toBe(s.gain('0.0'));
  });

  it('warns when there is nothing to measure, and notes mono', () => {
    const result = measureLoudness({ sampleRate: 48_000, channels: [new Float32Array(48_000)] });
    const readout = loudnessReadout(result, OPTIONS);
    expect(readout.summary).toBeUndefined();
    const texts = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(texts).toContain(s.noLoudness);
    expect(texts).toContain(s.monoNote);
  });

  it('formats decibels with one decimal and no negative zero', () => {
    expect(decibels(-0.04)).toBe('0.0');
    expect(decibels(-23.04)).toBe('-23.0');
    expect(decibels(-Infinity)).toBe(s.silent);
  });
});

describe('curve', () => {
  it('maps the top and the floor of the range to the edges', () => {
    expect(curvePath([0, -60], 100, 50)).toBe('M0.0 0.0 L100.0 50.0');
    expect(curvePath([-Infinity, 10], 100, 50)).toBe('M0.0 50.0 L100.0 0.0');
    expect(curvePath([])).toBe('');
  });

  it('keeps the loudest value of each stretch when there are more values than points', () => {
    const values = Array.from({ length: 1000 }, (_, index) => (index === 500 ? -10 : -50));
    const path = curvePath(values, 10, CURVE.height);
    expect(path.split(' L')).toHaveLength(10);
    expect(path).toContain(((10 / 60) * CURVE.height).toFixed(1));
  });
});
