/**
 * Paper sizes: converts PDF points to millimetres and inches, names the
 * standard sheet a page matches (or comes closest to), and says which way up
 * it is. Pure and synchronous. Used by the PDF page counter and the page
 * dimensions inspector.
 *
 * A PDF point is 1/72 inch. Sizes are compared on their short and long sides,
 * so a landscape A4 page is still A4.
 */

export const POINTS_PER_INCH = 72;
export const MM_PER_INCH = 25.4;

/** How far, in millimetres, either side may be off and still count as the size. */
export const MATCH_TOLERANCE_MM = 2;

export type PaperFamily = 'iso-a' | 'iso-b' | 'iso-c' | 'envelope' | 'jis-b' | 'us' | 'slide';

export type PaperSize = {
  /** Stable id: `a4`, `letter`, `jis-b5`. */
  id: string;
  /** Display name, the same in every language: `A4`, `Letter`, `JIS B5`. */
  name: string;
  family: PaperFamily;
  /** Short side, in millimetres. */
  shortMm: number;
  /** Long side, in millimetres. */
  longMm: number;
};

const inch = (value: number) => value * MM_PER_INCH;

function iso(prefix: 'A' | 'B' | 'C', family: PaperFamily, sides: readonly number[]): PaperSize[] {
  const sizes: PaperSize[] = [];
  for (let index = 0; index + 1 < sides.length; index += 1) {
    const longMm = sides[index] as number;
    const shortMm = sides[index + 1] as number;
    sizes.push({
      id: `${prefix.toLowerCase()}${index}`,
      name: `${prefix}${index}`,
      family,
      shortMm,
      longMm,
    });
  }
  return sizes;
}

// ISO 216 and 269: each size's short side is the next size's long side, so
// each series is one chain of sides from size 0 down to size 10.
const A_SIDES = [1189, 841, 594, 420, 297, 210, 148, 105, 74, 52, 37, 26];
const B_SIDES = [1414, 1000, 707, 500, 353, 250, 176, 125, 88, 62, 44, 31];
const C_SIDES = [1297, 917, 648, 458, 324, 229, 162, 114, 81, 57, 40, 28];

/** Every size this engine knows, most common families first. */
export const PAPER_SIZES: readonly PaperSize[] = [
  ...iso('A', 'iso-a', A_SIDES),
  { id: 'letter', name: 'Letter', family: 'us', shortMm: inch(8.5), longMm: inch(11) },
  { id: 'legal', name: 'Legal', family: 'us', shortMm: inch(8.5), longMm: inch(14) },
  { id: 'tabloid', name: 'Tabloid', family: 'us', shortMm: inch(11), longMm: inch(17) },
  { id: 'executive', name: 'Executive', family: 'us', shortMm: inch(7.25), longMm: inch(10.5) },
  { id: 'half-letter', name: 'Half Letter', family: 'us', shortMm: inch(5.5), longMm: inch(8.5) },
  { id: 'ansi-c', name: 'ANSI C', family: 'us', shortMm: inch(17), longMm: inch(22) },
  { id: 'ansi-d', name: 'ANSI D', family: 'us', shortMm: inch(22), longMm: inch(34) },
  { id: 'ansi-e', name: 'ANSI E', family: 'us', shortMm: inch(34), longMm: inch(44) },
  ...iso('B', 'iso-b', B_SIDES),
  ...iso('C', 'iso-c', C_SIDES),
  { id: 'dl', name: 'DL', family: 'envelope', shortMm: 110, longMm: 220 },
  { id: 'jis-b4', name: 'JIS B4', family: 'jis-b', shortMm: 257, longMm: 364 },
  { id: 'jis-b5', name: 'JIS B5', family: 'jis-b', shortMm: 182, longMm: 257 },
  { id: 'jis-b6', name: 'JIS B6', family: 'jis-b', shortMm: 128, longMm: 182 },
  // Presentation software exports slides at these sizes.
  { id: 'slide-16-9', name: '16:9', family: 'slide', shortMm: inch(7.5), longMm: inch(40 / 3) },
  { id: 'slide-4-3', name: '4:3', family: 'slide', shortMm: inch(7.5), longMm: inch(10) },
];

export function pointsToMm(points: number): number {
  return (points / POINTS_PER_INCH) * MM_PER_INCH;
}

export function pointsToInches(points: number): number {
  return points / POINTS_PER_INCH;
}

export type Orientation = 'portrait' | 'landscape' | 'square';

/** Sides within half a point of each other are square. */
export function orientationOf(width: number, height: number): Orientation {
  const w = Math.abs(width);
  const h = Math.abs(height);
  if (Math.abs(w - h) < 0.5) return 'square';
  return h > w ? 'portrait' : 'landscape';
}

export type PaperMatch = {
  /** The closest known size. Null only for a page with no area. */
  size: PaperSize | null;
  /** True when both sides are within MATCH_TOLERANCE_MM of `size`. */
  exact: boolean;
  /** The larger of the two side differences, in millimetres. */
  offByMm: number;
};

/**
 * The standard sheet a page of `width` × `height` points is, or comes closest
 * to. Closeness is the larger of the two side differences, so a page has to
 * be near on both sides to be called by a name.
 */
export function matchPaper(width: number, height: number): PaperMatch {
  const a = pointsToMm(Math.abs(width));
  const b = pointsToMm(Math.abs(height));
  if (!(a > 0) || !(b > 0) || !Number.isFinite(a) || !Number.isFinite(b)) {
    return { size: null, exact: false, offByMm: Number.POSITIVE_INFINITY };
  }
  const shortSide = Math.min(a, b);
  const longSide = Math.max(a, b);
  let best: PaperSize | null = null;
  let bestOff = Number.POSITIVE_INFINITY;
  for (const size of PAPER_SIZES) {
    const off = Math.max(Math.abs(size.shortMm - shortSide), Math.abs(size.longMm - longSide));
    // Strictly less: the earlier, more common size wins a tie.
    if (off < bestOff) {
      best = size;
      bestOff = off;
    }
  }
  return { size: best, exact: bestOff <= MATCH_TOLERANCE_MM, offByMm: bestOff };
}

/** Rounds for display without trailing noise: 595.2756 -> 595.28, 72 -> 72. */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}
