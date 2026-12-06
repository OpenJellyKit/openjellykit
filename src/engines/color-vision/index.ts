/**
 * Color-vision engine: how sRGB colors look with a color vision deficiency.
 *
 * Dichromacy (protanopia, deuteranopia, tritanopia) follows Viénot, Brettel and
 * Mollon (1999): the color is taken to LMS cone space, the missing cone's
 * response is rebuilt from the other two on the plane that keeps white and one
 * anchor color unchanged, and the result is taken back to linear sRGB. The
 * protan and deutan plane keeps blue (and so yellow); the tritan plane keeps
 * red (and so cyan). Anomalous trichromacy is approximated by mixing the
 * identity with the dichromat matrix by severity. Achromatopsia is shown as
 * relative luminance.
 *
 * Used by the color blindness simulator (palettes and images). Pure and
 * framework-free: images are handled as RGBA bytes.
 */

export type Deficiency = 'protan' | 'deutan' | 'tritan' | 'achroma';

/** A 3 × 3 matrix in row-major order, acting on linear-light RGB. */
export type Matrix3 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type Rgb = { r: number; g: number; b: number };

export const DEFICIENCIES: readonly Deficiency[] = ['protan', 'deutan', 'tritan', 'achroma'];

/** Linear sRGB to LMS, as given by Viénot, Brettel and Mollon (1999). */
const RGB_TO_LMS: Matrix3 = [
  17.8824, 43.5161, 4.11935, 3.45565, 27.1554, 3.86714, 0.0299566, 0.184309, 1.46709,
];

const IDENTITY: Matrix3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** BT.709 luminance weights, the ones sRGB is defined with. */
const LUMA: readonly [number, number, number] = [0.2126, 0.7152, 0.0722];

function multiply(a: Matrix3, b: Matrix3): Matrix3 {
  const out: number[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      out.push(
        a[row * 3]! * b[col]! + a[row * 3 + 1]! * b[3 + col]! + a[row * 3 + 2]! * b[6 + col]!,
      );
    }
  }
  return out as unknown as Matrix3;
}

function invert(m: Matrix3): Matrix3 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    A / det,
    -(b * i - c * h) / det,
    (b * f - c * e) / det,
    B / det,
    (a * i - c * g) / det,
    -(a * f - c * d) / det,
    C / det,
    -(a * h - b * g) / det,
    (a * e - b * d) / det,
  ];
}

function apply(m: Matrix3, x: number, y: number, z: number): [number, number, number] {
  return [
    m[0] * x + m[1] * y + m[2] * z,
    m[3] * x + m[4] * y + m[5] * z,
    m[6] * x + m[7] * y + m[8] * z,
  ];
}

/**
 * The LMS projection for a dichromat: the missing cone (index `lost`) becomes
 * a mix of the other two chosen so that white and `anchor` stay where they are.
 */
function projection(lost: 0 | 1 | 2, anchor: [number, number, number]): Matrix3 {
  const white = apply(RGB_TO_LMS, 1, 1, 1);
  const kept = ([0, 1, 2] as const).filter((index) => index !== lost) as [number, number];
  const [p, q] = kept;
  // Solve a·W[p] + b·W[q] = W[lost] and a·A[p] + b·A[q] = A[lost].
  const det = white[p]! * anchor[q]! - white[q]! * anchor[p]!;
  const a = (white[lost]! * anchor[q]! - white[q]! * anchor[lost]!) / det;
  const b = (white[p]! * anchor[lost]! - white[lost]! * anchor[p]!) / det;
  const rows = [...IDENTITY];
  rows[lost * 3 + lost] = 0;
  rows[lost * 3 + p] = a;
  rows[lost * 3 + q] = b;
  return rows as unknown as Matrix3;
}

function dichromat(kind: Deficiency): Matrix3 {
  if (kind === 'achroma') {
    return [...LUMA, ...LUMA, ...LUMA] as unknown as Matrix3;
  }
  const lms = RGB_TO_LMS;
  const back = invert(lms);
  const blue = apply(lms, 0, 0, 1);
  const red = apply(lms, 1, 0, 0);
  const project =
    kind === 'protan'
      ? projection(0, blue)
      : kind === 'deutan'
        ? projection(1, blue)
        : projection(2, red);
  return multiply(back, multiply(project, lms));
}

const FULL = new Map<Deficiency, Matrix3>(DEFICIENCIES.map((kind) => [kind, dichromat(kind)]));

/**
 * The linear-RGB matrix for a deficiency at a severity from 0 (typical vision)
 * to 1 (the cone is missing). Values outside that range are clamped.
 */
export function simulationMatrix(kind: Deficiency, severity = 1): Matrix3 {
  const t = Number.isFinite(severity) ? Math.min(1, Math.max(0, severity)) : 1;
  const full = FULL.get(kind) ?? IDENTITY;
  return full.map((value, index) => IDENTITY[index]! * (1 - t) + value * t) as unknown as Matrix3;
}

/** sRGB transfer function, channel 0..1 to linear 0..1. */
export function toLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** Inverse sRGB transfer function, linear 0..1 to channel 0..1, clamped. */
export function fromLinear(value: number): number {
  const v = Math.min(1, Math.max(0, value));
  return v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/** Simulates one sRGB color (channels 0..1). The result is clamped to sRGB. */
export function simulateRgb(color: Rgb, kind: Deficiency, severity = 1): Rgb {
  const m = simulationMatrix(kind, severity);
  const [r, g, b] = apply(m, toLinear(color.r), toLinear(color.g), toLinear(color.b));
  return { r: fromLinear(r), g: fromLinear(g), b: fromLinear(b) };
}

let decode: Float32Array | null = null;
let encode: Uint8Array | null = null;
const ENCODE_STEPS = 65535;

function tables(): { decode: Float32Array; encode: Uint8Array } {
  if (!decode || !encode) {
    decode = new Float32Array(256);
    for (let index = 0; index < 256; index += 1) decode[index] = toLinear(index / 255);
    encode = new Uint8Array(ENCODE_STEPS + 1);
    for (let index = 0; index <= ENCODE_STEPS; index += 1) {
      encode[index] = Math.round(fromLinear(index / ENCODE_STEPS) * 255);
    }
  }
  return { decode, encode };
}

/**
 * Simulates RGBA pixels in place (alpha untouched), as `ImageData.data` holds
 * them. Uses lookup tables, so a 2048 × 2048 image takes tens of milliseconds.
 */
export function simulatePixels(data: Uint8ClampedArray, kind: Deficiency, severity = 1): void {
  const m = simulationMatrix(kind, severity);
  const { decode: dec, encode: enc } = tables();
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = m;
  for (let index = 0; index + 3 < data.length; index += 4) {
    const r = dec[data[index]!]!;
    const g = dec[data[index + 1]!]!;
    const b = dec[data[index + 2]!]!;
    data[index] = enc[linearIndex(m0 * r + m1 * g + m2 * b)]!;
    data[index + 1] = enc[linearIndex(m3 * r + m4 * g + m5 * b)]!;
    data[index + 2] = enc[linearIndex(m6 * r + m7 * g + m8 * b)]!;
  }
}

function linearIndex(value: number): number {
  if (!(value > 0)) return 0;
  if (value >= 1) return ENCODE_STEPS;
  return Math.round(value * ENCODE_STEPS);
}
