/**
 * Tempo analysis: an onset-strength envelope from spectral flux and its
 * autocorrelation via FFT Wiener–Khinchin. Pure and synchronous; no strings.
 */
import { fft, windowCoefficients } from '@/engines/audio-analysis';
import { MAX_ANALYSIS_SECONDS, type Envelope } from './estimate';

export {
  ANALYSIS_RATE,
  MAX_ANALYSIS_SECONDS,
  MIN_SECONDS,
  TAP_MEMORY,
  TAP_RESET_MS,
  combScore,
  compareTempos,
  estimateTempo,
  refinePeriod,
  tapTempo,
  type Agreement,
  type Envelope,
  type TempoCandidate,
  type TempoEstimate,
} from './estimate';

/** The longest lag the autocorrelation is computed to, in seconds. */
const MAX_LAG_SECONDS = 24;
/** Below this the onset envelope varies too little to hold a rhythm. */
const MIN_ONSET_VARIANCE = 1e-3;

function nextPow2(value: number): number {
  let size = 1;
  while (size < value) size <<= 1;
  return size;
}

/** Window and hop for a sample rate: about 46 ms windows, four hops each. */
export function frameSizes(sampleRate: number): { window: number; hop: number } {
  const window = sampleRate <= 32_000 ? 1024 : sampleRate <= 64_000 ? 2048 : 4096;
  return { window, hop: window / 4 };
}

/**
 * Onset strength: how much the log-magnitude spectrum rises from each frame
 * to the next, summed over frequencies, with the local average taken away
 * and negatives cut, so only sudden rises (beats, notes) remain.
 */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): Envelope {
  const { window, hop } = frameSizes(sampleRate);
  const frameRate = sampleRate / hop;
  const frames = samples.length < window ? 0 : Math.floor((samples.length - window) / hop) + 1;
  const flux = new Float64Array(frames);
  if (frames === 0) return { values: flux, frameRate };

  const coefficients = windowCoefficients('hann', window);
  const bins = window / 2 + 1;
  // Magnitudes relative to a full-scale sine (window / 4 through a Hann window), then
  // compressed: loud and quiet passages count alike, and the faint, shifting leakage of a
  // steady tone stays near zero instead of being magnified into a false rhythm.
  const scale = 100 / (window / 4);
  const re = new Float64Array(window);
  const im = new Float64Array(window);
  let previous = new Float64Array(bins);
  let current = new Float64Array(bins);
  for (let frame = 0; frame < frames; frame += 1) {
    const offset = frame * hop;
    for (let i = 0; i < window; i += 1) {
      re[i] = (samples[offset + i] ?? 0) * (coefficients[i] ?? 0);
      im[i] = 0;
    }
    fft(re, im);
    let rise = 0;
    for (let b = 0; b < bins; b += 1) {
      const real = re[b] ?? 0;
      const imaginary = im[b] ?? 0;
      const level = Math.log1p(scale * Math.sqrt(real * real + imaginary * imaginary));
      current[b] = level;
      const change = level - (previous[b] ?? 0);
      if (change > 0 && frame > 0) rise += change;
    }
    flux[frame] = rise;
    [previous, current] = [current, previous];
  }

  // Take away a running mean over about half a second, then keep the rises.
  const half = Math.max(1, Math.round(frameRate * 0.25));
  const values = new Float64Array(frames);
  let sum = 0;
  let from = 0;
  let to = 0;
  for (let t = 0; t < frames; t += 1) {
    while (to < Math.min(frames, t + half + 1)) {
      sum += flux[to] ?? 0;
      to += 1;
    }
    while (from < t - half) {
      sum -= flux[from] ?? 0;
      from += 1;
    }
    values[t] = Math.max(0, (flux[t] ?? 0) - sum / (to - from));
  }
  // A light smoothing so that peaks between frames can be located.
  const smooth = new Float64Array(frames);
  for (let t = 0; t < frames; t += 1) {
    smooth[t] =
      0.25 * (values[t - 1] ?? values[t] ?? 0) +
      0.5 * (values[t] ?? 0) +
      0.25 * (values[t + 1] ?? values[t] ?? 0);
  }
  return { values: smooth, frameRate };
}

/** Unbiased autocorrelation of the envelope (its mean removed), normalised so lag 0 is 1. */
export function autocorrelate(envelope: Envelope): Float64Array {
  const { values, frameRate } = envelope;
  const n = values.length;
  const maxLag = Math.min(n - 1, Math.round(MAX_LAG_SECONDS * frameRate));
  if (maxLag < 1) return new Float64Array(0);
  let mean = 0;
  for (let t = 0; t < n; t += 1) mean += values[t] ?? 0;
  mean /= n;

  // Wiener–Khinchin: zero-pad to >= n + maxLag so circular correlation equals linear correlation.
  const size = nextPow2(n + maxLag);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  for (let t = 0; t < n; t += 1) re[t] = (values[t] ?? 0) - mean;
  fft(re, im);
  for (let k = 0; k < size; k += 1) {
    const r = re[k]!;
    const i = im[k]!;
    re[k] = r * r + i * i;
    im[k] = 0;
  }
  // Power spectrum is real and even, so its forward FFT equals size * inverse FFT (real part).
  fft(re, im);

  const invSize = 1 / size;
  const acf = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) {
    acf[lag] = (re[lag]! * invSize) / (n - lag);
  }
  const zero = acf[0] ?? 0;
  // A steady sound leaves only rounding noise in the envelope: nothing to correlate.
  if (zero < MIN_ONSET_VARIANCE) return new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) acf[lag] = (acf[lag] ?? 0) / zero;
  return smoothPeaks(acf);
}

/**
 * Gaussian smoothing (sigma of 1.5 frames). An onset peak is a frame or two
 * wide, narrower than the step between candidate periods; widened and
 * rounded, peaks can be read between frames and located by a parabola.
 * Symmetric, so it does not move them.
 */
export function smoothPeaks(acf: Float64Array): Float64Array {
  const sigma = 1.5;
  const reach = 5;
  const kernel: number[] = [];
  let total = 0;
  for (let k = -reach; k <= reach; k += 1) {
    const weight = Math.exp(-(k * k) / (2 * sigma * sigma));
    kernel.push(weight);
    total += weight;
  }
  const out = new Float64Array(acf.length);
  for (let lag = 0; lag < acf.length; lag += 1) {
    let sum = 0;
    for (let k = -reach; k <= reach; k += 1) {
      // Mirror at lag 0: the autocorrelation is even.
      const index = Math.min(acf.length - 1, Math.abs(lag + k));
      sum += (kernel[k + reach] ?? 0) * (acf[index] ?? 0);
    }
    out[lag] = sum / total;
  }
  return out;
}

/** Mix to mono, keep at most the analysed length, and return the autocorrelation. */
export function analyseRhythm(audio: { sampleRate: number; channels: Float32Array[] }): {
  acf: Float64Array;
  frameRate: number;
  seconds: number;
  analysedSeconds: number;
} {
  const { sampleRate, channels } = audio;
  const frames = channels[0]?.length ?? 0;
  const used = Math.min(frames, Math.floor(MAX_ANALYSIS_SECONDS * sampleRate));
  const mono = new Float32Array(used);
  const count = channels.length;
  for (const channel of channels) {
    for (let n = 0; n < used; n += 1) mono[n] = (mono[n] ?? 0) + (channel[n] ?? 0) / count;
  }
  const envelope = onsetEnvelope(mono, sampleRate);
  return {
    acf: autocorrelate(envelope),
    frameRate: envelope.frameRate,
    seconds: frames / sampleRate,
    analysedSeconds: used / sampleRate,
  };
}
