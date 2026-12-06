import { readNumber } from '@/engines/decimal-numbers';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Options } from './options';
import { s } from './strings';

/** Sides a, b, c and the angles A, B, C opposite them, in degrees. */
export type Triangle = {
  a: number;
  b: number;
  c: number;
  A: number;
  B: number;
  C: number;
};

export type Method = 'SSS' | 'SAS' | 'SSA' | 'ASA';
export type Solution = { method: Method; triangles: Triangle[] };

const RAD = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * RAD);
const cos = (deg: number) => Math.cos(deg * RAD);

const MIN_LENGTH = 1e-9;
const MAX_LENGTH = 1e12;
/** Angles within this many degrees are treated as equal, and of 90° as right. */
const ANGLE_TOLERANCE = 1e-9;

type Known = { sides: (number | undefined)[]; angles: (number | undefined)[] };

function read(text: string, label: string, isAngle: boolean): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') return undefined;
  const value = readNumber(trimmed);
  if (value === undefined) throw new ToolError(s.notANumber(label));
  if (value <= 0) throw new ToolError(s.positive(label));
  if (isAngle && value >= 180) throw new ToolError(s.angleTooBig(label));
  if (!isAngle && (value < MIN_LENGTH || value > MAX_LENGTH)) throw new ToolError(s.tooLarge);
  return value;
}

export function readKnown(options: Options): Known {
  return {
    sides: [
      read(options.a, s.sideA, false),
      read(options.b, s.sideB, false),
      read(options.c, s.sideC, false),
    ],
    angles: [
      read(options.angleA, s.angleA, true),
      read(options.angleB, s.angleB, true),
      read(options.angleC, s.angleC, true),
    ],
  };
}

/** Puts a triangle solved with its sides relabelled back in the person's order. */
function fromIndexed(sides: number[], angles: number[]): Triangle {
  return {
    a: sides[0] ?? 0,
    b: sides[1] ?? 0,
    c: sides[2] ?? 0,
    A: angles[0] ?? 0,
    B: angles[1] ?? 0,
    C: angles[2] ?? 0,
  };
}

function solveSSS(x: number, y: number, z: number): [number, number, number] {
  // acos of a cosine near 1 loses every digit of a thin angle, so each angle comes from
  // atan2(4 × area, y² + z² − x²) instead, with the area from Kahan's stable form of Heron's
  // formula and the cosine term written as (big − x)(big + x) + small² to avoid cancellation.
  const [p, q, r] = [x, y, z].sort((u, v) => v - u) as [number, number, number];
  const fourArea = Math.sqrt((p + (q + r)) * (r - (p - q)) * (r + (p - q)) * (p + (q - r)));
  const opposite = (side: number, u: number, v: number) => {
    const big = Math.max(u, v);
    const small = Math.min(u, v);
    return Math.atan2(fourArea, (big - side) * (big + side) + small * small) / RAD;
  };
  const angles: [number, number, number] = [
    opposite(x, y, z),
    opposite(y, x, z),
    opposite(z, x, y),
  ];
  // The angle opposite the longest side takes the rest, so the three add up to 180°.
  const i = [x, y, z].indexOf(p);
  angles[i] = 180 - angles.reduce((sum, angle, j) => (j === i ? sum : sum + angle), 0);
  return angles;
}

function sss(sides: number[]): Triangle {
  const [a = 0, b = 0, c = 0] = sides;
  const longest = Math.max(a, b, c);
  // Relative tolerance: a degenerate (flat) triangle is not a triangle.
  if (longest >= (a + b + c - longest) * (1 - 1e-12)) throw new ToolError(s.inequality);
  return fromIndexed(sides, solveSSS(a, b, c));
}

/**
 * Solves from three of the six values. Throws ToolError for combinations that are not
 * enough, that contradict each other, or that no triangle satisfies.
 */
export function solveTriangle(options: Options): Solution {
  const { sides, angles } = readKnown(options);
  const sideCount = sides.filter((v) => v !== undefined).length;
  const angleCount = angles.filter((v) => v !== undefined).length;
  if (sideCount === 0 && angleCount === 3) throw new ToolError(s.needSide);
  if (sideCount + angleCount !== 3 || sideCount === 0) throw new ToolError(s.needThree);
  const angleSum = angles.reduce<number>((sum, v) => sum + (v ?? 0), 0);
  if (angleSum >= 180 - ANGLE_TOLERANCE) throw new ToolError(s.angleSum);

  if (sideCount === 3) return { method: 'SSS', triangles: [sss(sides as number[])] };

  if (sideCount === 1) {
    // One side and two angles: the third angle, then the law of sines.
    const full = angles.map((v) => v ?? 180 - angleSum);
    const i = sides.findIndex((v) => v !== undefined);
    const ratio = (sides[i] ?? 0) / sin(full[i] ?? 0);
    const solved = full.map((angle, j) => (j === i ? (sides[i] ?? 0) : ratio * sin(angle)));
    return { method: 'ASA', triangles: [fromIndexed(solved, full)] };
  }

  // Two sides and one angle.
  const missing = sides.findIndex((v) => v === undefined);
  const k = angles.findIndex((v) => v !== undefined);
  const given = angles[k] ?? 0;
  if (k === missing) {
    // The angle lies between the two known sides.
    // Law of cosines with 1 − cos θ written as 2 sin²(θ/2), so that neither a thin angle nor
    // one close to 180° loses its digits to cancellation. The given angle is kept as typed.
    const [i, j] = [0, 1, 2].filter((n) => n !== k) as [number, number];
    const p = sides[i] ?? 0;
    const q = sides[j] ?? 0;
    const halfSine = sin(given / 2);
    const third = Math.sqrt((p - q) ** 2 + 4 * p * q * halfSine * halfSine);
    if (!(third >= MIN_LENGTH && third <= MAX_LENGTH)) throw new ToolError(s.tooLarge);
    // The angle opposite the shorter known side is acute: atan2 finds it accurately, and the
    // other takes the rest so the three add up to 180°.
    const [short, long] = p <= q ? [i, j] : [j, i];
    const x = sides[short] ?? 0;
    const y = sides[long] ?? 0;
    const full = [0, 0, 0];
    full[k] = given;
    full[short] = Math.atan2(x * sin(given), y - x + 2 * x * halfSine * halfSine) / RAD;
    full[long] = 180 - given - (full[short] ?? 0);
    return {
      method: 'SAS',
      triangles: [
        fromIndexed(
          sides.map((v) => v ?? third),
          full,
        ),
      ],
    };
  }

  // The angle is opposite side k; side j is the other known one.
  const opposite = sides[k] ?? 0;
  const j = [0, 1, 2].find((n) => n !== k && n !== missing) ?? 0;
  const other = sides[j] ?? 0;
  const raw = (other * sin(given)) / opposite;
  if (raw > 1 + 1e-12) throw new ToolError(s.noSolution);
  // asin is so steep near 1 that rounding noise there would split one right triangle in two.
  const sinJ = raw > 1 - 1e-12 ? 1 : raw;
  const first = Math.asin(sinJ) / RAD;
  const candidates = [first];
  const second = 180 - first;
  if (Math.abs(second - first) > ANGLE_TOLERANCE) candidates.push(second);
  const triangles: Triangle[] = [];
  for (const angleJ of candidates) {
    const angleMissing = 180 - given - angleJ;
    if (angleMissing <= ANGLE_TOLERANCE) continue;
    const ratio = opposite / sin(given);
    const full = [0, 0, 0];
    const fullSides = [0, 0, 0];
    full[k] = given;
    full[j] = angleJ;
    full[missing] = angleMissing;
    fullSides[k] = opposite;
    fullSides[j] = other;
    fullSides[missing] = ratio * sin(angleMissing);
    triangles.push(fromIndexed(fullSides, full));
  }
  if (triangles.length === 0) throw new ToolError(s.noSolution);
  return { method: 'SSA', triangles };
}

export type Measures = {
  area: number;
  perimeter: number;
  heights: [number, number, number];
  medians: [number, number, number];
  inradius: number;
  circumradius: number;
};

export function measures(t: Triangle): Measures {
  const area = 0.5 * t.b * t.c * sin(t.A);
  const perimeter = t.a + t.b + t.c;
  const median = (x: number, y: number, z: number) =>
    0.5 * Math.sqrt(Math.max(0, 2 * y * y + 2 * z * z - x * x));
  return {
    area,
    perimeter,
    heights: [(2 * area) / t.a, (2 * area) / t.b, (2 * area) / t.c],
    medians: [median(t.a, t.b, t.c), median(t.b, t.a, t.c), median(t.c, t.a, t.b)],
    inradius: area / (perimeter / 2),
    circumradius: t.a / (2 * sin(t.A)),
  };
}

export type Kind = {
  sides: 'equilateral' | 'isosceles' | 'scalene';
  angles: 'acute' | 'right' | 'obtuse';
};

export function classify(t: Triangle): Kind {
  const same = (x: number, y: number) => Math.abs(x - y) <= ANGLE_TOLERANCE * 1e3;
  const equalPairs = [same(t.A, t.B), same(t.B, t.C), same(t.A, t.C)].filter(Boolean).length;
  const sides = equalPairs === 3 ? 'equilateral' : equalPairs >= 1 ? 'isosceles' : 'scalene';
  const largest = Math.max(t.A, t.B, t.C);
  const angles =
    Math.abs(largest - 90) <= ANGLE_TOLERANCE * 1e3 ? 'right' : largest > 90 ? 'obtuse' : 'acute';
  return { sides, angles };
}

export function describeKind(t: Triangle): string {
  const kind = classify(t);
  return s.kind(s[kind.sides], s[kind.angles]);
}

function triangleSections(t: Triangle, decimals: number, title?: string): ReadoutSection[] {
  const n = (value: number) => formatNumber(value, decimals);
  const m = measures(t);
  return [
    {
      kind: 'table',
      ...(title ? { title } : {}),
      columns: [s.columnSide, s.columnLength, s.columnAngle, s.columnRadians],
      rows: [
        [s.edgeA, n(t.a), s.degrees(n(t.A)), n(t.A * RAD)],
        [s.edgeB, n(t.b), s.degrees(n(t.B)), n(t.B * RAD)],
        [s.edgeC, n(t.c), s.degrees(n(t.C)), n(t.C * RAD)],
      ],
      numeric: [1, 2, 3],
    },
    {
      kind: 'stats',
      stats: [
        { label: s.area, value: n(m.area) },
        { label: s.perimeter, value: n(m.perimeter) },
        { label: s.shape, value: describeKind(t) },
      ],
    },
    {
      kind: 'rows',
      title: s.measures,
      rows: [
        { label: s.heightTo(s.edgeA), value: n(m.heights[0]) },
        { label: s.heightTo(s.edgeB), value: n(m.heights[1]) },
        { label: s.heightTo(s.edgeC), value: n(m.heights[2]) },
        { label: s.medianTo(s.edgeA), value: n(m.medians[0]) },
        { label: s.medianTo(s.edgeB), value: n(m.medians[1]) },
        { label: s.medianTo(s.edgeC), value: n(m.medians[2]) },
        { label: s.inradius, value: n(m.inradius) },
        { label: s.circumradius, value: n(m.circumradius) },
      ],
    },
  ];
}

const METHOD: Record<Method, string> = {
  SSS: s.methodSSS,
  SAS: s.methodSAS,
  SSA: s.methodSSA,
  ASA: s.methodASA,
};

function decimalsOf(options: Options): number {
  const d = Number.isFinite(options.decimals) ? Math.round(options.decimals) : 3;
  return Math.min(10, Math.max(0, d));
}

export function triangleReadout(options: Options): Readout {
  const solution = solveTriangle(options);
  const decimals = decimalsOf(options);
  const [first] = solution.triangles;
  const two = solution.triangles.length > 1;
  return {
    summary: two
      ? { tone: 'info', text: s.twoSolutions }
      : { tone: 'ok', text: s.oneSolution(first ? describeKind(first) : '') },
    sections: [
      ...solution.triangles.flatMap((t, index) =>
        triangleSections(t, decimals, two ? s.triangleN(index + 1) : undefined),
      ),
      { kind: 'note', tone: 'info', text: METHOD[solution.method] },
    ],
  };
}

export type Drawing = {
  points: { A: [number, number]; B: [number, number]; C: [number, number] };
  width: number;
  height: number;
};

/**
 * Vertex positions scaled into a box `size` wide, y pointing down as in SVG: A at the
 * bottom left, B at the bottom right along side c, and C above them.
 */
export function layout(t: Triangle, size = 240, pad = 24): Drawing {
  const raw = {
    A: [0, 0] as [number, number],
    B: [t.c, 0] as [number, number],
    C: [t.b * cos(t.A), t.b * sin(t.A)] as [number, number],
  };
  const xs = [raw.A[0], raw.B[0], raw.C[0]];
  const ys = [raw.A[1], raw.B[1], raw.C[1]];
  const minX = Math.min(...xs);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys);
  const scale = (size - 2 * pad) / Math.max(spanX, spanY);
  const height = spanY * scale + 2 * pad;
  const place = ([x, y]: [number, number]): [number, number] => [
    (x - minX) * scale + pad,
    height - pad - y * scale,
  ];
  return {
    points: { A: place(raw.A), B: place(raw.B), C: place(raw.C) },
    width: spanX * scale + 2 * pad,
    height,
  };
}

/** The triangles to draw for the current values, or none when they do not solve. */
export function drawable(options: Options): { triangles: Triangle[]; decimals: number } {
  try {
    return { triangles: solveTriangle(options).triangles, decimals: decimalsOf(options) };
  } catch {
    return { triangles: [], decimals: 0 };
  }
}
