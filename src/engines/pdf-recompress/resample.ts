/**
 * Pixel buffers and the arithmetic on them: area-average downscaling and
 * conversion to and from the RGBA layout canvases use. Pure.
 */

/** Interleaved 8-bit samples, `channels` per pixel, rows top to bottom. */
export type Raster = {
  width: number;
  height: number;
  channels: 1 | 3 | 4;
  data: Uint8Array | Uint8ClampedArray;
};

/** For each target index, the source indices it covers and how much of each. */
function coverage(source: number, target: number): { index: Int32Array; weight: Float32Array }[] {
  const scale = source / target;
  const spans: { index: Int32Array; weight: Float32Array }[] = [];
  for (let out = 0; out < target; out += 1) {
    const start = out * scale;
    const end = Math.min(source, (out + 1) * scale);
    const first = Math.floor(start);
    const last = Math.min(source - 1, Math.ceil(end) - 1);
    const index = new Int32Array(last - first + 1);
    const weight = new Float32Array(last - first + 1);
    for (let i = first; i <= last; i += 1) {
      index[i - first] = i;
      weight[i - first] = (Math.min(end, i + 1) - Math.max(start, i)) / scale;
    }
    spans.push({ index, weight });
  }
  return spans;
}

/**
 * Shrinks a raster to `width` x `height` by averaging the area of the source
 * each target pixel covers (a box filter with exact fractional edges), which
 * is the right filter for reduction: no aliasing, no ringing. Never enlarges:
 * a target larger than the source in either direction is a RangeError.
 */
export function downscale(source: Raster, width: number, height: number): Raster {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > source.width ||
    height > source.height
  ) {
    throw new RangeError('downscale: the target must be 1 pixel or more and no larger.');
  }
  if (width === source.width && height === source.height) return source;
  const { channels, data } = source;
  const columns = coverage(source.width, width);
  const rows = coverage(source.height, height);

  // Horizontal pass into floats, then vertical pass into bytes.
  const wide = new Float32Array(width * source.height * channels);
  for (let y = 0; y < source.height; y += 1) {
    const sourceRow = y * source.width * channels;
    const targetRow = y * width * channels;
    for (let x = 0; x < width; x += 1) {
      const span = columns[x];
      if (!span) continue;
      for (let c = 0; c < channels; c += 1) {
        let sum = 0;
        for (let k = 0; k < span.index.length; k += 1) {
          sum +=
            (data[sourceRow + (span.index[k] ?? 0) * channels + c] ?? 0) * (span.weight[k] ?? 0);
        }
        wide[targetRow + x * channels + c] = sum;
      }
    }
  }
  const out = new Uint8Array(width * height * channels);
  const stride = width * channels;
  for (let y = 0; y < height; y += 1) {
    const span = rows[y];
    if (!span) continue;
    for (let i = 0; i < stride; i += 1) {
      let sum = 0;
      for (let k = 0; k < span.index.length; k += 1) {
        sum += (wide[(span.index[k] ?? 0) * stride + i] ?? 0) * (span.weight[k] ?? 0);
      }
      out[y * stride + i] = Math.min(255, Math.max(0, Math.round(sum)));
    }
  }
  return { width, height, channels, data: out };
}

/** The same pixels as RGBA, opaque: what a canvas takes. */
export function toRgba(raster: Raster): Uint8ClampedArray {
  const { width, height, channels, data } = raster;
  const count = width * height;
  if (channels === 4) return new Uint8ClampedArray(data.subarray(0, count * 4));
  const out = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i += 1) {
    if (channels === 1) {
      const gray = data[i] ?? 0;
      out[i * 4] = gray;
      out[i * 4 + 1] = gray;
      out[i * 4 + 2] = gray;
    } else {
      out[i * 4] = data[i * 3] ?? 0;
      out[i * 4 + 1] = data[i * 3 + 1] ?? 0;
      out[i * 4 + 2] = data[i * 3 + 2] ?? 0;
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** RGBA from a canvas to 1 (the red sample) or 3 channels. */
export function fromRgba(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels: 1 | 3,
): Raster {
  const count = width * height;
  const out = new Uint8Array(count * channels);
  for (let i = 0; i < count; i += 1) {
    if (channels === 1) {
      out[i] = rgba[i * 4] ?? 0;
    } else {
      out[i * 3] = rgba[i * 4] ?? 0;
      out[i * 3 + 1] = rgba[i * 4 + 1] ?? 0;
      out[i * 3 + 2] = rgba[i * 4 + 2] ?? 0;
    }
  }
  return { width, height, channels, data: out };
}
