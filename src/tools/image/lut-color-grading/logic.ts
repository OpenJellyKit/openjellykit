import type { Pixels } from '@/engines/pixel-effects';
import { ToolError } from '@/lib/errors';
import type { Options } from './options';
import { s } from './strings';

/** Largest 3D LUT taken: 128³ rows is 2 million colors, about 25 MB as floats. */
export const MAX_3D_SIZE = 128;
export const MAX_1D_SIZE = 65_536;

/** Points a side of the LUTs built for the built-in looks. */
export const LOOK_SIZE = 33;

export type Triple = [number, number, number];

/** The input range a table covers, per channel. Inputs outside it are clamped to its edge. */
export type Domain = { min: Triple; max: Triple };

/**
 * A parsed .cube file. Tables hold red, green and blue output triples; the 3D table is ordered
 * with red changing fastest, then green, then blue, as the format requires. When both tables are
 * present the 1D one is a shaper applied first, as in files with both.
 */
export type Lut = {
  title: string;
  size1d: number;
  table1d: Float32Array | null;
  domain1d: Domain;
  size3d: number;
  table3d: Float32Array | null;
  domain3d: Domain;
};

export type LookName = Options['look'];

const NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/;

function unitDomain(): Domain {
  return { min: [0, 0, 0], max: [1, 1, 1] };
}

function parseNumbers(tokens: readonly string[], count: number, line: number): number[] {
  const numbers = tokens.map(Number);
  // "1e999" is well formed but overflows to Infinity, which would turn the grade black.
  if (
    tokens.length !== count ||
    !tokens.every((token) => NUMBER.test(token)) ||
    !numbers.every(Number.isFinite)
  ) {
    throw new ToolError(s.badNumber(line, count));
  }
  return numbers;
}

function parseSize(token: string | undefined, max: number, line: number): number {
  const size = token !== undefined && /^\d+$/.test(token) ? Number(token) : Number.NaN;
  if (!(size >= 2 && size <= max)) throw new ToolError(s.badSize(line));
  return size;
}

/** Grows a float buffer by doubling, so a 2-million-row file is not held as plain numbers. */
class FloatList {
  data = new Float32Array(3 * 1024);
  length = 0;
  push(a: number, b: number, c: number): void {
    if (this.length + 3 > this.data.length) {
      const next = new Float32Array(this.data.length * 2);
      next.set(this.data);
      this.data = next;
    }
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    this.data[this.length++] = c;
  }
}

/**
 * Reads a .cube LUT (the Adobe and Resolve text format): `TITLE`, `LUT_3D_SIZE`, `LUT_1D_SIZE`,
 * `DOMAIN_MIN`, `DOMAIN_MAX`, `LUT_1D_INPUT_RANGE`, `LUT_3D_INPUT_RANGE`, `#` comments and rows of
 * three numbers. Other keywords some programs add are skipped. Every failure names its line.
 */
export function parseCube(text: string): Lut {
  const lut: Lut = {
    title: '',
    size1d: 0,
    table1d: null,
    domain1d: unitDomain(),
    size3d: 0,
    table3d: null,
    domain3d: unitDomain(),
  };
  const rows = new FloatList();
  let domainLine = 0;
  const lines = text.split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index++) {
    const line = index + 1;
    const raw = lines[index] ?? '';
    const hash = raw.indexOf('#');
    const content = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    if (!content) continue;
    const tokens = content.split(/\s+/);
    const word = tokens[0] ?? '';
    if (/^[A-Za-z_]/.test(word)) {
      const args = tokens.slice(1);
      const keyword = word.toUpperCase();
      if (keyword.startsWith('DOMAIN_') || keyword.endsWith('_INPUT_RANGE')) domainLine = line;
      switch (keyword) {
        case 'TITLE':
          lut.title = content
            .slice(word.length)
            .trim()
            .replace(/^"(.*)"$/, '$1');
          break;
        case 'LUT_3D_SIZE':
          lut.size3d = parseSize(args[0], MAX_3D_SIZE, line);
          break;
        case 'LUT_1D_SIZE':
          lut.size1d = parseSize(args[0], MAX_1D_SIZE, line);
          break;
        case 'DOMAIN_MIN': {
          const min = parseNumbers(args, 3, line) as Triple;
          lut.domain1d = { ...lut.domain1d, min };
          lut.domain3d = { ...lut.domain3d, min };
          break;
        }
        case 'DOMAIN_MAX': {
          const max = parseNumbers(args, 3, line) as Triple;
          lut.domain1d = { ...lut.domain1d, max };
          lut.domain3d = { ...lut.domain3d, max };
          break;
        }
        case 'LUT_1D_INPUT_RANGE':
        case 'LUT_3D_INPUT_RANGE': {
          const [low = 0, high = 1] = parseNumbers(args, 2, line);
          const domain: Domain = { min: [low, low, low], max: [high, high, high] };
          if (keyword === 'LUT_1D_INPUT_RANGE') lut.domain1d = domain;
          else lut.domain3d = domain;
          break;
        }
        default:
          break;
      }
      continue;
    }
    const [a = 0, b = 0, c = 0] = parseNumbers(tokens, 3, line);
    rows.push(a, b, c);
  }

  if (!lut.size1d && !lut.size3d) throw new ToolError(s.noSize);
  for (const domain of [lut.domain1d, lut.domain3d]) {
    if (domain.min.some((low, channel) => !(low < (domain.max[channel] ?? low)))) {
      throw new ToolError(s.badDomain(domainLine));
    }
  }
  const expected = lut.size1d + lut.size3d ** 3;
  const found = rows.length / 3;
  if (found !== expected) throw new ToolError(s.wrongCount(expected, found));
  const first = lut.size1d * 3;
  if (lut.size1d) lut.table1d = rows.data.slice(0, first);
  if (lut.size3d) lut.table3d = rows.data.slice(first, rows.length);
  return lut;
}

const clamp01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x);

/** A 3D LUT sampled from a colour function on 0 to 1 channels. */
export function buildLut(size: number, grade: (r: number, g: number, b: number) => Triple): Lut {
  const table = new Float32Array(size ** 3 * 3);
  let k = 0;
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const out = grade(r / (size - 1), g / (size - 1), b / (size - 1));
        table[k++] = clamp01(out[0]);
        table[k++] = clamp01(out[1]);
        table[k++] = clamp01(out[2]);
      }
    }
  }
  return {
    title: '',
    size1d: 0,
    table1d: null,
    domain1d: unitDomain(),
    size3d: size,
    table3d: table,
    domain3d: unitDomain(),
  };
}

const lumaOf = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Pulls each channel towards (k < 1) or away from (k > 1) the pixel's luma. */
function saturate([r, g, b]: Triple, k: number): Triple {
  const l = lumaOf(r, g, b);
  return [l + (r - l) * k, l + (g - l) * k, l + (b - l) * k];
}

/** Blends each channel with its smoothstep by `k`: more contrast, black and white fixed. */
function sCurve([r, g, b]: Triple, k: number): Triple {
  const curve = (x: number) => {
    const c = clamp01(x);
    return c + k * (c * c * (3 - 2 * c) - c);
  };
  return [curve(r), curve(g), curve(b)];
}

/** The built-in looks, as colour functions on 0 to 1 channels. Written for this tool. */
export const LOOKS: Readonly<Record<LookName, (r: number, g: number, b: number) => Triple>> = {
  warm: (r, g, b) => sCurve([r * 1.04 + 0.03, g + 0.01, b * 0.88], 0.15),
  cool: (r, g, b) => sCurve([r * 0.9, g * 0.98 + 0.01, b * 1.05 + 0.04], 0.1),
  'teal-orange': (r, g, b) => {
    const l = lumaOf(r, g, b);
    const shadow = 1 - l;
    const tinted: Triple = [
      r + 0.08 * l - 0.06 * shadow,
      g + 0.02 * l + 0.02 * shadow,
      b - 0.08 * l + 0.07 * shadow,
    ];
    return sCurve(saturate(tinted, 1.15), 0.2);
  },
  faded: (r, g, b) => {
    const [fr, fg, fb] = saturate([r, g, b], 0.8);
    return [0.07 + fr * 0.86 + 0.01, 0.07 + fg * 0.86, 0.07 + fb * 0.86 - 0.01];
  },
  bleach: (r, g, b) => sCurve(saturate([r, g, b], 0.45), 0.45),
};

export function lookLut(name: LookName): Lut {
  return buildLut(LOOK_SIZE, LOOKS[name]);
}

/**
 * For each channel and each 8-bit input, where it lands: after the 1D shaper (when there is one)
 * and the domain, either a position along the 3D table (0 to size − 1) or, for a 1D-only LUT, the
 * output itself (0 to 1). Per-channel steps happen once per value here, not once per pixel.
 */
export function channelTables(lut: Lut): [Float32Array, Float32Array, Float32Array] {
  const tables: [Float32Array, Float32Array, Float32Array] = [
    new Float32Array(256),
    new Float32Array(256),
    new Float32Array(256),
  ];
  for (let channel = 0; channel < 3; channel++) {
    const out = tables[channel] as Float32Array;
    for (let v = 0; v < 256; v++) {
      let x = v / 255;
      if (lut.table1d) {
        const low = lut.domain1d.min[channel] ?? 0;
        const high = lut.domain1d.max[channel] ?? 1;
        const position = clamp01((x - low) / (high - low)) * (lut.size1d - 1);
        const i0 = Math.floor(position);
        const i1 = Math.min(i0 + 1, lut.size1d - 1);
        const f = position - i0;
        const a = lut.table1d[i0 * 3 + channel] ?? 0;
        const b = lut.table1d[i1 * 3 + channel] ?? 0;
        x = a + (b - a) * f;
      }
      if (lut.table3d) {
        const low = lut.domain3d.min[channel] ?? 0;
        const high = lut.domain3d.max[channel] ?? 1;
        x = clamp01((x - low) / (high - low)) * (lut.size3d - 1);
      }
      out[v] = x;
    }
  }
  return tables;
}

/** Metadata returned to the UI while the float tables stay cached in the worker. */
export type LutMeta = Pick<Lut, 'title' | 'size1d' | 'size3d'>;

/**
 * Grades pixels in place through a LUT, by trilinear interpolation between the eight nearest
 * table points, mixed with the original by `intensity` (0 to 100). Alpha is kept.
 */
export function applyLut(
  pixels: Pixels,
  lut: Lut,
  intensity: number,
  progress?: (fraction: number) => void,
): Pixels {
  const k = Number.isFinite(intensity) ? Math.min(100, Math.max(0, intensity)) / 100 : 1;
  const { data, width, height } = pixels;
  if (k === 0) return pixels;
  const [tr, tg, tb] = channelTables(lut);
  const table = lut.table3d;
  const every = Math.max(1, Math.floor(height / 100));

  if (!table) {
    const mapR = new Uint8Array(256);
    const mapG = new Uint8Array(256);
    const mapB = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      mapR[v] = Math.round(v + (clamp01(tr[v]!) * 255 - v) * k);
      mapG[v] = Math.round(v + (clamp01(tg[v]!) * 255 - v) * k);
      mapB[v] = Math.round(v + (clamp01(tb[v]!) * 255 - v) * k);
    }
    for (let y = 0; y < height; y++) {
      if (progress && y % every === 0) progress(y / height);
      for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
        data[i] = mapR[data[i]!]!;
        data[i + 1] = mapG[data[i + 1]!]!;
        data[i + 2] = mapB[data[i + 2]!]!;
      }
    }
    progress?.(1);
    return pixels;
  }

  const n = lut.size3d;
  const last = n - 1;
  const strideG = n * 3;
  const strideB = n * n * 3;

  // Precompute strided lower/upper indices and fractional weights for every 8-bit input per channel.
  const rIdx0 = new Int32Array(256);
  const rIdx1 = new Int32Array(256);
  const rFrac = new Float32Array(256);
  const gIdx0 = new Int32Array(256);
  const gIdx1 = new Int32Array(256);
  const gFrac = new Float32Array(256);
  const bIdx0 = new Int32Array(256);
  const bIdx1 = new Int32Array(256);
  const bFrac = new Float32Array(256);

  for (let v = 0; v < 256; v++) {
    const pr = tr[v]!;
    const r0 = Math.floor(pr);
    const r1 = r0 < last ? r0 + 1 : r0;
    rIdx0[v] = r0 * 3;
    rIdx1[v] = r1 * 3;
    rFrac[v] = pr - r0;

    const pg = tg[v]!;
    const g0 = Math.floor(pg);
    const g1 = g0 < last ? g0 + 1 : g0;
    gIdx0[v] = g0 * strideG;
    gIdx1[v] = g1 * strideG;
    gFrac[v] = pg - g0;

    const pb = tb[v]!;
    const b0 = Math.floor(pb);
    const b1 = b0 < last ? b0 + 1 : b0;
    bIdx0[v] = b0 * strideB;
    bIdx1[v] = b1 * strideB;
    bFrac[v] = pb - b0;
  }

  const scale = 255 * k;
  const keep = 1 - k;

  for (let y = 0; y < height; y++) {
    if (progress && y % every === 0) progress(y / height);
    for (let x = 0, i = y * width * 4; x < width; x++, i += 4) {
      const r = data[i]!;
      const g = data[i + 1]!;
      const b = data[i + 2]!;

      const r0 = rIdx0[r]!;
      const r1 = rIdx1[r]!;
      const g0 = gIdx0[g]!;
      const g1 = gIdx1[g]!;
      const b0 = bIdx0[b]!;
      const b1 = bIdx1[b]!;
      const fr = rFrac[r]!;
      const fg = gFrac[g]!;
      const fb = bFrac[b]!;

      const g0b0 = g0 + b0;
      const g1b0 = g1 + b0;
      const g0b1 = g0 + b1;
      const g1b1 = g1 + b1;

      const i000 = r0 + g0b0;
      const i100 = r1 + g0b0;
      const i010 = r0 + g1b0;
      const i110 = r1 + g1b0;
      const i001 = r0 + g0b1;
      const i101 = r1 + g0b1;
      const i011 = r0 + g1b1;
      const i111 = r1 + g1b1;

      // Red channel (+0)
      const r000 = table[i000]!;
      const r010 = table[i010]!;
      const r001 = table[i001]!;
      const r011 = table[i011]!;
      const r00 = r000 + (table[i100]! - r000) * fr;
      const r10 = r010 + (table[i110]! - r010) * fr;
      const r01 = r001 + (table[i101]! - r001) * fr;
      const r11 = r011 + (table[i111]! - r011) * fr;
      const r0g = r00 + (r10 - r00) * fg;
      const r1g = r01 + (r11 - r01) * fg;
      const outR = r0g + (r1g - r0g) * fb;

      // Green channel (+1)
      const g000 = table[i000 + 1]!;
      const g010 = table[i010 + 1]!;
      const g001 = table[i001 + 1]!;
      const g011 = table[i011 + 1]!;
      const g00 = g000 + (table[i100 + 1]! - g000) * fr;
      const g10 = g010 + (table[i110 + 1]! - g010) * fr;
      const g01 = g001 + (table[i101 + 1]! - g001) * fr;
      const g11 = g011 + (table[i111 + 1]! - g011) * fr;
      const g0g = g00 + (g10 - g00) * fg;
      const g1g = g01 + (g11 - g01) * fg;
      const outG = g0g + (g1g - g0g) * fb;

      // Blue channel (+2)
      const b000 = table[i000 + 2]!;
      const b010 = table[i010 + 2]!;
      const b001 = table[i001 + 2]!;
      const b011 = table[i011 + 2]!;
      const b00 = b000 + (table[i100 + 2]! - b000) * fr;
      const b10 = b010 + (table[i110 + 2]! - b010) * fr;
      const b01 = b001 + (table[i101 + 2]! - b001) * fr;
      const b11 = b011 + (table[i111 + 2]! - b011) * fr;
      const b0g = b00 + (b10 - b00) * fg;
      const b1g = b01 + (b11 - b01) * fg;
      const outB = b0g + (b1g - b0g) * fb;

      data[i] = Math.round(r * keep + clamp01(outR) * scale);
      data[i + 1] = Math.round(g * keep + clamp01(outG) * scale);
      data[i + 2] = Math.round(b * keep + clamp01(outB) * scale);
    }
  }
  progress?.(1);
  return pixels;
}

/** True for a file that should be read as a LUT rather than decoded as an image. */
export function isCubeFile(file: { name: string; type: string }): boolean {
  return /\.cube$/i.test(file.name.trim()) || file.type === 'text/x-cube-lut';
}

/** Splits the dropped set into the photos and at most one LUT. */
export function sortInputs<F extends { name: string; type: string }>(
  files: readonly F[],
): { images: F[]; cube: F | null } {
  const cubes = files.filter(isCubeFile);
  const images = files.filter((file) => !isCubeFile(file));
  if (cubes.length > 1) throw new ToolError(s.twoLuts);
  if (images.length === 0) throw new ToolError(s.noImages);
  return { images, cube: cubes[0] ?? null };
}

/** The output file is named with this after the original name. */
export const SUFFIX = 'graded';

/** A grade keeps the source format where the browser writes it. */
export const KEEP_FORMAT = true;

/** What the queue says about a .cube file. */
export function describeLut(lut: Pick<Lut, 'size1d' | 'size3d'>): string {
  return lut.size3d ? s.lutFile(lut.size3d) : s.lutFile1d(lut.size1d);
}
