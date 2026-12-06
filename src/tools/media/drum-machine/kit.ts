/**
 * Drum sounds made from oscillators, noise and filters: no samples. Each
 * hit is rendered once per kit and sample rate, the same in playback and
 * in the WAV. Pure; no DOM.
 */

export const INSTRUMENTS = [
  'kick',
  'snare',
  'clap',
  'closedHat',
  'openHat',
  'lowTom',
  'highTom',
  'rim',
] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

export const KITS = ['analog', 'punchy', 'lofi'] as const;
export type Kit = (typeof KITS)[number];

/** Where each instrument sits, -1 (left) to 1 (right). */
export const PAN: Readonly<Record<Instrument, number>> = {
  kick: 0,
  snare: 0,
  clap: 0.1,
  closedHat: 0.3,
  openHat: 0.3,
  lowTom: -0.35,
  highTom: 0.35,
  rim: -0.2,
};

/** A small repeatable noise source (xorshift), so every render is identical. */
export function noiseSource(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) / 4294967296) * 2 - 1;
  };
}

type Coefficients = { b0: number; b1: number; b2: number; a1: number; a2: number };

/** Second-order filter coefficients from the analogue prototypes by the bilinear transform. */
export function biquad(
  kind: 'lowpass' | 'highpass' | 'bandpass',
  frequency: number,
  q: number,
  sampleRate: number,
): Coefficients {
  const f = Math.min(frequency, sampleRate * 0.45);
  const w = (2 * Math.PI * f) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  let b0: number;
  let b1: number;
  let b2: number;
  if (kind === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (kind === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

export function applyFilter(samples: Float32Array, c: Coefficients): Float32Array {
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let n = 0; n < samples.length; n += 1) {
    const x = samples[n] ?? 0;
    const y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    samples[n] = y;
  }
  return samples;
}

/** A drum whose pitch falls: kick and toms. */
function pitchedDrum(
  rate: number,
  seconds: number,
  start: number,
  end: number,
  pitchFall: number,
  decay: number,
  click: number,
  seed: number,
): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate));
  const noise = noiseSource(seed);
  let phase = 0;
  for (let n = 0; n < out.length; n += 1) {
    const t = n / rate;
    phase += (2 * Math.PI * (end + (start - end) * Math.exp(-t / pitchFall))) / rate;
    const body = Math.sin(phase) * Math.exp(-t / decay);
    const transient = t < 0.003 ? click * noise() * (1 - t / 0.003) : 0;
    out[n] = body + transient;
  }
  return out;
}

/** Six detuned square waves: the metallic ring of a cymbal. */
function metal(rate: number, length: number, seed: number): Float32Array {
  const ratios = [1, 1.4826, 1.8, 2.5459, 2.6303, 3.8968];
  const base = 205.3;
  const out = new Float32Array(length);
  const noise = noiseSource(seed);
  for (let n = 0; n < length; n += 1) {
    let sum = 0;
    for (const ratio of ratios)
      sum += Math.sin((2 * Math.PI * base * ratio * n) / rate) >= 0 ? 1 : -1;
    out[n] = sum / ratios.length + 0.5 * noise();
  }
  return out;
}

function hat(
  rate: number,
  seconds: number,
  decay: number,
  cutoff: number,
  seed: number,
): Float32Array {
  const length = Math.round(seconds * rate);
  const out = metal(rate, length, seed);
  applyFilter(out, biquad('highpass', cutoff, 0.8, rate));
  applyFilter(out, biquad('highpass', cutoff, 0.8, rate));
  for (let n = 0; n < length; n += 1) {
    const t = n / rate;
    out[n] = (out[n] ?? 0) * Math.exp(-t / decay) * Math.min(1, t / 0.0005);
  }
  return out;
}

function snare(rate: number, kit: Kit): Float32Array {
  const length = Math.round(0.35 * rate);
  const noise = noiseSource(11);
  const rattle = new Float32Array(length);
  for (let n = 0; n < length; n += 1) rattle[n] = noise();
  applyFilter(rattle, biquad('highpass', kit === 'punchy' ? 2500 : 1500, 0.7, rate));
  const noiseDecay = kit === 'punchy' ? 0.07 : 0.11;
  const out = new Float32Array(length);
  for (let n = 0; n < length; n += 1) {
    const t = n / rate;
    const tone =
      0.55 * Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t / 0.05) +
      0.25 * Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t / 0.035);
    out[n] = tone + 0.7 * (rattle[n] ?? 0) * Math.exp(-t / noiseDecay);
  }
  return out;
}

function clap(rate: number): Float32Array {
  const length = Math.round(0.4 * rate);
  const noise = noiseSource(23);
  const out = new Float32Array(length);
  for (let n = 0; n < length; n += 1) out[n] = noise();
  applyFilter(out, biquad('bandpass', 1200, 0.9, rate));
  for (let n = 0; n < length; n += 1) {
    const t = n / rate;
    // Three quick slaps, then the room.
    let envelope = 0;
    for (const at of [0, 0.011, 0.022]) {
      if (t >= at) envelope = Math.max(envelope, Math.exp(-(t - at) / 0.005));
    }
    if (t >= 0.03) envelope = Math.max(envelope, 0.7 * Math.exp(-(t - 0.03) / 0.11));
    out[n] = 2.2 * (out[n] ?? 0) * envelope;
  }
  return out;
}

function rim(rate: number): Float32Array {
  const length = Math.round(0.08 * rate);
  const out = new Float32Array(length);
  for (let n = 0; n < length; n += 1) {
    const t = n / rate;
    out[n] =
      (0.6 * Math.sin(2 * Math.PI * 1700 * t) + 0.5 * Math.sin(2 * Math.PI * 520 * t)) *
      Math.exp(-t / 0.012);
  }
  return out;
}

/** Bandwidth and resolution of an old sampler: lowpass, a lower rate held, and 6-bit steps. */
function crush(samples: Float32Array, rate: number): Float32Array {
  applyFilter(samples, biquad('lowpass', 4000, 0.707, rate));
  const hold = Math.max(1, Math.round(rate / 12_000));
  const steps = 32;
  let held = 0;
  for (let n = 0; n < samples.length; n += 1) {
    if (n % hold === 0) held = Math.round((samples[n] ?? 0) * steps) / steps;
    samples[n] = held;
  }
  return samples;
}

/** Level of each instrument in the mix. */
const LEVEL: Readonly<Record<Instrument, number>> = {
  kick: 0.9,
  snare: 0.55,
  clap: 0.5,
  closedHat: 0.32,
  openHat: 0.3,
  lowTom: 0.6,
  highTom: 0.55,
  rim: 0.4,
};

function raw(instrument: Instrument, kit: Kit, rate: number): Float32Array {
  const punchy = kit === 'punchy';
  switch (instrument) {
    case 'kick':
      return punchy
        ? pitchedDrum(rate, 0.35, 190, 50, 0.018, 0.16, 0.5, 3)
        : pitchedDrum(rate, 0.6, 140, 45, 0.035, 0.32, 0.25, 3);
    case 'snare':
      return snare(rate, kit);
    case 'clap':
      return clap(rate);
    case 'closedHat':
      return hat(rate, 0.12, punchy ? 0.012 : 0.022, 7000, 31);
    case 'openHat':
      return hat(rate, 0.8, punchy ? 0.16 : 0.26, 6500, 37);
    case 'lowTom':
      return pitchedDrum(rate, 0.6, 130, 88, 0.08, punchy ? 0.18 : 0.26, 0.15, 41);
    case 'highTom':
      return pitchedDrum(rate, 0.5, 220, 150, 0.07, punchy ? 0.15 : 0.22, 0.15, 43);
    case 'rim':
      return rim(rate);
  }
}

/** One hit of an instrument, scaled to its level in the mix, peaking at that level. */
export function synthesizeHit(instrument: Instrument, kit: Kit, sampleRate: number): Float32Array {
  const samples = raw(instrument, kit, sampleRate);
  if (kit === 'lofi') crush(samples, sampleRate);
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const scale = peak > 0 ? LEVEL[instrument] / peak : 0;
  for (let n = 0; n < samples.length; n += 1) samples[n] = (samples[n] ?? 0) * scale;
  // A short fade at the end, so a hit cut at its length does not click.
  const fade = Math.min(samples.length, Math.round(0.005 * sampleRate));
  for (let i = 0; i < fade; i += 1) {
    const n = samples.length - 1 - i;
    samples[n] = (samples[n] ?? 0) * (i / fade);
  }
  return samples;
}

export function synthesizeKit(kit: Kit, sampleRate: number): Record<Instrument, Float32Array> {
  const hits = {} as Record<Instrument, Float32Array>;
  for (const instrument of INSTRUMENTS)
    hits[instrument] = synthesizeHit(instrument, kit, sampleRate);
  return hits;
}
