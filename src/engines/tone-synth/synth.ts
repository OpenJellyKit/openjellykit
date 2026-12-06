import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type Waveform = 'sine' | 'square' | 'sawtooth' | 'triangle';
export type SweepCurve = 'linear' | 'log';
export type NoiseColor = 'white' | 'pink' | 'brown';

export type ToneSpec = {
  waveform: Waveform;
  /** Hz at the start of the tone. */
  frequency: number;
  /** Hz at the end of the tone. When set and different, the tone glides. */
  endFrequency?: number;
  /** How the glide moves: evenly in Hz, or evenly in octaves (default). */
  curve?: SweepCurve;
  /** Peak amplitude, 0 to 1. */
  gain: number;
  /** Seconds from the start of the sound. Default 0. */
  start?: number;
  /** Seconds from the start of the sound. Default the end of the sound. */
  end?: number;
};

export type NoiseSpec = { color: NoiseColor; gain: number };

/** What one output channel holds: tones added together, plus optional noise. */
export type ChannelSpec = { tones: readonly ToneSpec[]; noise?: NoiseSpec };

export type SynthSpec = {
  sampleRate: number;
  seconds: number;
  channels: readonly ChannelSpec[];
  /**
   * Seconds of raised-cosine fade at both ends of every tone and of the
   * noise, so that nothing starts or stops with a click. Default 0.005.
   */
  ramp?: number;
  /** Seed for the noise, so the same spec always gives the same samples. */
  seed?: number;
};

export const MIN_FREQUENCY = 1;
export const MIN_SYNTH_RATE = 8000;
export const MAX_SYNTH_RATE = 192_000;
export const MAX_SECONDS = 600;
export const MAX_CHANNELS = 8;
export const MAX_TONES = 1024;
export const DEFAULT_RAMP = 0.005;

const TAU = 2 * Math.PI;
const PINK_ROWS = 12;

const hz = (value: number) => formatNumber(value, 2);

/** Throws a ToolError naming the first thing that makes the spec unplayable. */
export function checkSpec(spec: SynthSpec): void {
  const { sampleRate, seconds, channels } = spec;
  if (!(sampleRate >= MIN_SYNTH_RATE && sampleRate <= MAX_SYNTH_RATE)) {
    throw new ToolError(s.badRate);
  }
  if (!(seconds > 0 && seconds <= MAX_SECONDS)) {
    throw new ToolError(s.badLength(MAX_SECONDS / 60));
  }
  if (channels.length < 1 || channels.length > MAX_CHANNELS) throw new ToolError(s.badChannels);
  const nyquist = sampleRate / 2;
  let toneCount = 0;
  for (const channel of channels) {
    toneCount += channel.tones.length;
    if (toneCount > MAX_TONES) throw new ToolError(s.tooManyTones(MAX_TONES));
    for (const tone of channel.tones) {
      for (const frequency of [tone.frequency, tone.endFrequency ?? tone.frequency]) {
        if (!(frequency >= MIN_FREQUENCY)) {
          throw new ToolError(s.badFrequency(hz(MIN_FREQUENCY)));
        }
        if (frequency >= nyquist) {
          throw new ToolError(s.aboveNyquist(hz(frequency), hz(sampleRate), hz(nyquist)), {
            detail: s.aboveNyquistDetail,
          });
        }
      }
      if (!(tone.gain >= 0 && tone.gain <= 1)) throw new ToolError(s.badGain);
      const start = tone.start ?? 0;
      const end = tone.end ?? seconds;
      if (!(start >= 0 && end > start && end <= seconds + 1e-9)) throw new ToolError(s.badWindow);
    }
    if (channel.noise && !(channel.noise.gain >= 0 && channel.noise.gain <= 1)) {
      throw new ToolError(s.badGain);
    }
  }
}

/** Frames (samples per channel) a spec renders to. */
export const framesOf = (spec: Pick<SynthSpec, 'sampleRate' | 'seconds'>): number =>
  Math.round(spec.seconds * spec.sampleRate);

/**
 * Cycles completed `t` seconds into a tone that lasts `length` seconds: the
 * integral of its frequency. A linear glide's frequency rises evenly in Hz; a
 * logarithmic one multiplies by the same factor every second, so it spends
 * equal time on every octave.
 */
export function cyclesAt(tone: ToneSpec, t: number, length: number): number {
  const from = tone.frequency;
  const to = tone.endFrequency ?? from;
  if (to === from || length <= 0) return from * t;
  if ((tone.curve ?? 'log') === 'linear') return from * t + ((to - from) * t * t) / (2 * length);
  const ratio = to / from;
  const logRatio = Math.log(ratio);
  return ((from * length) / logRatio) * (Math.exp((logRatio * t) / length) - 1);
}

/** The frequency, in Hz, `t` seconds into a tone that lasts `length` seconds. */
export function frequencyAt(tone: ToneSpec, t: number, length: number): number {
  const from = tone.frequency;
  const to = tone.endFrequency ?? from;
  if (to === from || length <= 0) return from;
  const progress = Math.min(1, Math.max(0, t / length));
  if ((tone.curve ?? 'log') === 'linear') return from + (to - from) * progress;
  return from * (to / from) ** progress;
}

/**
 * Smooths the jump of a square or sawtooth wave across the sample where it
 * happens (a polynomial band-limited step), which removes most of the
 * aliasing a naive square or sawtooth would fold back into the audible band.
 */
function polyBlep(phase: number, step: number): number {
  if (phase < step) {
    const x = phase / step;
    return x + x - x * x - 1;
  }
  if (phase > 1 - step) {
    const x = (phase - 1) / step;
    return x * x + x + x + 1;
  }
  return 0;
}

/**
 * One sample of a waveform at `phase` (0 to 1 through a cycle), every shape
 * starting at zero and rising, like a sine. `step` is the phase advanced per
 * sample (frequency / sample rate).
 */
export function waveSample(waveform: Waveform, phase: number, step: number): number {
  switch (waveform) {
    case 'sine':
      return Math.sin(TAU * phase);
    case 'triangle': {
      const shifted = (phase + 0.75) % 1;
      return 4 * Math.abs(shifted - 0.5) - 1;
    }
    case 'sawtooth': {
      const shifted = (phase + 0.5) % 1;
      return 2 * shifted - 1 - polyBlep(shifted, step);
    }
    case 'square':
      return (phase < 0.5 ? 1 : -1) + polyBlep(phase, step) - polyBlep((phase + 0.5) % 1, step);
  }
}

/** Raised-cosine gain at `t` seconds into something `length` long with `ramp`-second edges. */
function edgeGain(t: number, length: number, ramp: number): number {
  const edge = Math.min(ramp, length / 2);
  if (edge <= 0) return 1;
  if (t < edge) return 0.5 - 0.5 * Math.cos((Math.PI * t) / edge);
  const left = length - t;
  if (left < edge) return 0.5 - 0.5 * Math.cos((Math.PI * Math.max(0, left)) / edge);
  return 1;
}

/** A small, fast, seeded generator: noise must be repeatable, not secret. */
function xorshift(seed: number): () => number {
  let state = seed >>> 0 || 0x9e37_79b9;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x8000_0000 - 1;
  };
}

/**
 * A noise source that never leaves -1 to 1. White is flat; pink falls 3 dB
 * per octave (several random rows, each held for twice as long as the one
 * before, summed); brown falls 6 dB per octave (white noise through a leaky
 * integrator, scaled back up to a similar loudness).
 */
function noiseSource(color: NoiseColor, seed: number): () => number {
  const random = xorshift(seed);
  if (color === 'white') return random;
  if (color === 'pink') {
    const rows = Array.from({ length: PINK_ROWS }, random);
    let sum = rows.reduce((total, value) => total + value, 0);
    let counter = 0;
    return () => {
      counter = (counter + 1) & 0xffff;
      // The row to refresh is the number of trailing zeros: row 0 every other
      // sample, row 1 every fourth, and so on.
      const row =
        counter === 0
          ? PINK_ROWS - 1
          : Math.min(PINK_ROWS - 1, 31 - Math.clz32(counter & -counter));
      const next = random();
      sum += next - (rows[row] ?? 0);
      rows[row] = next;
      return (sum + random()) / (PINK_ROWS + 1);
    };
  }
  let level = 0;
  return () => {
    level = (level + 0.02 * random()) / 1.02;
    const value = level * 3.5;
    return value > 1 ? 1 : value < -1 ? -1 : value;
  };
}

type ToneState = {
  tone: ToneSpec;
  startFrame: number;
  endFrame: number;
  length: number;
};

export type Synth = {
  /** Frames in the whole sound. */
  readonly frames: number;
  /** Frames rendered so far. */
  readonly position: number;
  /** Renders the next `count` frames (fewer at the end), one array per channel. */
  next: (count: number) => Float32Array[];
};

/**
 * Renders a spec piece by piece, so that it can be played while it is being
 * made or written straight into a file. Every tone's phase is worked out from
 * its own start, not accumulated, so pieces of any size join seamlessly and
 * the result does not depend on how it was split.
 */
export function createSynth(spec: SynthSpec): Synth {
  checkSpec(spec);
  const { sampleRate, seconds } = spec;
  const ramp = spec.ramp ?? DEFAULT_RAMP;
  const frames = framesOf(spec);
  const channels = spec.channels.map((channel, index) => ({
    tones: channel.tones.map((tone): ToneState => {
      const start = tone.start ?? 0;
      const end = tone.end ?? seconds;
      return {
        tone,
        startFrame: Math.round(start * sampleRate),
        endFrame: Math.min(frames, Math.round(end * sampleRate)),
        length: end - start,
      };
    }),
    noise: channel.noise
      ? {
          gain: channel.noise.gain,
          next: noiseSource(channel.noise.color, (spec.seed ?? 1) + index * 7919),
        }
      : null,
  }));
  let position = 0;

  return {
    frames,
    get position() {
      return position;
    },
    next(count) {
      const length = Math.max(0, Math.min(Math.floor(count), frames - position));
      const from = position;
      const out = channels.map((channel) => {
        const data = new Float32Array(length);
        for (const state of channel.tones) {
          const first = Math.max(from, state.startFrame);
          const last = Math.min(from + length, state.endFrame);
          const { tone } = state;
          for (let frame = first; frame < last; frame += 1) {
            const t = (frame - state.startFrame) / sampleRate;
            const cycles = cyclesAt(tone, t, state.length);
            const phase = cycles - Math.floor(cycles);
            const step = frequencyAt(tone, t, state.length) / sampleRate;
            data[frame - from] =
              (data[frame - from] ?? 0) +
              tone.gain * edgeGain(t, state.length, ramp) * waveSample(tone.waveform, phase, step);
          }
        }
        if (channel.noise) {
          for (let index = 0; index < length; index += 1) {
            const t = (from + index) / sampleRate;
            data[index] =
              (data[index] ?? 0) +
              channel.noise.gain * edgeGain(t, seconds, ramp) * channel.noise.next();
          }
        }
        return data;
      });
      position += length;
      return out;
    },
  };
}

/** The whole sound at once, as `{ sampleRate, channels }`. */
export function synthesize(spec: SynthSpec): { sampleRate: number; channels: Float32Array[] } {
  const synth = createSynth(spec);
  return { sampleRate: spec.sampleRate, channels: synth.next(synth.frames) };
}
