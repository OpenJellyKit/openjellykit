import { clampNumber, luma, type Pixels } from './pixels';

/**
 * Sobel gradient of the luma plane, edges extended. The kernels' weights sum to 4 on each side,
 * so a full black-to-white step gives a component of ±1020; callers divide by 4 to map that to 255.
 */
export function sobel(pixels: Pixels): { gx: Float32Array; gy: Float32Array } {
  const { data, width, height } = pixels;
  const count = width * height;
  const y = new Float32Array(count);
  for (let p = 0; p < count; p++) y[p] = luma(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!);
  const gx = new Float32Array(count);
  const gy = new Float32Array(count);
  for (let row = 0; row < height; row++) {
    const up = Math.max(0, row - 1) * width;
    const mid = row * width;
    const down = Math.min(height - 1, row + 1) * width;
    for (let col = 0; col < width; col++) {
      const left = Math.max(0, col - 1);
      const right = Math.min(width - 1, col + 1);
      const tl = y[up + left]!;
      const tc = y[up + col]!;
      const tr = y[up + right]!;
      const ml = y[mid + left]!;
      const mr = y[mid + right]!;
      const bl = y[down + left]!;
      const bc = y[down + col]!;
      const br = y[down + right]!;
      gx[mid + col] = tr + 2 * mr + br - tl - 2 * ml - bl;
      gy[mid + col] = bl + 2 * bc + br - tl - 2 * tc - tr;
    }
  }
  return { gx, gy };
}

/**
 * Outline image: white lines on black where brightness changes, scaled so a full black-to-white
 * step is 255. `threshold` above 0 makes it pure black and white; `invert` gives dark lines on
 * white. Alpha is kept.
 */
export function applyEdges(pixels: Pixels, threshold: number, invert: boolean): Pixels {
  const cut = clampNumber(threshold, 0, 255, 0);
  const { gx, gy } = sobel(pixels);
  const { data } = pixels;
  for (let p = 0; p < gx.length; p++) {
    const magnitude = Math.min(255, Math.hypot(gx[p]!, gy[p]!) / 4);
    let value = cut > 0 ? (magnitude >= cut ? 255 : 0) : magnitude;
    if (invert) value = 255 - value;
    const i = p * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
  return pixels;
}

/**
 * Grey relief lit from `angle` degrees (0 is from the right, 90 from above, counter-clockwise,
 * so 135 is the usual top-left light). Flat areas become mid-grey; slopes facing the light get
 * brighter and slopes facing away darker, by `strength` times the Sobel gradient.
 */
export function applyEmboss(pixels: Pixels, angle: number, strength: number): Pixels {
  const radians = (clampNumber(angle, -3600, 3600, 135) * Math.PI) / 180;
  const depth = clampNumber(strength, 0, 10, 1);
  // Toward the light, in screen coordinates (y grows downward).
  const lx = Math.cos(radians);
  const ly = -Math.sin(radians);
  const { gx, gy } = sobel(pixels);
  const { data } = pixels;
  for (let p = 0; p < gx.length; p++) {
    // A slope rising away from the light faces it, so it is lit: the gradient points away.
    const value = 128 - (depth * (gx[p]! * lx + gy[p]! * ly)) / 4;
    const i = p * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
  }
  return pixels;
}
