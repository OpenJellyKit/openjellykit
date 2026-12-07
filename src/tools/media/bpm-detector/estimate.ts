/**
 * Pure tempo estimation and tap-tempo helpers with no audio-analysis engine dependency,
 * so UI code can read rhythms and handle taps without pulling the FFT into the page chunk.
 */

/** The rate audio is decoded at for analysis: plenty for rhythm, and quick. */
export const ANALYSIS_RATE = 22_050;
/** Only this much of a file is analysed, from the start. */
export const MAX_ANALYSIS_SECONDS = 600;
/** Shorter than this, a tempo cannot be told from a handful of beats. */
export const MIN_SECONDS = 6;
/** Multiples of the beat the comb listens to when scoring a tempo. */
const COMB_MULTIPLES = 4;

export type Envelope = { values: Float64Array; frameRate: number };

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
