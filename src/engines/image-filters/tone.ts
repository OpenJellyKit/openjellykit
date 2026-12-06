import { clampNumber, LUMA_601, LUMA_709, luma, type Pixels, type Rgb } from './pixels';

export const LOOKS = ['noir', 'warm', 'matte', 'fade', 'vivid'] as const;
export type LookName = (typeof LOOKS)[number];

/** The adjustments a look is made of, applied in this order. */
export type Grade = {
  /** Replace colour with Rec. 709 luma first. */
  mono: boolean;
  /** 1 keeps colour; 0 is grey; above 1 strengthens it. */
  saturation: number;
  /** Slope around mid-grey (128). */
  contrast: number;
  /** Added after contrast, in levels. */
  brightness: number;
  /** 0 to 1: how far to bend tones toward a smoothstep S-curve. */
  curve: number;
  /** Added to red and taken from blue, in levels. */
  warmth: number;
  /** Output black and white points: lifting black gives the washed "matte" shadows. */
  black: number;
  white: number;
};

export const GRADES: Readonly<Record<LookName, Grade>> = {
  noir: {
    mono: true,
    saturation: 0,
    contrast: 1.25,
    brightness: 0,
    curve: 0.35,
    warmth: 0,
    black: 0,
    white: 255,
  },
  warm: {
    mono: false,
    saturation: 1.1,
    contrast: 1.05,
    brightness: 4,
    curve: 0,
    warmth: 16,
    black: 0,
    white: 255,
  },
  matte: {
    mono: false,
    saturation: 0.85,
    contrast: 0.9,
    brightness: 0,
    curve: 0,
    warmth: 0,
    black: 30,
    white: 240,
  },
  fade: {
    mono: false,
    saturation: 0.6,
    contrast: 0.8,
    brightness: 6,
    curve: 0,
    warmth: 0,
    black: 45,
    white: 235,
  },
  vivid: {
    mono: false,
    saturation: 1.4,
    contrast: 1.15,
    brightness: 0,
    curve: 0.15,
    warmth: 0,
    black: 0,
    white: 255,
  },
};

const clampByte = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : Math.round(value));

/** The tone part of a grade for one channel, as a 256-entry table. */
export function gradeTable(grade: Grade, channelShift: number): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256);
  for (let level = 0; level < 256; level++) {
    let x = (level - 128) * grade.contrast + 128 + grade.brightness + channelShift;
    let t = Math.min(1, Math.max(0, x / 255));
    t += grade.curve * (t * t * (3 - 2 * t) - t);
    x = grade.black + t * (grade.white - grade.black);
    table[level] = clampByte(x);
  }
  return table;
}

/** Applies a grade, mixed with the original by `amount` (0 to 1). In place. */
export function applyGrade(pixels: Pixels, grade: Grade, amount: number): Pixels {
  const mix = clampNumber(amount, 0, 1, 1);
  if (mix === 0) return pixels;
  const red = gradeTable(grade, grade.warmth);
  const green = gradeTable(grade, 0);
  const blue = gradeTable(grade, -grade.warmth);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const y = luma(r, g, b);
    let nr = r;
    let ng = g;
    let nb = b;
    if (grade.mono) {
      nr = ng = nb = y;
    } else if (grade.saturation !== 1) {
      nr = y + (r - y) * grade.saturation;
      ng = y + (g - y) * grade.saturation;
      nb = y + (b - y) * grade.saturation;
    }
    const tr = red[clampByte(nr)]!;
    const tg = green[clampByte(ng)]!;
    const tb = blue[clampByte(nb)]!;
    data[i] = r + (tr - r) * mix;
    data[i + 1] = g + (tg - g) * mix;
    data[i + 2] = b + (tb - b) * mix;
  }
  return pixels;
}

export function applyLook(pixels: Pixels, look: LookName, intensity: number): Pixels {
  return applyGrade(pixels, GRADES[look], intensity / 100);
}

/** `out = 255 × (in / 255)^(1 / gamma)`: above 1 lifts midtones; black and white stay put. */
export function gammaTable(gamma: number): Uint8ClampedArray {
  const g = clampNumber(gamma, 0.01, 100, 1);
  const table = new Uint8ClampedArray(256);
  for (let level = 0; level < 256; level++) table[level] = 255 * Math.pow(level / 255, 1 / g);
  return table;
}

export function applyGamma(pixels: Pixels, gamma: number): Pixels {
  const table = gammaTable(gamma);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = table[data[i]!]!;
    data[i + 1] = table[data[i + 1]!]!;
    data[i + 2] = table[data[i + 2]!]!;
  }
  return pixels;
}

export const GRAY_MIXES = ['rec709', 'rec601', 'average', 'custom'] as const;
export type GrayMix = (typeof GRAY_MIXES)[number];

/** Channel weights for a mix; `custom` takes percentages, which need not add up to 100. */
export function grayWeights(mix: GrayMix, custom: Rgb = [100 / 3, 100 / 3, 100 / 3]): Rgb {
  if (mix === 'rec709') return LUMA_709;
  if (mix === 'rec601') return LUMA_601;
  if (mix === 'average') return [1 / 3, 1 / 3, 1 / 3];
  return [
    clampNumber(custom[0], -200, 200, 0) / 100,
    clampNumber(custom[1], -200, 200, 0) / 100,
    clampNumber(custom[2], -200, 200, 0) / 100,
  ];
}

export function applyGrayscale(pixels: Pixels, weights: Rgb): Pixels {
  const [wr, wg, wb] = weights;
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const y = wr * data[i]! + wg * data[i + 1]! + wb * data[i + 2]!;
    data[i] = data[i + 1] = data[i + 2] = y;
  }
  return pixels;
}

/**
 * Tints toward `color`: the colour is laid over the picture's own luma with an overlay blend, so
 * mid-grey becomes the colour itself while black stays black and white stays white. `strength`
 * (0 to 100) mixes the tint with the original.
 */
export function applyColorize(pixels: Pixels, color: Rgb, strength: number): Pixels {
  const mix = clampNumber(strength, 0, 100, 0) / 100;
  if (mix === 0) return pixels;
  const tables = color.map((c) => {
    const table = new Float32Array(256);
    const tint = c / 255;
    for (let level = 0; level < 256; level++) {
      const y = level / 255;
      table[level] = 255 * (y < 0.5 ? 2 * y * tint : 1 - 2 * (1 - y) * (1 - tint));
    }
    return table;
  }) as [Float32Array, Float32Array, Float32Array];
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const y = Math.round(luma(r, g, b));
    data[i] = r + (tables[0][y]! - r) * mix;
    data[i + 1] = g + (tables[1][y]! - g) * mix;
    data[i + 2] = b + (tables[2][y]! - b) * mix;
  }
  return pixels;
}

/** Maps luma onto a straight gradient from `shadow` (black) to `highlight` (white). */
export function applyDuotone(pixels: Pixels, shadow: Rgb, highlight: Rgb): Pixels {
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const t = luma(data[i]!, data[i + 1]!, data[i + 2]!) / 255;
    data[i] = shadow[0] + (highlight[0] - shadow[0]) * t;
    data[i + 1] = shadow[1] + (highlight[1] - shadow[1]) * t;
    data[i + 2] = shadow[2] + (highlight[2] - shadow[2]) * t;
  }
  return pixels;
}
