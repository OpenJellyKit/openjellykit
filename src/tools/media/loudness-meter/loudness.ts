/**
 * Loudness measurement after ITU-R BS.1770-4 and EBU R128 (Tech 3341, 3342).
 * Pure: takes decoded channels, returns figures. No DOM, no strings.
 */

export type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** The level below which a block is ignored entirely, in LUFS. */
export const ABSOLUTE_GATE = -70;
/** Blocks this many LU under the absolute-gated level are ignored for the integrated figure. */
export const RELATIVE_GATE = -10;
/** Short-term values this many LU under their gated mean are ignored for the loudness range. */
export const RANGE_GATE = -20;
/** The offset in the loudness formula that makes a 997 Hz sine read its own level. */
const OFFSET = -0.691;

const SEGMENT_SECONDS = 0.1;
const MOMENTARY_SEGMENTS = 4;
const SHORT_TERM_SEGMENTS = 30;
/** Taps per phase of the true-peak interpolator (BS.1770-4 suggests 48 taps at 4×). */
const TAPS_PER_PHASE = 12;

/**
 * The two-stage K-weighting filter at any sample rate: a high shelf of about
 * +4 dB modelling the head, then a high-pass (the "RLB" curve). The analogue
 * prototypes are matched by the bilinear transform; at 48 kHz this gives the
 * coefficients tabulated in BS.1770.
 */
export function kWeighting(sampleRate: number): { shelf: Biquad; highPass: Biquad } {
  const shelfFrequency = 1681.974450955533;
  const shelfGainDb = 3.999843853973347;
  const shelfQ = 0.7071752369554196;
  let k = Math.tan((Math.PI * shelfFrequency) / sampleRate);
  const vh = 10 ** (shelfGainDb / 20);
  const vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / shelfQ + k * k;
  const shelf: Biquad = {
    b0: (vh + (vb * k) / shelfQ + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / shelfQ + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / shelfQ + k * k) / a0,
  };

  const passFrequency = 38.13547087602444;
  const passQ = 0.5003270373238773;
  k = Math.tan((Math.PI * passFrequency) / sampleRate);
  a0 = 1 + k / passQ + k * k;
  const highPass: Biquad = {
    b0: 1,
    b1: -2,
    b2: 1,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / passQ + k * k) / a0,
  };
  return { shelf, highPass };
}

/**
 * The weight of each channel in the sum, in the order browsers decode
 * them: four channels are L, R, Ls, Rs (quad), five and six are L, R, C,
 * (LFE,) Ls, Rs. Surrounds count 1.41 and the LFE not at all. Any other
 * layout counts every channel once.
 */
export function channelWeights(count: number): number[] {
  if (count === 6) return [1, 1, 1, 0, 1.41, 1.41];
  if (count === 4) return [1, 1, 1.41, 1.41];
  if (count === 5) return [1, 1, 1, 1.41, 1.41];
  return Array.from({ length: count }, () => 1);
}

function loudnessOf(power: number): number {
  return power > 0 ? OFFSET + 10 * Math.log10(power) : -Infinity;
}

/** Linear-interpolated percentile of sorted values, `p` from 0 to 1. */
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const position = (sorted.length - 1) * p;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  const a = sorted[low] ?? NaN;
  const b = sorted[high] ?? NaN;
  return a + (b - a) * (position - low);
}

/**
 * Weighted, K-filtered energy in each 100 ms segment, summed over channels.
 * Segment boundaries fall at floor(k × rate / 10), so rates that are not a
 * multiple of 10 still tile the audio exactly.
 */
export function segmentEnergies(
  channels: readonly Float32Array[],
  sampleRate: number,
): { energy: Float64Array; length: Float64Array } {
  const frames = channels[0]?.length ?? 0;
  const count = Math.floor(frames / (sampleRate * SEGMENT_SECONDS));
  const energy = new Float64Array(count);
  const length = new Float64Array(count);
  const bounds = new Float64Array(count + 1);
  for (let k = 0; k <= count; k += 1) bounds[k] = Math.floor((k * sampleRate) / 10);
  for (let k = 0; k < count; k += 1) length[k] = (bounds[k + 1] ?? 0) - (bounds[k] ?? 0);

  const { shelf, highPass } = kWeighting(sampleRate);
  const weights = channelWeights(channels.length);
  channels.forEach((channel, index) => {
    const weight = weights[index] ?? 1;
    if (weight === 0) return;
    // Direct form I, both stages, state carried across the whole channel.
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    let z1 = 0;
    let z2 = 0;
    let segment = 0;
    let end = bounds[1] ?? Infinity;
    let sum = 0;
    const last = bounds[count] ?? 0;
    for (let n = 0; n < last; n += 1) {
      const x = channel[n] ?? 0;
      const y = shelf.b0 * x + shelf.b1 * x1 + shelf.b2 * x2 - shelf.a1 * y1 - shelf.a2 * y2;
      x2 = x1;
      x1 = x;
      const z =
        highPass.b0 * y + highPass.b1 * y1 + highPass.b2 * y2 - highPass.a1 * z1 - highPass.a2 * z2;
      y2 = y1;
      y1 = y;
      z2 = z1;
      z1 = z;
      sum += z * z;
      if (n + 1 === end) {
        energy[segment] = (energy[segment] ?? 0) + weight * sum;
        sum = 0;
        segment += 1;
        end = bounds[segment + 1] ?? Infinity;
      }
    }
  });
  return { energy, length };
}

/** Loudness of every window of `size` segments, stepping one segment at a time. */
export function windowLoudness(
  energy: Float64Array,
  length: Float64Array,
  size: number,
): Float64Array {
  const count = Math.max(0, energy.length - size + 1);
  const out = new Float64Array(count);
  let sumEnergy = 0;
  let sumLength = 0;
  for (let k = 0; k < energy.length; k += 1) {
    sumEnergy += energy[k] ?? 0;
    sumLength += length[k] ?? 0;
    if (k >= size) {
      sumEnergy -= energy[k - size] ?? 0;
      sumLength -= length[k - size] ?? 0;
    }
    if (k >= size - 1) out[k - size + 1] = loudnessOf(Math.max(0, sumEnergy) / sumLength);
  }
  return out;
}

/** Power of a loudness value, the inverse of the loudness formula. */
function powerOf(loudness: number): number {
  return 10 ** ((loudness - OFFSET) / 10);
}

function gatedMean(values: Iterable<number>, threshold: number): number | null {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (value > threshold) {
      sum += powerOf(value);
      count += 1;
    }
  }
  return count === 0 ? null : loudnessOf(sum / count);
}

/** Integrated loudness from momentary block values: absolute gate, then relative gate. */
export function integratedLoudness(blocks: Float64Array): number | null {
  const ungated = gatedMean(blocks, ABSOLUTE_GATE);
  if (ungated === null) return null;
  return gatedMean(blocks, Math.max(ABSOLUTE_GATE, ungated + RELATIVE_GATE));
}

/** EBU Tech 3342 loudness range from short-term values: the spread between the 10th and 95th percentiles. */
export function loudnessRange(shortTerm: Float64Array): number | null {
  const ungated = gatedMean(shortTerm, ABSOLUTE_GATE);
  if (ungated === null) return null;
  const threshold = Math.max(ABSOLUTE_GATE, ungated + RANGE_GATE);
  const kept = Array.from(shortTerm)
    .filter((value) => value > threshold)
    .sort((a, b) => a - b);
  return Math.max(0, percentile(kept, 0.95) - percentile(kept, 0.1));
}

function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const half = x / 2;
  for (let k = 1; k < 50; k += 1) {
    term *= (half / k) * (half / k);
    sum += term;
    if (term < sum * 1e-12) break;
  }
  return sum;
}

/**
 * A polyphase interpolator: `phases[p][j]` weights the sample j steps back
 * for the output p/factor of the way past it. Kaiser-windowed sinc with its
 * cutoff at the original Nyquist; each phase is scaled to unit gain at DC,
 * and phase 0 reproduces the samples exactly.
 */
export function interpolator(factor: number): Float64Array[] {
  const half = TAPS_PER_PHASE / 2;
  const centre = half * factor;
  const length = TAPS_PER_PHASE * factor + 1;
  const beta = 6;
  const norm = besselI0(beta);
  const prototype = new Float64Array(length);
  for (let m = 0; m < length; m += 1) {
    const t = (m - centre) / factor;
    const sinc = t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t);
    const r = (m - centre) / centre;
    const window = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / norm;
    prototype[m] = sinc * window;
  }
  const phases: Float64Array[] = [];
  for (let p = 0; p < factor; p += 1) {
    const taps = new Float64Array(TAPS_PER_PHASE + 1);
    let sum = 0;
    for (let j = 0; j <= TAPS_PER_PHASE; j += 1) {
      const value = prototype[j * factor + p] ?? 0;
      taps[j] = value;
      sum += value;
    }
    for (let j = 0; j <= TAPS_PER_PHASE; j += 1) taps[j] = (taps[j] ?? 0) / sum;
    phases.push(taps);
  }
  return phases;
}

/** How far a rate is oversampled for true peak: to at least 192 kHz where it matters. */
export function oversampling(sampleRate: number): number {
  if (sampleRate < 96_000) return 4;
  if (sampleRate < 192_000) return 2;
  return 1;
}

/** The largest absolute sample value over all channels. */
export function samplePeak(channels: readonly Float32Array[]): number {
  let best = 0;
  for (const channel of channels) {
    for (let n = 0; n < channel.length; n += 1) {
      const value = Math.abs(channel[n] ?? 0);
      if (value > best) best = value;
    }
  }
  return best;
}

/**
 * The largest absolute value of the oversampled signal. Stretches whose
 * samples cannot reach the best value found so far (judged by the
 * interpolator's largest possible gain) are skipped, so quiet passages cost
 * almost nothing.
 */
export function truePeak(channels: readonly Float32Array[], sampleRate: number): number {
  let best = samplePeak(channels);
  const factor = oversampling(sampleRate);
  if (factor === 1) return best;
  const span = TAPS_PER_PHASE + 1;
  const phases = interpolator(factor).slice(1);
  const count = phases.length;
  // All inter-sample phases in one flat array, taps reversed so the inner loop walks forwards.
  const coef = new Float64Array(count * span);
  let reach = 0;
  phases.forEach((taps, p) => {
    let sum = 0;
    for (let j = 0; j < span; j += 1) {
      const tap = taps[j] ?? 0;
      coef[p * span + (span - 1 - j)] = tap;
      sum += Math.abs(tap);
    }
    reach = Math.max(reach, sum);
  });
  const chunk = 256;
  // buffer[i] holds sample (start - span + 1 + i); zero outside the audio.
  const buffer = new Float64Array(chunk + span - 1);
  for (const channel of channels) {
    const frames = channel.length;
    const outputs = frames + span - 1;
    for (let start = 0; start < outputs; start += chunk) {
      const stop = Math.min(outputs, start + chunk);
      const first = start - span + 1;
      let local = 0;
      for (let i = 0; i < stop - first; i += 1) {
        const index = first + i;
        const value = index >= 0 && index < frames ? (channel[index] as number) : 0;
        buffer[i] = value;
        const magnitude = value < 0 ? -value : value;
        if (magnitude > local) local = magnitude;
      }
      if (local * reach <= best) continue;
      for (let n = 0; n < stop - start; n += 1) {
        for (let p = 0; p < count; p += 1) {
          const base = p * span;
          let sum = 0;
          for (let j = 0; j < span; j += 1) {
            sum += (coef[base + j] as number) * (buffer[n + j] as number);
          }
          const magnitude = sum < 0 ? -sum : sum;
          if (magnitude > best) best = magnitude;
        }
      }
    }
  }
  return best;
}

export type Loudness = {
  sampleRate: number;
  channels: number;
  seconds: number;
  /** LUFS; null when nothing passes the gates (silence, or under 400 ms). */
  integrated: number | null;
  /** LU; null when there is no 3-second window above the gate. */
  range: number | null;
  /** LUFS; null when the audio is shorter than the window. */
  maxMomentary: number | null;
  maxShortTerm: number | null;
  /** Linear, 1 is full scale. */
  truePeak: number;
  samplePeak: number;
  /** Short-term loudness every 100 ms, for drawing. -Infinity where silent. */
  shortTerm: Float64Array;
};

function finiteMax(values: Float64Array): number | null {
  let best = -Infinity;
  for (const value of values) if (value > best) best = value;
  return Number.isFinite(best) ? best : null;
}

export function measureLoudness(audio: { sampleRate: number; channels: Float32Array[] }): Loudness {
  const { sampleRate, channels } = audio;
  const frames = channels[0]?.length ?? 0;
  const { energy, length } = segmentEnergies(channels, sampleRate);
  const momentary = windowLoudness(energy, length, MOMENTARY_SEGMENTS);
  const shortTerm = windowLoudness(energy, length, SHORT_TERM_SEGMENTS);
  return {
    sampleRate,
    channels: channels.length,
    seconds: frames / sampleRate,
    integrated: integratedLoudness(momentary),
    range: shortTerm.length > 0 ? loudnessRange(shortTerm) : null,
    maxMomentary: finiteMax(momentary),
    maxShortTerm: finiteMax(shortTerm),
    truePeak: truePeak(channels, sampleRate),
    samplePeak: samplePeak(channels),
    shortTerm,
  };
}
