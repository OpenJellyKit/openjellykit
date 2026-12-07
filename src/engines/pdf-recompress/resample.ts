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

/** 256-entry sRGB byte -> linear light [0, 1] lookup table. */
const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i += 1) {
  const v = i / 255;
  SRGB_TO_LINEAR[i] = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** 4096-entry linear light [0, 1] -> sRGB byte lookup table (exact round-trip for all 256 bytes). */
const LINEAR_LUT_MAX = 4095;
const LINEAR_TO_SRGB = new Uint8Array(LINEAR_LUT_MAX + 1);
for (let i = 0; i <= LINEAR_LUT_MAX; i += 1) {
  const lin = i / LINEAR_LUT_MAX;
  const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * lin ** (1 / 2.4) - 0.055;
  LINEAR_TO_SRGB[i] = Math.min(255, Math.max(0, Math.round(srgb * 255)));
}

function linearToSrgbByte(lin: number): number {
  const scaled = lin * LINEAR_LUT_MAX;
  const idx = scaled <= 0 ? 0 : scaled >= LINEAR_LUT_MAX ? LINEAR_LUT_MAX : (scaled + 0.5) | 0;
  return LINEAR_TO_SRGB[idx]!;
}

type FlatSpans = {
  starts: Int32Array;
  offsets: Int32Array;
  weights: Float32Array;
};

/**
 * For each target index, the contiguous range of source indices it covers and
 * the fractional weight of each, packed into flat typed arrays.
 */
function coverage(source: number, target: number): FlatSpans {
  const scale = source / target;
  const starts = new Int32Array(target);
  const offsets = new Int32Array(target + 1);
  let total = 0;
  for (let out = 0; out < target; out += 1) {
    const start = out * scale;
    const end = Math.min(source, (out + 1) * scale);
    const first = Math.floor(start);
    const last = Math.min(source - 1, Math.ceil(end) - 1);
    starts[out] = first;
    offsets[out] = total;
    total += last - first + 1;
  }
  offsets[target] = total;

  const weights = new Float32Array(total);
  const invScale = 1 / scale;
  for (let out = 0; out < target; out += 1) {
    const start = out * scale;
    const end = Math.min(source, (out + 1) * scale);
    const first = starts[out]!;
    const offset = offsets[out]!;
    const count = offsets[out + 1]! - offset;
    for (let k = 0; k < count; k += 1) {
      const i = first + k;
      weights[offset + k] = (Math.min(end, i + 1) - Math.max(start, i)) * invScale;
    }
  }
  return { starts, offsets, weights };
}

export type DownscaleOptions = {
  /**
   * Filter colour/gray samples in linear light using sRGB LUTs (alpha in 4-channel
   * rasters remains linear). Sharper and gamma-accurate for photographs; leave false
   * for linear data such as soft masks.
   */
  linearLight?: boolean;
};

/**
 * Shrinks a raster to `width` x `height` by averaging the area of the source
 * each target pixel covers (a box filter with exact fractional edges), which
 * is the right filter for reduction: no aliasing, no ringing. Never enlarges:
 * a target larger than the source in either direction is a RangeError.
 */
export function downscale(
  source: Raster,
  width: number,
  height: number,
  options?: DownscaleOptions,
): Raster {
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
  const linearLight = options?.linearLight ?? false;
  const { channels, data } = source;
  const srcWidth = source.width;
  const srcHeight = source.height;
  const columns = coverage(srcWidth, width);
  const rows = coverage(srcHeight, height);
  const colStarts = columns.starts;
  const colOffsets = columns.offsets;
  const colWeights = columns.weights;

  // Horizontal pass into floats, specialized per channel layout.
  const wide = new Float32Array(width * srcHeight * channels);
  if (channels === 3) {
    const srcStride = srcWidth * 3;
    const dstStride = width * 3;
    for (let y = 0; y < srcHeight; y += 1) {
      const sourceRow = y * srcStride;
      const targetRow = y * dstStride;
      for (let x = 0; x < width; x += 1) {
        let src = sourceRow + colStarts[x]! * 3;
        const wStart = colOffsets[x]!;
        const wEnd = colOffsets[x + 1]!;
        let r = 0;
        let g = 0;
        let b = 0;
        if (linearLight) {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            const w = colWeights[wIdx]!;
            r += SRGB_TO_LINEAR[data[src]!]! * w;
            g += SRGB_TO_LINEAR[data[src + 1]!]! * w;
            b += SRGB_TO_LINEAR[data[src + 2]!]! * w;
            src += 3;
          }
        } else {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            const w = colWeights[wIdx]!;
            r += data[src]! * w;
            g += data[src + 1]! * w;
            b += data[src + 2]! * w;
            src += 3;
          }
        }
        const dst = targetRow + x * 3;
        wide[dst] = r;
        wide[dst + 1] = g;
        wide[dst + 2] = b;
      }
    }
  } else if (channels === 1) {
    for (let y = 0; y < srcHeight; y += 1) {
      const sourceRow = y * srcWidth;
      const targetRow = y * width;
      for (let x = 0; x < width; x += 1) {
        let src = sourceRow + colStarts[x]!;
        const wStart = colOffsets[x]!;
        const wEnd = colOffsets[x + 1]!;
        let sum = 0;
        if (linearLight) {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            sum += SRGB_TO_LINEAR[data[src]!]! * colWeights[wIdx]!;
            src += 1;
          }
        } else {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            sum += data[src]! * colWeights[wIdx]!;
            src += 1;
          }
        }
        wide[targetRow + x] = sum;
      }
    }
  } else {
    const srcStride = srcWidth * 4;
    const dstStride = width * 4;
    for (let y = 0; y < srcHeight; y += 1) {
      const sourceRow = y * srcStride;
      const targetRow = y * dstStride;
      for (let x = 0; x < width; x += 1) {
        let src = sourceRow + colStarts[x]! * 4;
        const wStart = colOffsets[x]!;
        const wEnd = colOffsets[x + 1]!;
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        if (linearLight) {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            const w = colWeights[wIdx]!;
            r += SRGB_TO_LINEAR[data[src]!]! * w;
            g += SRGB_TO_LINEAR[data[src + 1]!]! * w;
            b += SRGB_TO_LINEAR[data[src + 2]!]! * w;
            a += data[src + 3]! * w;
            src += 4;
          }
        } else {
          for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
            const w = colWeights[wIdx]!;
            r += data[src]! * w;
            g += data[src + 1]! * w;
            b += data[src + 2]! * w;
            a += data[src + 3]! * w;
            src += 4;
          }
        }
        const dst = targetRow + x * 4;
        wide[dst] = r;
        wide[dst + 1] = g;
        wide[dst + 2] = b;
        wide[dst + 3] = a;
      }
    }
  }

  // Vertical pass: accumulate one output row at a time so inner loops stride contiguously.
  const stride = width * channels;
  const out = new Uint8Array(height * stride);
  const rowAcc = new Float32Array(stride);
  const rowStarts = rows.starts;
  const rowOffsets = rows.offsets;
  const rowWeights = rows.weights;

  for (let y = 0; y < height; y += 1) {
    rowAcc.fill(0);
    const firstRow = rowStarts[y]!;
    const wStart = rowOffsets[y]!;
    const wEnd = rowOffsets[y + 1]!;
    for (let wIdx = wStart; wIdx < wEnd; wIdx += 1) {
      const w = rowWeights[wIdx]!;
      const srcOff = (firstRow + (wIdx - wStart)) * stride;
      for (let i = 0; i < stride; i += 1) {
        rowAcc[i]! += wide[srcOff + i]! * w;
      }
    }
    const dstOff = y * stride;
    if (linearLight) {
      if (channels === 4) {
        for (let i = 0; i < stride; i += 4) {
          out[dstOff + i] = linearToSrgbByte(rowAcc[i]!);
          out[dstOff + i + 1] = linearToSrgbByte(rowAcc[i + 1]!);
          out[dstOff + i + 2] = linearToSrgbByte(rowAcc[i + 2]!);
          out[dstOff + i + 3] = Math.min(255, Math.max(0, Math.round(rowAcc[i + 3]!)));
        }
      } else {
        for (let i = 0; i < stride; i += 1) {
          out[dstOff + i] = linearToSrgbByte(rowAcc[i]!);
        }
      }
    } else {
      for (let i = 0; i < stride; i += 1) {
        out[dstOff + i] = Math.min(255, Math.max(0, Math.round(rowAcc[i]!)));
      }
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
