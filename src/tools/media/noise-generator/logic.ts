import { ToolError } from '@/lib/errors';
import { MAX_EXPORT_SECONDS } from './limits';
import { s } from './strings';

export type NoiseColor = 'white' | 'pink' | 'brown';

/** A source of uniform numbers in [0, 1). */
export type Random = () => number;

/**
 * Every color is scaled to the same average level (about -15 dBFS RMS) so that
 * switching color does not jump in loudness, with enough headroom that the
 * peaks of pink and brown noise practically never reach full scale.
 */
export const TARGET_RMS = 0.18;

/** Rows of the Voss-McCartney pink generator: flat to -3 dB/octave over about 16 octaves. */
const PINK_ROWS = 16;

/** Brown noise is integrated white noise; leaking below this frequency keeps it from drifting. */
const BROWN_CORNER_HZ = 20;

export const SAMPLE_RATES = [44100, 48000] as const;

/**
 * A fast generator for audio noise (not for secrets): xorshift32, seeded from
 * the platform's secure source unless a seed is given, so tests are repeatable.
 */
export function seededRandom(seed?: number): Random {
  let state = (seed ?? crypto.getRandomValues(new Uint32Array(1))[0] ?? 1) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export type NoiseSource = {
  /** Writes the next `out.length` samples. Successive calls continue the same signal. */
  fill(out: Float32Array): void;
};

function clampUnit(value: number): number {
  return value > 1 ? 1 : value < -1 ? -1 : value;
}

/** A continuous noise signal of one color at a level of `TARGET_RMS`. */
export function createNoise(color: NoiseColor, sampleRate: number, random: Random): NoiseSource {
  const uniform = () => random() * 2 - 1;

  if (color === 'white') {
    const amplitude = TARGET_RMS * Math.sqrt(3);
    return {
      fill(out) {
        for (let i = 0; i < out.length; i++) out[i] = uniform() * amplitude;
      },
    };
  }

  if (color === 'pink') {
    // Voss-McCartney: row k is redrawn every 2^k samples (the row picked by the
    // number of trailing zeros of a counter), and a fresh white value is added
    // each sample. Halving the update rate per row gives the 1/f slope.
    const rows = new Float64Array(PINK_ROWS);
    let sum = 0;
    for (let k = 0; k < PINK_ROWS; k++) {
      rows[k] = uniform();
      sum += rows[k] ?? 0;
    }
    let counter = 0;
    const scale = TARGET_RMS / Math.sqrt((PINK_ROWS + 1) / 3);
    const wrap = 1 << PINK_ROWS;
    return {
      fill(out) {
        for (let i = 0; i < out.length; i++) {
          counter = (counter + 1) % wrap;
          if (counter !== 0) {
            const row = 31 - Math.clz32(counter & -counter);
            const next = uniform();
            sum += next - (rows[row] ?? 0);
            rows[row] = next;
          }
          out[i] = clampUnit((sum + uniform()) * scale);
        }
      },
    };
  }

  // Brown: a leaky integrator of white noise. Its stationary variance is
  // (1/3) / (1 - leak^2), which sets the scale.
  const leak = Math.exp((-2 * Math.PI * BROWN_CORNER_HZ) / sampleRate);
  const scale = TARGET_RMS / Math.sqrt(1 / 3 / (1 - leak * leak));
  let level = 0;
  // Start from a settled state rather than from silence, so the first second is not quieter.
  const settle = Math.ceil(6 / (1 - leak));
  for (let i = 0; i < settle; i++) level = leak * level + uniform();
  return {
    fill(out) {
      for (let i = 0; i < out.length; i++) {
        level = leak * level + uniform();
        out[i] = clampUnit(level * scale);
      }
    },
  };
}

export type ExportRequest = {
  color: NoiseColor;
  seconds: number;
  sampleRate: number;
  stereo: boolean;
  /** 0 to 100. */
  volume: number;
};

/** Checks what the person asked for before anything is allocated. */
export function checkRequest({ seconds, sampleRate, volume }: ExportRequest): void {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > MAX_EXPORT_SECONDS) {
    throw new ToolError(s.badLength(MAX_EXPORT_SECONDS));
  }
  if (!(SAMPLE_RATES as readonly number[]).includes(sampleRate)) throw new ToolError(s.badRate);
  if (!Number.isFinite(volume) || volume < 0 || volume > 100) throw new ToolError(s.badVolume);
}

/** Linear gain for a volume from 0 to 100. */
export function volumeGain(volume: number): number {
  return Math.min(100, Math.max(0, volume)) / 100;
}

/** Noise of an exact length for a WAV file: one independent signal per channel. */
export function renderNoise(request: ExportRequest, random: Random): Float32Array[] {
  checkRequest(request);
  const { color, seconds, sampleRate, stereo, volume } = request;
  const length = seconds * sampleRate;
  const gain = volumeGain(volume);
  const channels: Float32Array[] = [];
  for (let c = 0; c < (stereo ? 2 : 1); c++) {
    const channel = new Float32Array(length);
    createNoise(color, sampleRate, random).fill(channel);
    if (gain !== 1) for (let i = 0; i < length; i++) channel[i] = (channel[i] ?? 0) * gain;
    channels.push(channel);
  }
  return channels;
}

/** Seconds of noise in the buffer that loops during playback. */
export const LOOP_SECONDS = 20;
/** Length of the crossfade that hides the loop point. */
export const SEAM_SECONDS = 0.5;

/**
 * A buffer that can loop with no audible seam. It is rendered half a second
 * longer than needed, and that extra tail is crossfaded (equal power, which
 * keeps the level of two unrelated signals steady) into the start. The sample
 * after the last one is then the signal's own continuation, so the loop point
 * has no step in it: important for brown noise, where a step would click.
 */
export function loopingNoise(
  color: NoiseColor,
  sampleRate: number,
  random: Random,
  seconds = LOOP_SECONDS,
  seamSeconds = SEAM_SECONDS,
): Float32Array {
  const length = Math.round(seconds * sampleRate);
  const seam = Math.min(length, Math.round(seamSeconds * sampleRate));
  const raw = new Float32Array(length + seam);
  createNoise(color, sampleRate, random).fill(raw);
  const out = raw.slice(0, length);
  for (let i = 0; i < seam; i++) {
    const t = (i + 0.5) / seam;
    const head = Math.sin((t * Math.PI) / 2);
    const tail = Math.cos((t * Math.PI) / 2);
    out[i] = (raw[i] ?? 0) * head + (raw[length + i] ?? 0) * tail;
  }
  return out;
}

/** The file name for an export: `pink-noise-60s.wav`. */
export function exportName(color: NoiseColor, seconds: number): string {
  return `${color}-noise-${seconds}s.wav`;
}
