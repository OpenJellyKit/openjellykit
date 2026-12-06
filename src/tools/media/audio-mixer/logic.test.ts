import { describe, expect, it } from 'vitest';
import { checkBudget, checkDuration, decodeWav, type AudioData } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import {
  DEFAULT_SETTINGS,
  MAX_SAMPLES,
  MAX_TRACKS,
  fitsBudget,
  heardFlags,
  mixTracks,
  move,
  outputFrom,
  planMix,
  renderMix,
  shapeOf,
  trackError,
  wavBytes,
  type MixOptions,
  type MixTrack,
  type TrackSettings,
} from './logic';
import { s } from './strings';
import meta from './meta';
import { sampleTracks } from './sample';

// 4,096 Hz: one frame is exactly 2^-12 s, so the offsets below are exact numbers of frames.
const R = 4096;
const FRAME = 1 / R;

const options: MixOptions = { sampleRate: null, curve: 'linear', autoLower: true };

const mono = (values: number[], rate = R): AudioData => ({
  sampleRate: rate,
  channels: [Float32Array.from(values)],
});

const stereo = (left: number[], right: number[], rate = R): AudioData => ({
  sampleRate: rate,
  channels: [Float32Array.from(left), Float32Array.from(right)],
});

const dc = (value: number, frames: number, rate = R, channels = 1): AudioData => ({
  sampleRate: rate,
  channels: Array.from({ length: channels }, () => new Float32Array(frames).fill(value)),
});

const track = (
  audio: AudioData,
  settings: Partial<TrackSettings> = {},
  name = 'track',
): MixTrack => ({ name, audio, settings: { ...DEFAULT_SETTINGS, ...settings } });

const samples = (audio: AudioData, channel = 0) => Array.from(audio.channels[channel] ?? []);

const expectSamples = (actual: number[], expected: number[]) => {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((value, index) => expect(actual[index]).toBeCloseTo(value, 6));
};

describe('mixTracks: summing at offsets', () => {
  it('adds two tracks sample by sample, the second two frames late', () => {
    // A: 0.1 0.2 0.3 0.4
    // B:         0.5 0.25 -0.5   (starts at frame 2)
    // =  0.1 0.2 0.8 0.65 -0.5   (five frames: B ends last)
    const { audio, report } = mixTracks(
      [track(mono([0.1, 0.2, 0.3, 0.4])), track(mono([0.5, 0.25, -0.5]), { offset: 2 * FRAME })],
      options,
    );
    expectSamples(samples(audio), [0.1, 0.2, 0.8, 0.65, -0.5]);
    expect(report.frames).toBe(5);
    expect(report.seconds).toBeCloseTo(5 / R, 12);
    expect(report.channels).toBe(1);
    expect(report.heardTracks).toBe(2);
    expect(report.loweredDb).toBe(0);
  });

  it('leaves silence before a track that starts after the others end', () => {
    const { audio } = mixTracks(
      [track(mono([0.5])), track(mono([0.25]), { offset: 3 * FRAME })],
      options,
    );
    expectSamples(samples(audio), [0.5, 0, 0, 0.25]);
  });

  it('rounds an offset once, to the nearest frame at the result rate', () => {
    // 1.2 frames -> 1; 1.5 frames -> 2 (halves round up, towards later).
    const at = (frames: number) =>
      samples(mixTracks([track(mono([1]), { offset: frames * FRAME })], options).audio);
    expect(at(1.2)).toEqual([0, 1]);
    expect(at(1.5)).toEqual([0, 0, 1]);
    expect(at(1.49)).toEqual([0, 1]);
  });

  it('mixes one track on its own, unchanged', () => {
    const { audio, report } = mixTracks([track(mono([0.25, -0.5, 0.75]))], options);
    expectSamples(samples(audio), [0.25, -0.5, 0.75]);
    expect(report.heardTracks).toBe(1);
    expect(report.peak).toBeCloseTo(0.75, 6);
  });
});

describe('mixTracks: negative offsets trim the start', () => {
  it('leaves out the first frames of a track that starts before the mix', () => {
    const { audio } = mixTracks(
      [track(mono([0.1, 0.2, 0.3, 0.4]), { offset: -2 * FRAME }), track(mono([0, 0, 0, 0]))],
      options,
    );
    // 0.3 0.4 at frames 0 and 1; the second track keeps the length at four.
    expectSamples(samples(audio), [0.3, 0.4, 0, 0]);
  });

  it('refuses a track that would be cut away entirely, naming it', () => {
    expect(() =>
      mixTracks([track(mono([0.1, 0.2]), { offset: -2 * FRAME }, 'voice.wav')], options),
    ).toThrow(s.startsTooEarly('voice.wav'));
  });

  it('fades in from where the trimmed track is first heard', () => {
    const { audio } = mixTracks(
      [track(dc(1, 6), { offset: -2 * FRAME, fadeIn: 2 * FRAME })],
      options,
    );
    expectSamples(samples(audio), [0, 0.5, 1, 1]);
  });
});

describe('mixTracks: sample rates', () => {
  it('brings every track to the highest rate among them', () => {
    // 0.5 s at 8 kHz (4,000 frames) and 0.25 s at 16 kHz (4,000 frames).
    const { audio, report } = mixTracks(
      [track(dc(0.25, 4000, 8000)), track(dc(0.25, 4000, 16_000))],
      options,
    );
    expect(report.sampleRate).toBe(16_000);
    expect(report.frames).toBe(8000);
    expect(report.seconds).toBeCloseTo(0.5, 9);
    const out = audio.channels[0] ?? new Float32Array();
    expect(out[2000]).toBeCloseTo(0.5, 4);
    expect(out[6000]).toBeCloseTo(0.25, 4);
  });

  it('uses a chosen rate instead', () => {
    const { report } = mixTracks([track(dc(0.25, 4000, 8000)), track(dc(0.25, 4000, 16_000))], {
      ...options,
      sampleRate: 48_000,
    });
    expect(report.sampleRate).toBe(48_000);
    expect(report.frames).toBe(24_000);
  });

  it('takes the highest rate among the heard tracks only', () => {
    const { report } = mixTracks(
      [track(dc(0.25, 4000, 8000)), track(dc(0.25, 4000, 16_000), { mute: true })],
      options,
    );
    expect(report.sampleRate).toBe(8000);
    expect(report.frames).toBe(4000);
  });

  it('refuses a rate no file can hold', () => {
    expect(() => mixTracks([track(mono([0.1]))], { ...options, sampleRate: 100 })).toThrow(
      s.badRate,
    );
  });
});

describe('mixTracks: channels', () => {
  it('centres a mono track: the same samples go to both sides of a stereo mix', () => {
    const { audio, report } = mixTracks(
      [track(mono([0.5, 0.5])), track(stereo([0.1, 0.2], [-0.1, -0.2]))],
      options,
    );
    expect(report.channels).toBe(2);
    expectSamples(samples(audio, 0), [0.6, 0.7]);
    expectSamples(samples(audio, 1), [0.4, 0.3]);
  });

  it('stays mono when every heard track is mono', () => {
    const { report } = mixTracks(
      [track(mono([0.5])), track(stereo([0.1], [0.1]), { mute: true })],
      options,
    );
    expect(report.channels).toBe(1);
  });

  it('leaves silent the channels a track does not have', () => {
    const three: AudioData = {
      sampleRate: R,
      channels: [Float32Array.of(0.1), Float32Array.of(0.2), Float32Array.of(0.3)],
    };
    const { audio } = mixTracks([track(three), track(stereo([0.5], [0.5]))], options);
    expectSamples(samples(audio, 0), [0.6]);
    expectSamples(samples(audio, 1), [0.7]);
    expectSamples(samples(audio, 2), [0.3]);
  });
});

describe('mixTracks: volume', () => {
  it('halves a sample at −6.0206 dB and doubles it at +6.0206 dB', () => {
    const half = mixTracks([track(mono([0.8, -0.4]), { gainDb: -6.0206 })], options);
    expectSamples(
      samples(half.audio).map((value) => Math.round(value * 1e4) / 1e4),
      [0.4, -0.2],
    );
    const twice = mixTracks([track(mono([0.25]), { gainDb: 6.0206 })], options);
    expect(samples(twice.audio)[0]).toBeCloseTo(0.5, 4);
  });

  it('applies each track its own volume before summing', () => {
    const { audio } = mixTracks(
      [track(mono([0.4]), { gainDb: -6.0206 }), track(mono([0.1]), { gainDb: 0 })],
      options,
    );
    expect(samples(audio)[0]).toBeCloseTo(0.3, 4);
  });
});

describe('mixTracks: fades', () => {
  it('fades in on a straight line: first sample silent, the middle at half', () => {
    const { audio } = mixTracks([track(dc(1, 8), { fadeIn: 4 * FRAME })], options);
    expectSamples(samples(audio), [0, 0.25, 0.5, 0.75, 1, 1, 1, 1]);
  });

  it('fades out on a straight line: the last sample silent', () => {
    const { audio } = mixTracks([track(dc(1, 8), { fadeOut: 4 * FRAME })], options);
    expectSamples(samples(audio), [1, 1, 1, 1, 0.75, 0.5, 0.25, 0]);
  });

  it('uses the chosen curve: equal power is sin(π/4) at the middle', () => {
    const { audio } = mixTracks([track(dc(1, 8), { fadeIn: 4 * FRAME })], {
      ...options,
      curve: 'equal-power',
    });
    expect(samples(audio)[2]).toBeCloseTo(Math.SQRT1_2, 6);
    expect(samples(audio)[0]).toBe(0);
  });

  it('fades a track where it sits in the mix, not at the mix edges', () => {
    const { audio } = mixTracks(
      [track(dc(0, 6)), track(dc(1, 4), { offset: FRAME, fadeIn: 2 * FRAME, fadeOut: 2 * FRAME })],
      options,
    );
    expectSamples(samples(audio), [0, 0, 0.5, 0.5, 0, 0]);
  });

  it('clamps a fade longer than its track to the whole track, and says so', () => {
    const shapes = [shapeOf('short.wav', dc(1, 4), { ...DEFAULT_SETTINGS, fadeIn: 1 })];
    const placement = planMix(shapes, options).tracks[0];
    expect(placement?.fadeIn).toBe(4);
    expect(placement?.fadeInClamped).toBe(true);
    expect(placement?.fadeOutClamped).toBe(false);
    const { audio } = mixTracks([track(dc(1, 4), { fadeIn: 1 })], options);
    expectSamples(samples(audio), [0, 0.25, 0.5, 0.75]);
  });
});

describe('mixTracks: mute and solo', () => {
  const three = (settings: Partial<TrackSettings>[]) =>
    mixTracks(
      [
        track(dc(0.1, 2), settings[0]),
        track(dc(0.2, 2), settings[1]),
        track(dc(0.4, 4), settings[2]),
      ],
      options,
    );

  it('leaves out a muted track, and its length', () => {
    const { audio, report } = three([{}, {}, { mute: true }]);
    expectSamples(samples(audio), [0.3, 0.3]);
    expect(report.frames).toBe(2);
    expect(report.heardTracks).toBe(2);
  });

  it('plays only the soloed tracks when any is soloed', () => {
    expectSamples(samples(three([{}, { solo: true }, {}]).audio), [0.2, 0.2]);
    expectSamples(samples(three([{ solo: true }, {}, { solo: true }]).audio), [0.5, 0.5, 0.4, 0.4]);
  });

  it('lets mute win over solo', () => {
    expectSamples(
      samples(three([{}, { solo: true }, { solo: true, mute: true }]).audio),
      [0.2, 0.2],
    );
    expect(heardFlags([{ ...DEFAULT_SETTINGS, mute: true, solo: true }])).toEqual([false]);
  });

  it('refuses a mix in which nothing would be heard', () => {
    expect(() => three([{ mute: true }, { mute: true }, { mute: true }])).toThrow(s.nothingHeard);
    expect(() => three([{ mute: true }, { mute: true, solo: true }, {}])).toThrow(s.nothingHeard);
  });
});

describe('mixTracks: going past full scale', () => {
  // 0.9 + 0.6 = 1.5 and -0.3 + -0.9 = -1.2: the peak of the sum is 1.5.
  const loud = () => [track(mono([0.9, -0.3])), track(mono([0.6, -0.9]))];

  it('lowers the whole mix just enough, and says by how many decibels', () => {
    const { audio, report } = mixTracks(loud(), options);
    expect(report.peakBefore).toBeCloseTo(1.5, 6);
    // 20 · log10(1.5) = 3.5218 dB.
    expect(report.loweredDb).toBeCloseTo(3.5218, 4);
    expect(report.peak).toBeLessThanOrEqual(1);
    expect(report.peak).toBeGreaterThan(1 - 1e-6);
    expect(report.clippedSamples).toBe(0);
    expectSamples(samples(audio), [1, -0.8]);
  });

  it('never goes over full scale after lowering, whatever the sum', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    };
    for (let round = 0; round < 20; round += 1) {
      const tracks = Array.from({ length: 4 }, () =>
        track(mono(Array.from({ length: 64 }, () => random() * 1.8 - 0.9))),
      );
      const { audio, report } = mixTracks(tracks, options);
      expect(report.peak).toBeLessThanOrEqual(1);
      if (report.peakBefore > 1) expect(report.peak).toBeGreaterThan(1 - 1e-6);
      expect(Math.max(...samples(audio).map(Math.abs))).toBeLessThanOrEqual(1);
    }
  });

  it('does not raise a quiet mix', () => {
    const { report } = mixTracks([track(mono([0.25, -0.25]))], options);
    expect(report.loweredDb).toBe(0);
    expect(report.peak).toBeCloseTo(0.25, 6);
  });

  it('counts the clipped samples when lowering is turned off', () => {
    const { audio, report } = mixTracks(loud(), { ...options, autoLower: false });
    expect(report.loweredDb).toBe(0);
    expect(report.clippedSamples).toBe(2);
    expect(report.peak).toBeCloseTo(1.5, 6);
    expectSamples(samples(audio), [1.5, -1.2]);
  });

  it('counts every channel', () => {
    const { report } = mixTracks([track(mono([0.6])), track(stereo([0.6], [0.1]))], {
      ...options,
      autoLower: false,
    });
    expect(report.clippedSamples).toBe(1);
  });
});

describe('planMix: limits and hostile values', () => {
  const shape = (settings: Partial<TrackSettings> = {}, name = 'a.wav') =>
    shapeOf(name, dc(0.1, 4), { ...DEFAULT_SETTINGS, ...settings });

  it('refuses zero tracks', () => {
    expect(() => planMix([], options)).toThrow(s.noTracks);
    expect(() => mixTracks([], options)).toThrow(s.noTracks);
  });

  it(`takes ${MAX_TRACKS} tracks and refuses more`, () => {
    expect(
      planMix(
        Array.from({ length: MAX_TRACKS }, () => shape()),
        options,
      ).tracks,
    ).toHaveLength(MAX_TRACKS);
    expect(() =>
      planMix(
        Array.from({ length: MAX_TRACKS + 1 }, () => shape()),
        options,
      ),
    ).toThrow(s.tooManyTracks(MAX_TRACKS));
  });

  it('refuses an offset that is not a number or too large, naming the track', () => {
    for (const offset of [Number.NaN, Infinity, -Infinity, 601, -601, 1e12]) {
      expect(() => planMix([shape({ offset }, 'b.wav')], options)).toThrow(
        s.badOffset('b.wav', 600),
      );
    }
    expect(planMix([shape({ offset: 600 })], options).frames).toBe(600 * R + 4);
  });

  it('refuses a volume out of range', () => {
    for (const gainDb of [Number.NaN, -61, 12.5, Infinity]) {
      expect(() => planMix([shape({ gainDb })], options)).toThrow(s.badGain('a.wav', -60, 12));
    }
  });

  it('refuses a negative, missing or huge fade', () => {
    for (const fadeIn of [Number.NaN, -0.1, 601]) {
      expect(() => planMix([shape({ fadeIn })], options)).toThrow(s.badFade('a.wav', 600));
      expect(() => planMix([shape({ fadeOut: fadeIn })], options)).toThrow(s.badFade('a.wav', 600));
    }
  });

  it('refuses a result longer than the budget', () => {
    // A minute of 48 kHz stereo starting 9 minutes in: 10 minutes, over the 8-minute budget.
    const long = {
      name: 'long.wav',
      sampleRate: 48_000,
      channels: 2,
      frames: 60 * 48_000,
      settings: { ...DEFAULT_SETTINGS, offset: 540 },
    };
    expect(() => planMix([long], options)).toThrow(s.resultTooLong(8));
    expect(planMix([{ ...long, settings: DEFAULT_SETTINGS }], options).frames).toBe(60 * 48_000);
  });

  it('places tracks by frames: start, end and the latest end as the length', () => {
    const layout = planMix(
      [shape({ offset: 10 * FRAME }), shape({ offset: -FRAME }), shape({ mute: true, offset: 99 })],
      options,
    );
    expect(
      layout.tracks.map(({ start, end, skip, heard }) => ({ start, end, skip, heard })),
    ).toEqual([
      { start: 10, end: 14, skip: 0, heard: true },
      { start: 0, end: 3, skip: 1, heard: true },
      { start: 99 * R, end: 99 * R + 4, skip: 0, heard: false },
    ]);
    expect(layout.frames).toBe(14);
  });
});

describe('fitsBudget', () => {
  it('holds up to eight minutes of 48 kHz stereo in all', () => {
    expect(MAX_SAMPLES).toBe(8 * 60 * 48_000 * 2);
    expect(fitsBudget(0, MAX_SAMPLES)).toBe(true);
    expect(fitsBudget(1, MAX_SAMPLES)).toBe(false);
    expect(fitsBudget(MAX_SAMPLES - 10, 10)).toBe(true);
  });
});

describe('renderMix', () => {
  it('writes a WAV of the size worked out beforehand', () => {
    const tracks = [track(mono([0.5, 0.5])), track(stereo([0.25], [-0.25]), { offset: 2 * FRAME })];
    const layout = planMix(
      tracks.map((item) => shapeOf(item.name, item.audio, item.settings)),
      options,
    );
    for (const bitDepth of ['16', '24', '32f'] as const) {
      const { wav, report } = renderMix(tracks, { ...options, bitDepth });
      expect(wav.length).toBe(wavBytes(layout, bitDepth));
      expect(report.frames).toBe(3);
      const back = decodeWav(wav);
      expect(back?.sampleRate).toBe(R);
      expect(back?.channels).toHaveLength(2);
      expect(Array.from(back?.channels[1] ?? [])[2]).toBeCloseTo(-0.25, 3);
    }
  });

  it('stops at full scale in a 16-bit file when lowering is off', () => {
    const { wav, report } = renderMix([track(mono([0.9])), track(mono([0.6]))], {
      ...options,
      autoLower: false,
      bitDepth: '16',
    });
    expect(report.clippedSamples).toBe(1);
    expect(new DataView(wav.buffer, wav.byteOffset).getInt16(44, true)).toBe(32_767);
  });

  it('reports progress track by track', () => {
    const calls: [number, number][] = [];
    renderMix(
      [track(mono([0.1])), track(mono([0.1]), { mute: true }), track(mono([0.1]))],
      { ...options, bitDepth: '16' },
      (done, total) => calls.push([done, total]),
    );
    expect(calls).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ]);
  });

  it('leaves the tracks it was given unchanged', () => {
    const audio = mono([0.9, 0.9]);
    mixTracks([track(audio, { gainDb: 6, fadeIn: FRAME }), track(mono([0.9]))], options);
    expect(samples(audio)).toEqual([Math.fround(0.9), Math.fround(0.9)]);
  });
});

describe('outputFrom', () => {
  it('maps the options to mix settings', () => {
    expect(
      outputFrom({ sampleRate: 'highest', curve: 'linear', autoLower: true, bitDepth: '16' }),
    ).toEqual({ sampleRate: null, curve: 'linear', autoLower: true, bitDepth: '16' });
    expect(
      outputFrom({ sampleRate: '44100', curve: 's-curve', autoLower: false, bitDepth: '32f' }),
    ).toEqual({ sampleRate: 44_100, curve: 's-curve', autoLower: false, bitDepth: '32f' });
  });
});

describe('the sample tracks', () => {
  it('mix into six seconds of stereo at 48 kHz without passing full scale', () => {
    const [pad, chime] = sampleTracks();
    const { report } = mixTracks(
      [track(pad.audio, pad.settings, 'pad'), track(chime.audio, chime.settings, 'chime')],
      { ...options, curve: 'equal-power' },
    );
    expect(report.sampleRate).toBe(48_000);
    expect(report.channels).toBe(2);
    expect(report.seconds).toBeCloseTo(6, 3);
    expect(report.peak).toBeLessThanOrEqual(1);
  });
});

describe('move', () => {
  it('moves an item up or down one place', () => {
    expect(move(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(move(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
  });

  it('leaves the list as it is at either end', () => {
    expect(move(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(move(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
    expect(move([], 0, 1)).toEqual([]);
  });
});

describe('meta', () => {
  it('says what the limits are', () => {
    expect(meta.limits?.maxFiles).toBe(MAX_TRACKS);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
    const faq = meta.faq.map((entry) => entry.a).join(' ');
    expect(faq).toContain('8 minutes');
    expect(faq).toContain(`${MAX_TRACKS} tracks`);
  });
});

describe('review: known answers worked out by hand', () => {
  it('sums a mono and a stereo track: the mono one at full level on both sides', () => {
    const { audio } = mixTracks([track(mono([0.5])), track(stereo([0.1], [-0.1]))], options);
    expectSamples(samples(audio, 0), [0.6]);
    expectSamples(samples(audio, 1), [0.4]);
  });

  it('turns decibels into gain: −20 dB is a tenth, +12 dB is ×3.98107', () => {
    const { audio } = mixTracks(
      [track(mono([0.5, 0]), { gainDb: -20 }), track(mono([0, 0.1]), { gainDb: 12 })],
      { ...options, autoLower: false },
    );
    expectSamples(samples(audio), [0.05, 0.398107]);
  });

  it('places a later track at another rate by the result rate: 0.5 s at 16 kHz is frame 8,000', () => {
    // 1 s of 0.5 at 8 kHz, and 0.25 s of 0.25 at 16 kHz starting half a second in.
    const tracks = [track(dc(0.5, 8000, 8000)), track(dc(0.25, 4000, 16_000), { offset: 0.5 })];
    const { audio, report } = mixTracks(tracks, options);
    expect(report.sampleRate).toBe(16_000);
    expect(report.frames).toBe(16_000);
    const out = audio.channels[0] ?? new Float32Array();
    expect(out[4000]).toBeCloseTo(0.5, 4);
    expect(out[10_000]).toBeCloseTo(0.75, 4);
    expect(out[14_000]).toBeCloseTo(0.5, 4);
  });

  it('rounds an offset once, at the result rate, not first at the track rate', () => {
    // 1/3 s: 2,666.67 frames at 8 kHz (2,667, ×6 would be 16,002), exactly 16,000 at 48 kHz.
    const layout = planMix(
      [shapeOf('a', dc(0.1, 800, 8000), { ...DEFAULT_SETTINGS, offset: 1 / 3 })],
      { ...options, sampleRate: 48_000 },
    );
    expect(layout.tracks[0]?.start).toBe(16_000);
    // 0.1234567 s at 44.1 kHz is 5,444.44 frames: 5,444.
    const other = planMix(
      [shapeOf('b', dc(0.1, 10, 44_100), { ...DEFAULT_SETTINGS, offset: 0.1234567 })],
      options,
    );
    expect(other.tracks[0]?.start).toBe(5444);
  });

  it('multiplies a fade-in and a fade-out that cover the same frames', () => {
    // In: 0, .25, .5, .75. Out: .75, .5, .25, 0.
    const { audio } = mixTracks([track(dc(1, 4), { fadeIn: 4 * FRAME, fadeOut: 4 * FRAME })], {
      ...options,
      autoLower: false,
    });
    expectSamples(samples(audio), [0, 0.125, 0.125, 0]);
  });

  it('fades out on equal power: sin(3π/8), sin(π/4), sin(π/8), 0', () => {
    const { audio } = mixTracks([track(dc(1, 4), { fadeOut: 4 * FRAME })], {
      ...options,
      curve: 'equal-power',
    });
    expectSamples(samples(audio), [0.92388, 0.707107, 0.382683, 0]);
  });

  it('lowers by the size of a negative peak: −1.6 becomes −1, 4.0824 dB', () => {
    const { audio, report } = mixTracks(
      [track(mono([-0.8, 0.2])), track(mono([-0.8, 0.2]))],
      options,
    );
    expect(report.loweredDb).toBeCloseTo(4.0824, 4);
    expectSamples(samples(audio), [-1, 0.25]);
    expect(report.clippedSamples).toBe(0);
  });

  it('lets a muted track start before the mix without refusing it', () => {
    const { report } = mixTracks(
      [track(mono([0.1]), { offset: -5, mute: true }), track(mono([0.2, 0.2]))],
      options,
    );
    expect(report.frames).toBe(2);
    expect(report.heardTracks).toBe(1);
  });
});

describe('review: hostile and boundary input', () => {
  it('treats samples that are not finite numbers as silence instead of silencing the mix', () => {
    // A float WAV can hold infinities and NaN; one such sample must not wipe out the rest.
    const { audio, report } = mixTracks(
      [track(mono([Infinity, 0.5, -Infinity])), track(mono([0.25, Number.NaN, 0.1]))],
      options,
    );
    expectSamples(samples(audio), [0.25, 0.5, 0.1]);
    expect(report.loweredDb).toBe(0);
    expect(report.peak).toBeCloseTo(0.5, 6);
    expect(samples(audio).every(Number.isFinite)).toBe(true);
  });

  it('mixes a 64-bit float WAV whose too-large sample decodes as infinity', () => {
    // fmt: float (3), mono, 4,096 Hz, 64 bits; data: 1e300 (past what 32 bits hold), 0.5.
    const bytes = new Uint8Array(44 + 16);
    const view = new DataView(bytes.buffer);
    [...'RIFF'].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
    view.setUint32(4, 36 + 16, true);
    [...'WAVEfmt '].forEach((c, i) => view.setUint8(8 + i, c.charCodeAt(0)));
    view.setUint32(16, 16, true);
    view.setUint16(20, 3, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, R, true);
    view.setUint32(28, R * 8, true);
    view.setUint16(32, 8, true);
    view.setUint16(34, 64, true);
    [...'data'].forEach((c, i) => view.setUint8(36 + i, c.charCodeAt(0)));
    view.setUint32(40, 16, true);
    view.setFloat64(44, 1e300, true);
    view.setFloat64(52, 0.5, true);
    const decoded = decodeWav(bytes);
    expect(decoded?.channels[0]?.[0]).toBe(Infinity);
    const { audio } = mixTracks([track(decoded ?? mono([])), track(mono([0.25, 0.25]))], options);
    expectSamples(samples(audio), [0.25, 0.75]);
  });

  it('refuses infinite and missing settings, naming a Unicode file name exactly', () => {
    const name = 'Ölçü 🎵 עברית.wav';
    const shape = (settings: Partial<TrackSettings>) =>
      shapeOf(name, dc(0.1, 4), { ...DEFAULT_SETTINGS, ...settings });
    expect(() => planMix([shape({ offset: Infinity })], options)).toThrow(s.badOffset(name, 600));
    expect(() => planMix([shape({ gainDb: Number.NaN })], options)).toThrow(
      s.badGain(name, -60, 12),
    );
    expect(() => planMix([shape({ fadeOut: -Infinity })], options)).toThrow(s.badFade(name, 600));
    expect(() => planMix([shape({ offset: -601 })], options)).toThrow(s.badOffset(name, 600));
  });

  it('takes a result of exactly the budget and refuses one frame more', () => {
    const at = (frames: number, channels: number) => ({
      name: 'big.wav',
      sampleRate: 48_000,
      channels,
      frames,
      settings: DEFAULT_SETTINGS,
    });
    expect(planMix([at(8 * 60 * 48_000, 2)], options).frames).toBe(8 * 60 * 48_000);
    expect(() => planMix([at(8 * 60 * 48_000 + 1, 2)], options)).toThrow(s.resultTooLong(8));
    // Mono: twice as long.
    expect(planMix([at(16 * 60 * 48_000, 1)], options).channels).toBe(1);
    // A stereo track makes the whole mix stereo, so a long mono track no longer fits.
    expect(() => planMix([at(16 * 60 * 48_000, 1), at(1, 2)], options)).toThrow(s.resultTooLong(8));
  });

  it('refuses a long track at a low rate that the highest rate would stretch past the budget', () => {
    const low = { name: 'low.wav', sampleRate: 8000, channels: 1, frames: 60 * 60 * 8000 };
    const high = { name: 'high.wav', sampleRate: 96_000, channels: 2, frames: 96_000 };
    expect(() =>
      planMix(
        [
          { ...low, settings: DEFAULT_SETTINGS },
          { ...high, settings: DEFAULT_SETTINGS },
        ],
        options,
      ),
    ).toThrow(s.resultTooLong(8));
  });

  it('plans eight tracks of the largest size without touching a sample, quickly', () => {
    const shapes = Array.from({ length: MAX_TRACKS }, (_, index) => ({
      name: `${index}.wav`,
      sampleRate: 48_000,
      channels: 2,
      frames: 60 * 48_000,
      settings: DEFAULT_SETTINGS,
    }));
    const started = performance.now();
    expect(planMix(shapes, options).frames).toBe(60 * 48_000);
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe('trackError', () => {
  const caught = (run: () => void): unknown => {
    try {
      run();
    } catch (error) {
      return error;
    }
    return null;
  };

  it("states this tool's 8-minute limit when the decoder refuses audio over its own larger one", () => {
    // What decoding refuses before and after a 40-minute file: the decoder's own budget, in its words.
    for (const refusal of [
      caught(() => checkDuration(3 * 60 * 60, 44_100, 1)),
      caught(() => checkBudget(40 * 60 * 44_100 * 2)),
    ]) {
      expect(refusal).toBeInstanceOf(ToolError);
      const error = trackError(refusal);
      expect(error).toBeInstanceOf(ToolError);
      expect((error as ToolError).message).toBe(s.overBudget(8));
      expect((error as ToolError).message).not.toContain('23');
    }
  });

  it('passes every other error through unchanged', () => {
    const other = new ToolError(s.noTracks);
    expect(trackError(other)).toBe(other);
    const plain = new Error('x');
    expect(trackError(plain)).toBe(plain);
    expect(trackError('text')).toBe('text');
  });
});
