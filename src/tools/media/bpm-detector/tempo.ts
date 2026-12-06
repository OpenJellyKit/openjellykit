/**
 * Tempo estimation: an onset-strength envelope from spectral flux, its
 * autocorrelation, then a comb over the autocorrelation to choose the beat
 * period within a one-octave range. Pure and synchronous; no strings.
 */
import { fft, windowCoefficients } from '@/engines/audio-analysis';

/** The rate audio is decoded at for analysis: plenty for rhythm, and quick. */
export const ANALYSIS_RATE = 22_050;
/** Only this much of a file is analysed, from the start. */
export const MAX_ANALYSIS_SECONDS = 600;
/** Shorter than this, a tempo cannot be told from a handful of beats. */
export const MIN_SECONDS = 6;
/** The longest lag the autocorrelation is computed to, in seconds. */
const MAX_LAG_SECONDS = 24;
/** Below this the onset envelope varies too little to hold a rhythm. */
const MIN_ONSET_VARIANCE = 1e-3;
/** Multiples of the beat the comb listens to when scoring a tempo. */
const COMB_MULTIPLES = 4;

export type Envelope = { values: Float64Array; frameRate: number };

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
  const centred = new Float64Array(n);
  for (let t = 0; t < n; t += 1) centred[t] = (values[t] ?? 0) - mean;
  const acf = new Float64Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag += 1) {
    let sum = 0;
    for (let t = lag; t < n; t += 1) sum += (centred[t] as number) * (centred[t - lag] as number);
    acf[lag] = sum / (n - lag);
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

function at(acf: Float64Array, lag: number): number {
  const low = Math.floor(lag);
  if (low < 0 || low + 1 >= acf.length) return 0;
  const fraction = lag - low;
  return (acf[low] ?? 0) * (1 - fraction) + (acf[low + 1] ?? 0) * fraction;
}

/**
 * How strongly the autocorrelation repeats at a tempo's beat period and its
 * multiples, with half weight on the half-beats between them. Most music
 * divides the beat in two, and the half-beats are what tell a beat from a
 * span of one and a half beats when off-beat hats make every half-beat strong.
 */
export function combScore(acf: Float64Array, frameRate: number, bpm: number): number {
  const period = (60 * frameRate) / bpm;
  let score = 0;
  for (let k = 1; k <= COMB_MULTIPLES; k += 1) {
    score += at(acf, k * period) + 0.5 * at(acf, (k - 0.5) * period);
  }
  return score / (1.5 * COMB_MULTIPLES);
}

/**
 * The period of a beat to a fraction of a frame: the peaks of the
 * autocorrelation near each multiple of a first guess, located by a parabola,
 * and a line through the origin fitted to them.
 */
export function refinePeriod(acf: Float64Array, roughPeriod: number): number {
  let numerator = 0;
  let denominator = 0;
  for (let k = 1; k * roughPeriod + 3 < acf.length; k += 1) {
    const centre = Math.round(k * roughPeriod);
    let best = centre;
    for (let lag = centre - 2; lag <= centre + 2; lag += 1) {
      if ((acf[lag] ?? -Infinity) > (acf[best] ?? -Infinity)) best = lag;
    }
    const left = acf[best - 1] ?? 0;
    const middle = acf[best] ?? 0;
    const right = acf[best + 1] ?? 0;
    const curve = left - 2 * middle + right;
    const shift = curve < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curve)) : 0;
    const peak = best + shift;
    // Only clear peaks count; noise between beats would drag the line.
    if (middle <= 0) continue;
    numerator += k * peak * middle;
    denominator += k * k * middle;
  }
  return denominator > 0 ? numerator / denominator : roughPeriod;
}

export type TempoCandidate = { bpm: number; strength: number };

export type TempoEstimate = {
  bpm: number;
  /** 0 to 1: how far the winning tempo stands above the rest of the range. */
  clarity: number;
  /** Other tempos in the range that also fit, strongest first, with strength relative to the winner. */
  others: TempoCandidate[];
};

/**
 * The tempo in [min, max) that best fits the autocorrelation. The range
 * spans one octave at most, which settles the half- or double-time question
 * the way the person chose. Null when nothing repeats.
 */
export function estimateTempo(
  acf: Float64Array,
  frameRate: number,
  min: number,
  max: number,
): TempoEstimate | null {
  const step = 0.05;
  const scores: number[] = [];
  const tempos: number[] = [];
  for (let bpm = min; bpm < max - 1e-9; bpm += step) {
    tempos.push(bpm);
    scores.push(combScore(acf, frameRate, bpm));
  }
  if (scores.length === 0) return null;
  let bestIndex = 0;
  for (let i = 1; i < scores.length; i += 1) {
    if ((scores[i] ?? -Infinity) > (scores[bestIndex] ?? -Infinity)) bestIndex = i;
  }
  const best = scores[bestIndex] ?? 0;
  if (!(best > 0.02)) return null;

  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const clarity = Math.max(0, Math.min(1, (best - median) / (1 - median)));

  const rough = (60 * frameRate) / (tempos[bestIndex] ?? min);
  const refined = (60 * frameRate) / refinePeriod(acf, rough);
  // Refinement only sharpens the estimate; it may not wander off the peak.
  const bpm =
    Math.abs(refined - (tempos[bestIndex] ?? min)) < 1 ? refined : (tempos[bestIndex] ?? min);

  const peaks: TempoCandidate[] = [];
  for (let i = 1; i < scores.length - 1; i += 1) {
    const score = scores[i] ?? 0;
    if (i === bestIndex || score <= 0) continue;
    if (score >= (scores[i - 1] ?? 0) && score > (scores[i + 1] ?? 0)) {
      const tempo = tempos[i] ?? 0;
      if (Math.abs(tempo / bpm - 1) > 0.04) peaks.push({ bpm: tempo, strength: score / best });
    }
  }
  peaks.sort((a, b) => b.strength - a.strength);
  const others: TempoCandidate[] = [];
  for (const peak of peaks) {
    if (peak.strength < 0.5) break;
    if (others.every((other) => Math.abs(other.bpm / peak.bpm - 1) > 0.04)) others.push(peak);
    if (others.length === 2) break;
  }
  return { bpm, clarity, others };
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

/** Taps further apart than this start a new count. */
export const TAP_RESET_MS = 2500;
/** The tempo follows this many of the latest taps. */
export const TAP_MEMORY = 16;

/**
 * Tempo from tap times (ms): the slope of a straight line through the
 * latest taps, which steadies faster than averaging the gaps.
 */
export function tapTempo(
  previous: readonly number[],
  now: number,
): { taps: number[]; bpm: number | null } {
  const last = previous[previous.length - 1];
  const taps =
    last !== undefined && now - last <= TAP_RESET_MS && now > last
      ? [...previous, now].slice(-TAP_MEMORY)
      : [now];
  if (taps.length < 2) return { taps, bpm: null };
  const n = taps.length;
  const first = taps[0] ?? 0;
  let meanX = 0;
  let meanY = 0;
  for (let i = 0; i < n; i += 1) {
    meanX += i;
    meanY += (taps[i] ?? 0) - first;
  }
  meanX /= n;
  meanY /= n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i += 1) {
    sxy += (i - meanX) * ((taps[i] ?? 0) - first - meanY);
    sxx += (i - meanX) * (i - meanX);
  }
  const interval = sxy / sxx;
  return { taps, bpm: interval > 0 ? 60_000 / interval : null };
}

export type Agreement = 'agree' | 'half' | 'double' | 'differ';

/** How a tapped tempo relates to the estimate, within 4 %. */
export function compareTempos(estimate: number, tapped: number): Agreement {
  const ratio = tapped / estimate;
  if (Math.abs(ratio - 1) <= 0.04) return 'agree';
  if (Math.abs(ratio - 0.5) <= 0.02) return 'half';
  if (Math.abs(ratio - 2) <= 0.08) return 'double';
  return 'differ';
}
