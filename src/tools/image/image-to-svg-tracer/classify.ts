/*
 * From pixels to a label map: every pixel is given the number of the palette color it will be
 * drawn in, or 0 for "nothing here". Everything after this file works on that map alone.
 */

import { quantizePixels, toHex } from '@/engines/color-quantize';

export type Rgba = Uint8ClampedArray | Uint8Array;

export type PaletteColor = { r: number; g: number; b: number; hex: string };

export type Classified = {
  /** One byte per pixel: 0 for nothing, otherwise 1 + the index of its palette color. */
  labels: Uint8Array;
  palette: PaletteColor[];
};

/** Pixels with less alpha than this are treated as empty. */
const OPAQUE = 128;
/** Neighbors within this many levels per channel count as the same flat area. */
const FLAT_TOLERANCE = 10;
/** A thin strip with no pixel this close (RGB distance) to its palette color is only a fringe. */
const PURE = 40;
/** A pixel this far (RGB distance) from every palette color is not yet represented. */
const FAR = 60;

/** Perceived brightness, 0 to 255 (Rec. 601 weights, as the browser's grayscale filter uses). */
export function luma(r: number, g: number, b: number): number {
  return (r * 299 + g * 587 + b * 114) / 1000;
}

/** How many pixels are solid enough to be traced. */
export function countOpaque(rgba: Rgba): number {
  let count = 0;
  for (let at = 3; at < rgba.length; at += 4) if (rgba[at]! >= OPAQUE) count += 1;
  return count;
}

/** The picture in grays: each channel becomes the pixel's brightness. */
export function toGray(rgba: Rgba): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let at = 0; at < rgba.length; at += 4) {
    const value = Math.round(luma(rgba[at]!, rgba[at + 1]!, rgba[at + 2]!));
    out[at] = value;
    out[at + 1] = value;
    out[at + 2] = value;
    out[at + 3] = rgba[at + 3]!;
  }
  return out;
}

/**
 * A light 3 × 3 blur (weights 1-2-1) of the solid pixels, which evens out the speckle a JPEG
 * leaves around edges before colors are chosen. Empty pixels neither give nor take color.
 */
export function soften(rgba: Rgba, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      out[at + 3] = rgba[at + 3]!;
      if (rgba[at + 3]! < OPAQUE) continue;
      let r = 0;
      let g = 0;
      let b = 0;
      let total = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const from = (ny * width + nx) * 4;
          if (rgba[from + 3]! < OPAQUE) continue;
          const weight = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
          r += rgba[from]! * weight;
          g += rgba[from + 1]! * weight;
          b += rgba[from + 2]! * weight;
          total += weight;
        }
      }
      out[at] = r / total;
      out[at + 1] = g / total;
      out[at + 2] = b / total;
    }
  }
  return out;
}

/** Ink where the picture is darker than `threshold` (or lighter, inverted). One color: black. */
export function classifyInk(rgba: Rgba, threshold: number, invert: boolean): Classified {
  const labels = new Uint8Array(rgba.length / 4);
  for (let pixel = 0; pixel < labels.length; pixel += 1) {
    const at = pixel * 4;
    if (rgba[at + 3]! < OPAQUE) continue;
    const dark = luma(rgba[at]!, rgba[at + 1]!, rgba[at + 2]!) < threshold;
    if (dark !== invert) labels[pixel] = 1;
  }
  return { labels, palette: [{ r: 0, g: 0, b: 0, hex: '#000000' }] };
}

function nearestIndex(palette: readonly PaletteColor[], r: number, g: number, b: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < palette.length; index += 1) {
    const color = palette[index]!;
    const dr = r - color.r;
    const dg = g - color.g;
    const db = b - color.b;
    const distance = dr * dr + dg * dg + db * db;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  return best;
}

/** Distance from `c` to the segment `a`-`b`, and where along it (0 at `a`, 1 at `b`) it falls. */
function alongSegment(c: PaletteColor, a: PaletteColor, b: PaletteColor) {
  const abr = b.r - a.r;
  const abg = b.g - a.g;
  const abb = b.b - a.b;
  const length2 = abr * abr + abg * abg + abb * abb;
  if (length2 === 0) return { t: 0, distance: Infinity, length: 0 };
  const t = ((c.r - a.r) * abr + (c.g - a.g) * abg + (c.b - a.b) * abb) / length2;
  const dr = c.r - (a.r + abr * t);
  const dg = c.g - (a.g + abg * t);
  const db = c.b - (a.b + abb * t);
  return { t, distance: Math.sqrt(dr * dr + dg * dg + db * db), length: Math.sqrt(length2) };
}

/** Whether `c` is what a soft edge between `a` and `b` passes through: a mix of the two. */
export function isBlend(c: PaletteColor, a: PaletteColor, b: PaletteColor): boolean {
  const { t, distance, length } = alongSegment(c, a, b);
  return t > 0.12 && t < 0.88 && distance <= 0.2 * length + 12;
}

/**
 * The picture with every pixel that is not part of a flat area made empty, and how many are left.
 * The soft pixels along an edge are mixes of the two colors beside it; left in, they would be
 * given palette entries of their own and come out as thin outlines around every shape.
 *
 * A pixel is flat when it matches its neighbors, both the ones beside it and the ones `reach`
 * away. In a picture that was enlarged, one soft pixel of the original has become a small patch
 * of a single mixed color: flat next door, but not `reach` pixels on.
 */
function flatPixels(rgba: Rgba, width: number, height: number, reach: number) {
  const out = new Uint8ClampedArray(rgba);
  let kept = 0;
  const differs = (at: number, other: number) =>
    rgba[other + 3]! >= OPAQUE &&
    (Math.abs(rgba[at]! - rgba[other]!) > FLAT_TOLERANCE ||
      Math.abs(rgba[at + 1]! - rgba[other + 1]!) > FLAT_TOLERANCE ||
      Math.abs(rgba[at + 2]! - rgba[other + 2]!) > FLAT_TOLERANCE);
  const steps = reach > 1 ? [1, reach] : [1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      if (rgba[at + 3]! < OPAQUE) continue;
      let edge = false;
      for (const step of steps) {
        edge ||=
          (x - step >= 0 && differs(at, at - step * 4)) ||
          (x + step < width && differs(at, at + step * 4)) ||
          (y - step >= 0 && differs(at, at - step * width * 4)) ||
          (y + step < height && differs(at, at + step * width * 4));
      }
      if (edge) out[at + 3] = 0;
      else kept += 1;
    }
  }
  return { pixels: out, kept };
}

/**
 * Solid pixels no palette color stands for: far from all of them, and not a mix of two. These are
 * thin features (a hairline, small lettering) that never form a flat area of their own.
 */
function unrepresented(rgba: Rgba, palette: readonly PaletteColor[]) {
  const out = new Uint8ClampedArray(rgba);
  if (palette.length === 0) return { pixels: out, kept: countOpaque(rgba) };

  const segments: {
    ax: number;
    ay: number;
    az: number;
    abr: number;
    abg: number;
    abb: number;
    invLen2: number;
    maxDist2: number;
  }[] = [];
  for (let i = 0; i < palette.length; i += 1) {
    const a = palette[i]!;
    for (let j = i + 1; j < palette.length; j += 1) {
      const b = palette[j]!;
      const abr = b.r - a.r;
      const abg = b.g - a.g;
      const abb = b.b - a.b;
      const len2 = abr * abr + abg * abg + abb * abb;
      if (len2 === 0) continue;
      const maxDist = 0.2 * Math.sqrt(len2) + 12;
      segments.push({
        ax: a.r,
        ay: a.g,
        az: a.b,
        abr,
        abg,
        abb,
        invLen2: 1 / len2,
        maxDist2: maxDist * maxDist,
      });
    }
  }

  const far2 = FAR * FAR;
  // 5-bit RGB LUT matching assignLabels: 0 = unseen, 1 = unrepresented, -1 = represented/blend.
  const known = new Int8Array(32768);
  let kept = 0;
  for (let at = 0; at < rgba.length; at += 4) {
    if (rgba[at + 3]! < OPAQUE) continue;
    const r = rgba[at]!;
    const g = rgba[at + 1]!;
    const b = rgba[at + 2]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let verdict = known[key]!;
    if (verdict === 0) {
      const nearest = palette[nearestIndex(palette, r, g, b)]!;
      const nr = r - nearest.r;
      const ng = g - nearest.g;
      const nb = b - nearest.b;
      if (nr * nr + ng * ng + nb * nb > far2) {
        let mixed = false;
        for (let s = 0; s < segments.length; s += 1) {
          const seg = segments[s]!;
          const cr = r - seg.ax;
          const cg = g - seg.ay;
          const cb = b - seg.az;
          const t = (cr * seg.abr + cg * seg.abg + cb * seg.abb) * seg.invLen2;
          if (t > 0.12 && t < 0.88) {
            const dr = cr - seg.abr * t;
            const dg = cg - seg.abg * t;
            const db = cb - seg.abb * t;
            if (dr * dr + dg * dg + db * db <= seg.maxDist2) {
              mixed = true;
              break;
            }
          }
        }
        verdict = mixed ? -1 : 1;
      } else {
        verdict = -1;
      }
      known[key] = verdict;
    }
    if (verdict === 1) kept += 1;
    else out[at + 3] = 0;
  }
  return { pixels: out, kept };
}

/** Colors closer than this (RGB distance) are one color: nobody would tell them apart. */
const SAME = 16;

/**
 * The main colors of the solid pixels, at most `count`. More are asked of the quantizer than are
 * wanted, and the closest are then merged, pair by pair. A quantizer on its own spends its colors
 * where the pixels are, and would split a large area of gold into two golds before it gave a few
 * white stars a color of their own; merging by how alike two colors are (weighed only lightly by
 * how many pixels they hold) keeps the white. Colors that look the same are always merged, so a
 * picture of three colors comes back as three however many were asked for.
 */
function mainColors(rgba: Rgba, count: number): PaletteColor[] {
  const found = quantizePixels(rgba, { count: Math.min(32, count * 3) }).colors.map((color) => ({
    r: color.r,
    g: color.g,
    b: color.b,
    weight: color.count,
  }));
  for (;;) {
    let bestCost = Infinity;
    let first = -1;
    let second = -1;
    for (let i = 0; i < found.length; i += 1) {
      for (let j = i + 1; j < found.length; j += 1) {
        const a = found[i]!;
        const b = found[j]!;
        const distance2 = (a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2;
        if (found.length <= count && distance2 >= SAME * SAME) continue;
        const cost = distance2 * Math.sqrt((a.weight * b.weight) / (a.weight + b.weight));
        if (cost < bestCost) {
          bestCost = cost;
          first = i;
          second = j;
        }
      }
    }
    if (first === -1) break;
    const a = found[first]!;
    const b = found[second]!;
    const weight = a.weight + b.weight;
    found[first] = {
      r: (a.r * a.weight + b.r * b.weight) / weight,
      g: (a.g * a.weight + b.g * b.weight) / weight,
      b: (a.b * a.weight + b.b * b.weight) / weight,
      weight,
    };
    found.splice(second, 1);
  }
  return found
    .sort((a, b) => b.weight - a.weight)
    .map(({ r, g, b }) => {
      const color = { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
      return { ...color, hex: toHex(color.r, color.g, color.b) };
    });
}

/**
 * The colors to draw in, at most `count`. They are found among the flat areas first, so that an
 * anti-aliased logo of three colors gets three and not six; whatever is then left unrepresented
 * takes the remaining places. A picture with no flat areas (a photo, a scan) uses every pixel.
 * `unit` is how many times the picture was enlarged, if it was.
 */
export function choosePalette(
  rgba: Rgba,
  width: number,
  height: number,
  count: number,
  unit = 1,
): PaletteColor[] {
  const opaque = countOpaque(rgba);
  if (opaque === 0) return [];
  const flat = flatPixels(rgba, width, height, unit > 1 ? Math.round(unit) + 1 : 1);
  if (flat.kept < Math.max(16, opaque * 0.02)) return mainColors(rgba, count);
  const palette = mainColors(flat.pixels, count);
  if (palette.length < count) {
    const rest = unrepresented(rgba, palette);
    if (rest.kept >= Math.max(4, opaque * 0.0005)) {
      for (const color of mainColors(rest.pixels, count - palette.length)) {
        const near = palette[nearestIndex(palette, color.r, color.g, color.b)]!;
        if (Math.hypot(color.r - near.r, color.g - near.g, color.b - near.b) >= SAME) {
          palette.push(color);
        }
      }
    }
  }
  return palette;
}

/**
 * The palette entry for one color. Usually the nearest. But a pixel on a soft edge is a mix of
 * the two colors beside it, and a mix of dark blue and white can happen to lie nearest to an
 * orange that has nothing to do with either. So a color that is far from every entry, and much
 * better explained as a mix of two of them, goes to whichever of those two it is nearer.
 */
function entryFor(palette: readonly PaletteColor[], r: number, g: number, b: number): number {
  const nearest = nearestIndex(palette, r, g, b);
  const own = palette[nearest]!;
  const distance = Math.hypot(r - own.r, g - own.g, b - own.b);
  if (distance <= PURE || palette.length < 3) return nearest;
  const pixel = { r, g, b, hex: '' };
  let best = nearest;
  let bestDistance = distance * 0.6;
  for (let i = 0; i < palette.length; i += 1) {
    for (let j = i + 1; j < palette.length; j += 1) {
      const mix = alongSegment(pixel, palette[i]!, palette[j]!);
      if (mix.t <= 0 || mix.t >= 1 || mix.distance >= bestDistance) continue;
      bestDistance = mix.distance;
      best = mix.t < 0.5 ? i : j;
    }
  }
  return best;
}

/**
 * Every solid pixel takes a palette color: the nearest to its own, or for a pixel on a soft edge
 * the nearer of the two colors it is a mix of (see `entryFor`).
 */
export function assignLabels(rgba: Rgba, palette: readonly PaletteColor[]): Uint8Array {
  const labels = new Uint8Array(rgba.length / 4);
  if (palette.length === 0) return labels;
  // Answers are kept per color, to five bits a channel: a picture has far fewer colors than
  // pixels, and colors that close take the same entry.
  const known = new Uint8Array(32768);
  for (let pixel = 0; pixel < labels.length; pixel += 1) {
    const at = pixel * 4;
    if (rgba[at + 3]! < OPAQUE) continue;
    const r = rgba[at]!;
    const g = rgba[at + 1]!;
    const b = rgba[at + 2]!;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let label = known[key]!;
    if (label === 0) {
      label = entryFor(palette, r, g, b) + 1;
      known[key] = label;
    }
    labels[pixel] = label;
  }
  return labels;
}

/**
 * Removes the thin bands a soft edge leaves between two areas. Where a strip no wider than
 * `reach` lies between two different colors and is a mix of them, or is nowhere quite the color
 * it was given, its pixels go to whichever of the two they are nearer. A thin line that really
 * has a color of its own, or one with the same color on both sides (ink on paper), is left alone.
 */
export function mergeBlends(
  labels: Uint8Array,
  rgba: Rgba,
  palette: readonly PaletteColor[],
  width: number,
  height: number,
  reach: number,
): Uint8Array {
  const k = palette.length;
  if (k < 3) return labels;
  // blend[c][a][b]: label c is a mix of labels a and b.
  const size = k + 1;
  const blend = new Uint8Array(size * size * size);
  for (let c = 1; c <= k; c += 1) {
    for (let a = 1; a <= k; a += 1) {
      for (let b = 1; b <= k; b += 1) {
        if (a === b || a === c || b === c) continue;
        if (isBlend(palette[c - 1]!, palette[a - 1]!, palette[b - 1]!)) {
          blend[(c * size + a) * size + b] = 1;
        }
      }
    }
  }
  const nearer = (pixel: number, a: number, b: number) => {
    const at = pixel * 4;
    const r = rgba[at]!;
    const g = rgba[at + 1]!;
    const bl = rgba[at + 2]!;
    const ca = palette[a - 1]!;
    const cb = palette[b - 1]!;
    const da = (r - ca.r) ** 2 + (g - ca.g) ** 2 + (bl - ca.b) ** 2;
    const db = (r - cb.r) ** 2 + (g - cb.g) ** 2 + (bl - cb.b) ** 2;
    return da <= db ? a : b;
  };

  /** One pass along `lines` lines of `count` pixels each: `step` between pixels, `lineStep` between lines. */
  const sweep = (
    source: Uint8Array,
    lines: number,
    count: number,
    step: number,
    lineStep: number,
  ) => {
    const out = new Uint8Array(source);
    for (let line = 0; line < lines; line += 1) {
      const base = line * lineStep;
      let i = 0;
      while (i < count) {
        // A zone: consecutive short runs between two long ones.
        const label = source[base + i * step]!;
        let end = i + 1;
        while (end < count && source[base + end * step] === label) end += 1;
        if (end - i <= reach) {
          i = end;
          continue;
        }
        // `label` is a long run ending at `end`; gather the short runs after it.
        let zoneEnd = end;
        while (zoneEnd < count) {
          const next = source[base + zoneEnd * step]!;
          let runEnd = zoneEnd + 1;
          while (runEnd < count && source[base + runEnd * step] === next) runEnd += 1;
          if (runEnd - zoneEnd > reach) break;
          zoneEnd = runEnd;
        }
        if (zoneEnd > end && zoneEnd < count && zoneEnd - end <= reach * 3) {
          const a = label;
          const b = source[base + zoneEnd * step]!;
          if (a > 0 && b > 0 && a !== b) {
            let j = end;
            while (j < zoneEnd) {
              const c = source[base + j * step]!;
              let runEnd = j + 1;
              while (runEnd < zoneEnd && source[base + runEnd * step] === c) runEnd += 1;
              if (c > 0 && c !== a && c !== b) {
                let merge = blend[(c * size + a) * size + b] === 1;
                if (!merge) {
                  // Not a mix of the two by its palette color, but perhaps by its pixels: a
                  // fringe where three colors bleed together is nowhere truly its own color.
                  const own = palette[c - 1]!;
                  merge = true;
                  for (let p = j; p < runEnd && merge; p += 1) {
                    const at = (base + p * step) * 4;
                    const distance =
                      (rgba[at]! - own.r) ** 2 +
                      (rgba[at + 1]! - own.g) ** 2 +
                      (rgba[at + 2]! - own.b) ** 2;
                    if (distance <= PURE * PURE) merge = false;
                  }
                }
                if (merge) {
                  for (let p = j; p < runEnd; p += 1) {
                    out[base + p * step] = nearer(base + p * step, a, b);
                  }
                }
              }
              j = runEnd;
            }
          }
        }
        i = end;
      }
    }
    return out;
  };

  const rows = sweep(labels, height, width, 1, width);
  return sweep(rows, width, height, width, 1);
}

/**
 * Removes blobs smaller than `minArea` pixels: each is given the color that surrounds most of it.
 * Blobs are counted with their diagonal neighbors, so a thin diagonal line is one long shape and
 * not a row of single pixels to be thrown away.
 */
export function despeckle(
  labels: Uint8Array,
  width: number,
  height: number,
  minArea: number,
): Uint8Array {
  if (minArea <= 1) return labels;
  const total = width * height;
  let current = labels;
  const component = new Int32Array(total);
  const order = new Int32Array(total);
  const counts = new Uint32Array(256);
  const weak = new Uint32Array(256);
  for (let pass = 0; pass < 4; pass += 1) {
    component.fill(-1);
    const starts: number[] = [];
    let filled = 0;
    let maxLabel = 0;
    for (let seed = 0; seed < total; seed += 1) {
      if (component[seed] !== -1) continue;
      const id = starts.length;
      const label = current[seed]!;
      if (label > maxLabel) maxLabel = label;
      starts.push(filled);
      component[seed] = id;
      order[filled] = seed;
      let head = filled;
      filled += 1;
      // `order` doubles as the queue: the pixels of this blob sit together in it.
      while (head < filled) {
        const pixel = order[head]!;
        head += 1;
        const x = pixel % width;
        const y = (pixel - x) / width;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const next = ny * width + nx;
            if (component[next] === -1 && current[next] === label) {
              component[next] = id;
              order[filled] = next;
              filled += 1;
            }
          }
        }
      }
    }
    starts.push(total);
    const bound = Math.min(256, maxLabel + 1);

    let changed = false;
    const next = new Uint8Array(current);
    for (let id = 0; id + 1 < starts.length; id += 1) {
      const from = starts[id]!;
      const to = starts[id + 1]!;
      if (to - from >= minArea) continue;
      const own = current[order[from]!]!;
      counts.fill(0, 0, bound);
      weak.fill(0, 0, bound);
      for (let i = from; i < to; i += 1) {
        const pixel = order[i]!;
        const x = pixel % width;
        const y = (pixel - x) / width;
        for (let side = 0; side < 4; side += 1) {
          const nx = x + (side === 0 ? 1 : side === 2 ? -1 : 0);
          const ny = y + (side === 1 ? 1 : side === 3 ? -1 : 0);
          // The frame is no neighbor: a blob at the edge goes to what is beside it in the picture.
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
          const other = ny * width + nx;
          const label = current[other]!;
          if (label === own) continue;
          const otherId = component[other]!;
          const big = starts[otherId + 1]! - starts[otherId]! >= minArea;
          (big ? counts : weak)[label]! += 1;
        }
      }
      let target = -1;
      let best = 0;
      for (const table of [counts, weak]) {
        for (let label = 0; label < bound; label += 1) {
          if (table[label]! > best) {
            best = table[label]!;
            target = label;
          }
        }
        if (target !== -1) break;
      }
      if (target === -1) continue;
      for (let i = from; i < to; i += 1) next[order[i]!] = target;
      changed = true;
    }
    if (!changed) break;
    current = next;
  }
  return current;
}

/** The label most of the picture's outer frame is made of: its background, if it has one. */
export function frameLabel(labels: Uint8Array, width: number, height: number): number {
  const counts = new Uint32Array(256);
  for (let x = 0; x < width; x += 1) {
    counts[labels[x]!]! += 1;
    if (height > 1) counts[labels[(height - 1) * width + x]!]! += 1;
  }
  for (let y = 1; y + 1 < height; y += 1) {
    counts[labels[y * width]!]! += 1;
    if (width > 1) counts[labels[y * width + width - 1]!]! += 1;
  }
  let best = 0;
  for (let label = 1; label < 256; label += 1) if (counts[label]! > counts[best]!) best = label;
  return best;
}
