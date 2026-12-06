/** Which samples a waveform summarises: all channels averaged, or one of them. */
export type PeakSource = 'mix' | number;

export type Peaks = {
  /** Lowest sample in each bucket, -1 to 1 (or beyond, for float audio). */
  min: Float32Array;
  /** Highest sample in each bucket. */
  max: Float32Array;
  /** Root mean square of each bucket. */
  rms: Float32Array;
};

export const MAX_BUCKETS = 100_000;

/**
 * Splits audio into `buckets` equal stretches and gives each one's lowest,
 * highest and RMS value: everything a waveform drawing needs, in one pass.
 * With more buckets than samples, neighbouring buckets repeat a sample, so a
 * short sound still draws as a line rather than with gaps. Silence (or no
 * channel to read) gives zeros.
 */
export function waveformPeaks(
  channels: readonly Float32Array[],
  buckets: number,
  source: PeakSource = 'mix',
): Peaks {
  const count = Math.max(1, Math.min(MAX_BUCKETS, Math.floor(buckets)));
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  const rms = new Float32Array(count);
  const used =
    source === 'mix' ? channels : channels[source] ? [channels[source] as Float32Array] : [];
  const frames = used[0]?.length ?? 0;
  if (frames === 0 || used.length === 0) return { min, max, rms };

  const sampleAt = (frame: number) => {
    if (used.length === 1) return used[0]?.[frame] ?? 0;
    let sum = 0;
    for (const channel of used) sum += channel[frame] ?? 0;
    return sum / used.length;
  };

  for (let bucket = 0; bucket < count; bucket += 1) {
    const from = Math.floor((bucket * frames) / count);
    // With more buckets than samples, `from` repeats and each bucket takes one sample.
    const to = Math.max(from + 1, Math.floor(((bucket + 1) * frames) / count));
    let low = Infinity;
    let high = -Infinity;
    let square = 0;
    for (let frame = from; frame < to; frame += 1) {
      const value = sampleAt(frame);
      if (value < low) low = value;
      if (value > high) high = value;
      square += value * value;
    }
    min[bucket] = low;
    max[bucket] = high;
    rms[bucket] = Math.sqrt(square / (to - from));
  }
  return { min, max, rms };
}

/**
 * Summarises fine peaks into fewer buckets (lowest of the lows, highest of
 * the highs, RMS of the RMS values), so that a drawing can change width
 * without reading the audio again. Asking for more buckets than there are
 * repeats them, as `waveformPeaks` does for samples.
 */
export function reducePeaks(peaks: Peaks, buckets: number): Peaks {
  const count = Math.max(1, Math.min(MAX_BUCKETS, Math.floor(buckets)));
  const fine = peaks.max.length;
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  const rms = new Float32Array(count);
  if (fine === 0) return { min, max, rms };
  for (let bucket = 0; bucket < count; bucket += 1) {
    const from = Math.floor((bucket * fine) / count);
    const to = Math.max(from + 1, Math.floor(((bucket + 1) * fine) / count));
    let low = Infinity;
    let high = -Infinity;
    let square = 0;
    for (let index = from; index < to; index += 1) {
      low = Math.min(low, peaks.min[index] ?? 0);
      high = Math.max(high, peaks.max[index] ?? 0);
      square += (peaks.rms[index] ?? 0) ** 2;
    }
    min[bucket] = low;
    max[bucket] = high;
    rms[bucket] = Math.sqrt(square / (to - from));
  }
  return { min, max, rms };
}
