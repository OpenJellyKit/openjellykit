export type Rgb = [number, number, number];

const HIST_SIZE = 1 << 15; // 5 bits per channel = 32,768 bins
const LUT_SIZE = 1 << 18; // 6 bits per channel = 262,144 cells

// Reusable scratch buffers so medianCut allocates zero large arrays per call.
const binToSlot = new Int32Array(HIST_SIZE).fill(-1);
const binKeys = new Int32Array(HIST_SIZE);
const binCount = new Uint32Array(HIST_SIZE);
const binSumR = new Float64Array(HIST_SIZE);
const binSumG = new Float64Array(HIST_SIZE);
const binSumB = new Float64Array(HIST_SIZE);
const binMeanR = new Float64Array(HIST_SIZE);
const binMeanG = new Float64Array(HIST_SIZE);
const binMeanB = new Float64Array(HIST_SIZE);
const sortCounts = new Int32Array(256);
const sortOffsets = new Int32Array(256);
const sortTmp = new Int32Array(HIST_SIZE);

function toBin5(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 31;
  return Math.round(value) >> 3;
}

type Box = {
  start: number;
  end: number;
  spread: number;
  channel: 0 | 1 | 2;
  totalWeight: number;
};

function makeBox(order: Int32Array, start: number, end: number): Box {
  let minR = Infinity;
  let maxR = -Infinity;
  let minG = Infinity;
  let maxG = -Infinity;
  let minB = Infinity;
  let maxB = -Infinity;
  let totalWeight = 0;
  for (let i = start; i < end; i++) {
    const slot = order[i] ?? 0;
    const r = binMeanR[slot] ?? 0;
    const g = binMeanG[slot] ?? 0;
    const b = binMeanB[slot] ?? 0;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (g < minG) minG = g;
    if (g > maxG) maxG = g;
    if (b < minB) minB = b;
    if (b > maxB) maxB = b;
    totalWeight += binCount[slot] ?? 0;
  }
  const sr = maxR - minR;
  const sg = maxG - minG;
  const sb = maxB - minB;
  const channel: 0 | 1 | 2 = sr >= sg && sr >= sb ? 0 : sg >= sb ? 1 : 2;
  const spread = channel === 0 ? sr : channel === 1 ? sg : sb;
  return { start, end, spread, channel, totalWeight };
}

function sortBox(order: Int32Array, start: number, end: number, channel: 0 | 1 | 2): void {
  const means = channel === 0 ? binMeanR : channel === 1 ? binMeanG : binMeanB;
  const len = end - start;
  if (len < 64) {
    // Stable insertion sort on exact float means for small boxes.
    for (let i = start + 1; i < end; i++) {
      const slot = order[i] ?? 0;
      const val = means[slot] ?? 0;
      let j = i - 1;
      while (j >= start && (means[order[j] ?? 0] ?? 0) > val) {
        order[j + 1] = order[j] ?? 0;
        j--;
      }
      order[j + 1] = slot;
    }
    return;
  }
  // Stable 256-bucket counting sort in O(len + 256) for larger boxes.
  sortCounts.fill(0);
  for (let i = start; i < end; i++) {
    const v = means[order[i] ?? 0] ?? 0;
    const bucket = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
    sortCounts[bucket] = (sortCounts[bucket] ?? 0) + 1;
  }
  let pos = 0;
  for (let b = 0; b < 256; b++) {
    sortOffsets[b] = pos;
    pos += sortCounts[b] ?? 0;
  }
  for (let i = start; i < end; i++) {
    const slot = order[i] ?? 0;
    const v = means[slot] ?? 0;
    const bucket = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
    const dst = sortOffsets[bucket] ?? 0;
    sortTmp[dst] = slot;
    sortOffsets[bucket] = dst + 1;
  }
  for (let i = 0; i < len; i++) {
    order[start + i] = sortTmp[i] ?? 0;
  }
}

function solveHistogram(numBins: number, count: number): Rgb[] {
  if (numBins === 0 || count <= 0) return [];
  if (count === 1 || numBins === 1) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let total = 0;
    for (let s = 0; s < numBins; s++) {
      sr += binSumR[s] ?? 0;
      sg += binSumG[s] ?? 0;
      sb += binSumB[s] ?? 0;
      total += binCount[s] ?? 0;
    }
    const n = total || 1;
    return [[Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)]];
  }

  for (let s = 0; s < numBins; s++) {
    const w = binCount[s] ?? 1;
    binMeanR[s] = (binSumR[s] ?? 0) / w;
    binMeanG[s] = (binSumG[s] ?? 0) / w;
    binMeanB[s] = (binSumB[s] ?? 0) / w;
  }

  // Build deterministic initial bin order sorted by packed 15-bit key.
  const order = new Int32Array(numBins);
  if (numBins > 1024) {
    let at = 0;
    for (let k = 0; k < HIST_SIZE; k++) {
      const slot = binToSlot[k] ?? -1;
      if (slot >= 0) order[at++] = slot;
    }
  } else {
    for (let s = 0; s < numBins; s++) order[s] = s;
    for (let i = 1; i < numBins; i++) {
      const slot = order[i] ?? 0;
      const key = binKeys[slot] ?? 0;
      let j = i - 1;
      while (j >= 0 && (binKeys[order[j] ?? 0] ?? 0) > key) {
        order[j + 1] = order[j] ?? 0;
        j--;
      }
      order[j + 1] = slot;
    }
  }

  const boxes: Box[] = [makeBox(order, 0, numBins)];
  while (boxes.length < count) {
    let pick = -1;
    let pickSpread = 0;
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (!box || box.end - box.start < 2) continue;
      if (box.spread > pickSpread) {
        pick = i;
        pickSpread = box.spread;
      }
    }
    if (pick < 0) break;
    const box = boxes[pick]!;
    sortBox(order, box.start, box.end, box.channel);
    const half = box.totalWeight / 2;
    let acc = 0;
    let split = box.start + 1;
    for (let i = box.start; i < box.end - 1; i++) {
      const w = binCount[order[i] ?? 0] ?? 0;
      acc += w;
      if (acc >= half) {
        if (i > box.start && acc - half > half - (acc - w)) {
          split = i;
        } else {
          split = i + 1;
        }
        break;
      }
      split = i + 1;
    }
    boxes.splice(pick, 1, makeBox(order, box.start, split), makeBox(order, split, box.end));
  }

  const palette: Rgb[] = new Array<Rgb>(boxes.length);
  for (let b = 0; b < boxes.length; b++) {
    const box = boxes[b]!;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let i = box.start; i < box.end; i++) {
      const slot = order[i] ?? 0;
      sr += binSumR[slot] ?? 0;
      sg += binSumG[slot] ?? 0;
      sb += binSumB[slot] ?? 0;
    }
    const n = box.totalWeight || 1;
    palette[b] = [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)];
  }
  return palette;
}

function resetHistogram(numBins: number): void {
  for (let s = 0; s < numBins; s++) {
    binToSlot[binKeys[s] ?? 0] = -1;
  }
}

/**
 * Median cut: repeatedly splits the group of colours with the widest spread in one channel at its
 * median, until there are `count` groups or nothing left to split. Returns each group's mean.
 */
export function medianCut(colors: readonly Rgb[], count: number): Rgb[] {
  if (colors.length === 0 || count <= 0) return [];
  let numBins = 0;
  try {
    for (let i = 0; i < colors.length; i++) {
      const color = colors[i];
      if (!color) continue;
      const r = color[0];
      const g = color[1];
      const b = color[2];
      const key = (toBin5(r) << 10) | (toBin5(g) << 5) | toBin5(b);
      let slot = binToSlot[key] ?? -1;
      if (slot < 0) {
        slot = numBins++;
        binToSlot[key] = slot;
        binKeys[slot] = key;
        binCount[slot] = 1;
        binSumR[slot] = r;
        binSumG[slot] = g;
        binSumB[slot] = b;
      } else {
        binCount[slot] = (binCount[slot] ?? 0) + 1;
        binSumR[slot] = (binSumR[slot] ?? 0) + r;
        binSumG[slot] = (binSumG[slot] ?? 0) + g;
        binSumB[slot] = (binSumB[slot] ?? 0) + b;
      }
    }
    return solveHistogram(numBins, count);
  } finally {
    resetHistogram(numBins);
  }
}

/**
 * Median cut directly over a flat RGBA buffer, skipping transparent pixels (`alpha <= 0`),
 * without allocating intermediate RGB tuples.
 */
export function medianCutRgba(rgba: ArrayLike<number>, count: number): Rgb[] {
  if (rgba.length < 4 || count <= 0) return [];
  let numBins = 0;
  try {
    for (let i = 0; i < rgba.length; i += 4) {
      if ((rgba[i + 3] ?? 0) <= 0) continue;
      const r = rgba[i] ?? 0;
      const g = rgba[i + 1] ?? 0;
      const b = rgba[i + 2] ?? 0;
      const key = (toBin5(r) << 10) | (toBin5(g) << 5) | toBin5(b);
      let slot = binToSlot[key] ?? -1;
      if (slot < 0) {
        slot = numBins++;
        binToSlot[key] = slot;
        binKeys[slot] = key;
        binCount[slot] = 1;
        binSumR[slot] = r;
        binSumG[slot] = g;
        binSumB[slot] = b;
      } else {
        binCount[slot] = (binCount[slot] ?? 0) + 1;
        binSumR[slot] = (binSumR[slot] ?? 0) + r;
        binSumG[slot] = (binSumG[slot] ?? 0) + g;
        binSumB[slot] = (binSumB[slot] ?? 0) + b;
      }
    }
    return solveHistogram(numBins, count);
  } finally {
    resetHistogram(numBins);
  }
}

export type ColorIndexLookup = {
  palR: Float64Array;
  palG: Float64Array;
  palB: Float64Array;
  findIndex: (r: number, g: number, b: number) => number;
};

/**
 * Builds an O(1) 6-bit-per-channel RGB nearest-color lookup table for a palette (lazily populated
 * on first access to each 6-bit cell). Small palettes (≤ 4 entries) scan directly with no LUT.
 */
export function createColorIndexLookup(palette: readonly Rgb[]): ColorIndexLookup {
  const len = palette.length;
  const palR = new Float64Array(len);
  const palG = new Float64Array(len);
  const palB = new Float64Array(len);
  for (let i = 0; i < len; i++) {
    const c = palette[i];
    palR[i] = c ? c[0] : 0;
    palG[i] = c ? c[1] : 0;
    palB[i] = c ? c[2] : 0;
  }

  const scan = (r: number, g: number, b: number): number => {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < len; i++) {
      const dr = (palR[i] ?? 0) - r;
      const dg = (palG[i] ?? 0) - g;
      const db = (palB[i] ?? 0) - b;
      const d = dr * dr + dg * dg + db * db;
      if (d < bestDistance) {
        bestDistance = d;
        best = i;
        if (d === 0) break;
      }
    }
    return best;
  };

  if (len <= 4) {
    return { palR, palG, palB, findIndex: len <= 1 ? () => 0 : scan };
  }

  // Zero-initialised LUT storing `index + 1` (0 means uncached).
  const lut =
    len <= 255
      ? new Uint8Array(LUT_SIZE)
      : len <= 65534
        ? new Uint16Array(LUT_SIZE)
        : new Uint32Array(LUT_SIZE);
  const findIndex = (r: number, g: number, b: number): number => {
    if (r < 0 || r > 255 || g < 0 || g > 255 || b < 0 || b > 255) {
      return scan(r, g, b);
    }
    const r6 = r >> 2;
    const g6 = g >> 2;
    const b6 = b >> 2;
    const key = (r6 << 12) | (g6 << 6) | b6;
    const cached = lut[key] ?? 0;
    if (cached !== 0) return cached - 1;
    // Evaluate at the 6-bit cell centre so results are independent of pixel visit order.
    const best = scan((r6 << 2) | 2, (g6 << 2) | 2, (b6 << 2) | 2);
    lut[key] = best + 1;
    return best;
  };

  return { palR, palG, palB, findIndex };
}

/** The palette entry closest to a colour (squared RGB distance); the colour itself if no palette. */
export function nearestColor(palette: readonly Rgb[], r: number, g: number, b: number): Rgb {
  if (palette.length === 0) return [r, g, b];
  if (palette.length === 1) return palette[0] ?? [r, g, b];
  let best: Rgb = palette[0] ?? [r, g, b];
  let bestDistance = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const color = palette[i];
    if (!color) continue;
    const dr = color[0] - r;
    const dg = color[1] - g;
    const db = color[2] - b;
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDistance) {
      bestDistance = d;
      best = color;
      if (d === 0) break;
    }
  }
  return best;
}
