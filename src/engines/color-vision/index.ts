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

/** CIE 1931 XYZ to linear sRGB (IEC 61966-2-1), used to locate the 485 nm tritan anchor. */
const XYZ_TO_RGB: Matrix3 = [
  3.2406, -1.5372, -0.4986, -0.9689, 1.8758, 0.0415, 0.0557, -0.204, 1.057,
];

/**
 * Brettel, Viénot & Mollon (1997) two-half-plane model for tritanopia:
 * - Wing 1 (red side): anchored by sRGB red (1, 0, 0) and display white W.
 * - Wing 2 (cyan/blue-green side): anchored by monochromatic 485 nm
 *   (CIE 1931 chromaticity x = 0.06871, y = 0.20072, z = 0.73057) and display white W.
 * Both half-planes hinge continuously along the neutral axis O–W, separated by the plane
 * containing O, W, and the missing S-cone axis: normal N_lms = W × (0, 0, 1) = (Mw, -Lw, 0),
 * folded into linear RGB as N_rgb = RGB_TO_LMS^T · N_lms.
 */
const TRITAN_PLANES = (() => {
  const lms = RGB_TO_LMS;
  const back = invert(lms);
  const white = apply(lms, 1, 1, 1);
  const redAnchor = apply(lms, 1, 0, 0);
  const [r485, g485, b485] = apply(XYZ_TO_RGB, 0.06871, 0.20072, 0.73057);
  const cyanAnchor = apply(lms, r485, g485, b485);
  const redPlane = multiply(back, multiply(projection(2, redAnchor), lms));
  const cyanPlane = multiply(back, multiply(projection(2, cyanAnchor), lms));
  const sepNormal: readonly [number, number, number] = [
    white[1] * lms[0] - white[0] * lms[3],
    white[1] * lms[1] - white[0] * lms[4],
    white[1] * lms[2] - white[0] * lms[5],
  ];
  return { redPlane, cyanPlane, sepNormal };
})();

function dichromat(kind: Deficiency): Matrix3 {
  if (kind === 'achroma') {
    return [...LUMA, ...LUMA, ...LUMA] as unknown as Matrix3;
  }
  if (kind === 'tritan') {
    return TRITAN_PLANES.redPlane;
  }
  const lms = RGB_TO_LMS;
  const back = invert(lms);
  const blue = apply(lms, 0, 0, 1);
  const project = kind === 'protan' ? projection(0, blue) : projection(1, blue);
  return multiply(back, multiply(project, lms));
}

const FULL = new Map<Deficiency, Matrix3>(DEFICIENCIES.map((kind) => [kind, dichromat(kind)]));

function clampSeverity(severity: number): number {
  return Number.isFinite(severity) ? Math.min(1, Math.max(0, severity)) : 1;
}

function mixIdentity(full: Matrix3, t: number): Matrix3 {
  return full.map((value, index) => IDENTITY[index]! * (1 - t) + value * t) as unknown as Matrix3;
}

/**
 * The linear-RGB matrix for a deficiency at a severity from 0 (typical vision)
 * to 1 (the cone is missing). Values outside that range are clamped.
 */
export function simulationMatrix(kind: Deficiency, severity = 1): Matrix3 {
  const t = clampSeverity(severity);
  const full = FULL.get(kind) ?? IDENTITY;
  return mixIdentity(full, t);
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
  const lr = toLinear(color.r);
  const lg = toLinear(color.g);
  const lb = toLinear(color.b);
  if (kind === 'tritan') {
    const t = clampSeverity(severity);
    const [nx, ny, nz] = TRITAN_PLANES.sepNormal;
    const base =
      nx * lr + ny * lg + nz * lb >= 0 ? TRITAN_PLANES.redPlane : TRITAN_PLANES.cyanPlane;
    const m = mixIdentity(base, t);
    const [r, g, b] = apply(m, lr, lg, lb);
    return { r: fromLinear(r), g: fromLinear(g), b: fromLinear(b) };
  }
  const m = simulationMatrix(kind, severity);
  const [r, g, b] = apply(m, lr, lg, lb);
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
  const { decode: dec, encode: enc } = tables();
  if (kind === 'tritan') {
    const t = clampSeverity(severity);
    if (t === 0) return;
    const [a0, a1, a2, a3, a4, a5, a6, a7, a8] = mixIdentity(TRITAN_PLANES.redPlane, t);
    const [b0, b1, b2, b3, b4, b5, b6, b7, b8] = mixIdentity(TRITAN_PLANES.cyanPlane, t);
    const [nx, ny, nz] = TRITAN_PLANES.sepNormal;
    for (let index = 0; index + 3 < data.length; index += 4) {
      const r = dec[data[index]!]!;
      const g = dec[data[index + 1]!]!;
      const b = dec[data[index + 2]!]!;
      if (nx * r + ny * g + nz * b >= 0) {
        data[index] = enc[linearIndex(a0 * r + a1 * g + a2 * b)]!;
        data[index + 1] = enc[linearIndex(a3 * r + a4 * g + a5 * b)]!;
        data[index + 2] = enc[linearIndex(a6 * r + a7 * g + a8 * b)]!;
      } else {
        data[index] = enc[linearIndex(b0 * r + b1 * g + b2 * b)]!;
        data[index + 1] = enc[linearIndex(b3 * r + b4 * g + b5 * b)]!;
        data[index + 2] = enc[linearIndex(b6 * r + b7 * g + b8 * b)]!;
      }
    }
    return;
  }
  const m = simulationMatrix(kind, severity);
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
