import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

const SQRT_2PI = Math.sqrt(2 * Math.PI);

/** Density of the standard normal distribution. */
export function standardPdf(z: number): number {
  return Math.exp(-0.5 * z * z) / SQRT_2PI;
}

/**
 * Standard normal CDF, Φ(z), by Hart's double-precision rational approximation
 * (as set out by West, 2005). It computes the smaller tail directly, so values
 * far out in either tail keep their relative precision instead of being lost
 * in 1 − something close to 1.
 */
export function standardCdf(z: number): number {
  if (Number.isNaN(z)) return Number.NaN;
  const a = Math.abs(z);
  let tail: number;
  if (a > 37) {
    tail = 0;
  } else {
    const e = Math.exp(-0.5 * a * a);
    if (a >= 3) {
      tail = millsTail(a, e);
    } else {
      let num = 3.52624965998911e-2 * a + 0.700383064443688;
      num = num * a + 6.37396220353165;
      num = num * a + 33.912866078383;
      num = num * a + 112.079291497871;
      num = num * a + 221.213596169931;
      num = num * a + 220.206867912376;
      let den = 8.83883476483184e-2 * a + 1.75566716318264;
      den = den * a + 16.064177579207;
      den = den * a + 86.7807322029461;
      den = den * a + 296.564248779674;
      den = den * a + 637.333633378831;
      den = den * a + 793.826512519948;
      den = den * a + 440.413735824752;
      tail = (e * num) / den;
    }
  }
  return z > 0 ? 1 - tail : tail;
}

const MILLS_TERMS = 400;

/**
 * Upper tail Q(a) = φ(a) / (a + 1/(a + 2/(a + 3/(a + …)))), Laplace's continued
 * fraction, evaluated from the back. From a = 3 outward it converges to full
 * relative precision well within the terms used, where the rational
 * approximation keeps only its absolute precision.
 */
function millsTail(a: number, e: number): number {
  let cf = a;
  for (let k = MILLS_TERMS; k >= 1; k--) cf = a + k / cf;
  return e / cf / SQRT_2PI;
}

/** P(Z ≥ z), computed without cancellation for large z. */
export function standardUpper(z: number): number {
  return standardCdf(-z);
}

const ACKLAM_A = [
  -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2,
  -3.066479806614716e1, 2.506628277459239,
] as const;
const ACKLAM_B = [
  -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1,
  -1.328068155288572e1,
] as const;
const ACKLAM_C = [
  -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734,
  4.374664141464968, 2.938163982698783,
] as const;
const ACKLAM_D = [
  7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416,
] as const;

function poly(coefficients: readonly number[], x: number): number {
  return coefficients.reduce((acc, c) => acc * x + c, 0);
}

/**
 * Inverse of Φ: the z with Φ(z) = p, for 0 < p < 1. Acklam's rational
 * approximation (relative error about 1e-9), then one Halley step against the
 * accurate CDF above, which brings it to full double precision.
 */
export function standardQuantile(p: number): number {
  if (!(p > 0 && p < 1)) {
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    return Number.NaN;
  }
  const low = 0.02425;
  let z: number;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    z = poly(ACKLAM_C, q) / (poly(ACKLAM_D, q) * q + 1);
  } else if (p <= 1 - low) {
    const q = p - 0.5;
    const r = q * q;
    z = (poly(ACKLAM_A, r) * q) / (poly(ACKLAM_B, r) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log1p(-p));
    z = -poly(ACKLAM_C, q) / (poly(ACKLAM_D, q) * q + 1);
  }
  // Refine in the tail that holds p, so the error is measured relative to p.
  const error = p < 0.5 ? standardCdf(z) - p : 1 - p - standardUpper(z);
  const u = error * SQRT_2PI * Math.exp(0.5 * z * z);
  z = z - u / (1 + 0.5 * z * u);
  return z;
}

export type Region = { from: number; to: number };

export type Result = {
  find: Inputs['find'];
  /** The probability asked for. */
  probability: number;
  /** Its complement, computed directly so a tiny value keeps its digits. */
  complement: number;
  /** The z-scores involved: one, or two for a range. */
  z: number[];
  /** The values of x involved, in the person's units. */
  values: number[];
  /** The shaded part of the real line (endpoints may be infinite). */
  regions: Region[];
};

function check(inputs: Inputs): void {
  const { mean, sd } = inputs;
  if (!Number.isFinite(mean)) throw new ToolError(s.needMean);
  if (!Number.isFinite(sd)) throw new ToolError(s.needSd);
  if (!(sd > 0)) throw new ToolError(s.sdPositive);
}

/** Works out the probability or the value the form asks for. */
export function solve(inputs: Inputs): Result {
  check(inputs);
  const { mean, sd, find } = inputs;
  const toZ = (x: number) => (x - mean) / sd;

  if (find === 'below' || find === 'above') {
    if (!Number.isFinite(inputs.x)) throw new ToolError(s.needX);
    const z = toZ(inputs.x);
    const below = standardCdf(z);
    const above = standardUpper(z);
    return find === 'below'
      ? {
          find,
          probability: below,
          complement: above,
          z: [z],
          values: [inputs.x],
          regions: [{ from: -Infinity, to: inputs.x }],
        }
      : {
          find,
          probability: above,
          complement: below,
          z: [z],
          values: [inputs.x],
          regions: [{ from: inputs.x, to: Infinity }],
        };
  }

  if (find === 'between' || find === 'outside') {
    const { lower, upper } = inputs;
    if (!Number.isFinite(lower) || !Number.isFinite(upper)) throw new ToolError(s.needBounds);
    if (lower > upper) throw new ToolError(s.boundsOrder);
    const za = toZ(lower);
    const zb = toZ(upper);
    // Each tail on its own side keeps precision when the range is far out.
    const left = standardCdf(za);
    const right = standardUpper(zb);
    const outside = Math.min(1, left + right);
    // Between, from whichever tails are smaller, so a narrow range far out stays exact.
    const inside =
      zb <= 0
        ? Math.max(0, standardCdf(zb) - left)
        : za >= 0
          ? Math.max(0, standardUpper(za) - right)
          : Math.max(0, 1 - outside);
    return find === 'between'
      ? {
          find,
          probability: inside,
          complement: outside,
          z: [za, zb],
          values: [lower, upper],
          regions: [{ from: lower, to: upper }],
        }
      : {
          find,
          probability: outside,
          complement: inside,
          z: [za, zb],
          values: [lower, upper],
          regions: [
            { from: -Infinity, to: lower },
            { from: upper, to: Infinity },
          ],
        };
  }

  const { percent } = inputs;
  if (!Number.isFinite(percent)) throw new ToolError(s.needPercent);
  if (!(percent > 0 && percent < 100)) throw new ToolError(s.percentRange);
  const p = percent / 100;
  const z = standardQuantile(p);
  const x = mean + z * sd;
  return {
    find,
    probability: p,
    complement: 1 - p,
    z: [z],
    values: [x],
    regions: [{ from: -Infinity, to: x }],
  };
}

/** A probability as people read it: six decimals, or significant digits when tiny. */
export function formatProbability(p: number): string {
  if (!Number.isFinite(p)) return '–';
  if (p === 0) return '0';
  if (p === 1) return '1';
  if (p < 1e-4) return tiny(p);
  if (1 - p < 1e-4) return s.oneMinus(tiny(1 - p));
  return formatNumber(p, 6);
}

function tiny(p: number): string {
  const [mantissa = '0', exponent = '0'] = p.toExponential(4).split('e');
  return s.scientific(mantissa, String(Number(exponent)));
}

export function formatPercent(p: number): string {
  if (p > 0 && p < 1e-6) return s.percentTiny;
  if (p < 1 && p > 1 - 1e-6) return s.percentNearlyAll;
  return s.percentValue(formatNumber(p * 100, 4));
}

function formatValue(x: number): string {
  return formatNumber(x, 6);
}

function zRow(label: string, z: number): ReadoutRow {
  return { label, value: formatNumber(z, 4), mono: true };
}

export function calculate(inputs: Inputs): Readout {
  const result = solve(inputs);
  const { mean, sd } = inputs;
  const p = formatProbability(result.probability);
  const q = formatProbability(result.complement);
  const meanText = formatValue(mean);
  const sdText = formatValue(sd);

  if (result.find === 'value') {
    const [z = 0] = result.z;
    const [x = 0] = result.values;
    const half = standardQuantile(0.5 + result.probability / 2);
    const top = mean + standardQuantile(result.complement) * sd;
    return {
      summary: {
        tone: 'ok',
        text: s.valueSummary(formatPercent(result.probability), formatValue(x)),
      },
      sections: [
        {
          kind: 'stats',
          stats: [
            { label: s.valueAt, value: formatValue(x) },
            { label: s.zScore, value: formatNumber(z, 4) },
          ],
        },
        {
          kind: 'rows',
          title: s.details,
          rows: [
            { label: s.belowShare, value: formatPercent(result.probability), mono: true },
            { label: s.aboveShare, value: formatPercent(result.complement), mono: true },
            {
              label: s.topCut(formatPercent(result.probability)),
              value: formatValue(top),
              mono: true,
            },
            {
              label: s.middle(formatPercent(result.probability)),
              value: s.range(formatValue(mean - half * sd), formatValue(mean + half * sd)),
              mono: true,
            },
            {
              label: s.formula,
              value: s.valueFormula(meanText, formatNumber(z, 4), sdText),
              mono: true,
            },
          ],
        },
      ],
    };
  }

  const zRows =
    result.z.length === 1
      ? [zRow(s.zScore, result.z[0] ?? 0)]
      : [zRow(s.zLower, result.z[0] ?? 0), zRow(s.zUpper, result.z[1] ?? 0)];
  const [a = 0, b = 0] = result.values;
  const question =
    result.find === 'below'
      ? s.qBelow(formatValue(a))
      : result.find === 'above'
        ? s.qAbove(formatValue(a))
        : result.find === 'between'
          ? s.qBetween(formatValue(a), formatValue(b))
          : s.qOutside(formatValue(a), formatValue(b));
  const complementLabel =
    result.find === 'below'
      ? s.qAbove(formatValue(a))
      : result.find === 'above'
        ? s.qBelow(formatValue(a))
        : result.find === 'between'
          ? s.qOutside(formatValue(a), formatValue(b))
          : s.qBetween(formatValue(a), formatValue(b));

  const rows: ReadoutRow[] = [{ label: complementLabel, value: q, mono: true }, ...zRows];
  if (result.find === 'below' || result.find === 'above') {
    rows.push({
      label: s.percentile,
      value: formatPercent(standardCdf(result.z[0] ?? 0)),
      mono: true,
      hint: s.percentileHint,
    });
    rows.push({
      label: s.density,
      value: formatNumber(standardPdf(result.z[0] ?? 0) / sd, 8),
      mono: true,
    });
  }
  rows.push({
    label: s.formula,
    value:
      result.values.length === 1
        ? s.zFormula(formatValue(a), meanText, sdText)
        : s.zFormulaPair(formatValue(a), formatValue(b), meanText, sdText),
    mono: true,
  });

  return {
    summary: {
      tone: 'ok',
      text: s.probabilitySummary(question, p, formatPercent(result.probability)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [{ label: question, value: p, hint: formatPercent(result.probability) }],
      },
      { kind: 'rows', title: s.details, rows },
      { kind: 'note', tone: 'info', text: s.continuousNote },
    ],
  };
}

export type Curve = {
  width: number;
  height: number;
  baseline: number;
  /** SVG path data for the bell curve. */
  line: string;
  /** SVG path data for each shaded region, closed down to the baseline. */
  shaded: string[];
  /** Tick positions along the axis, with the value of x there. */
  ticks: { at: number; label: string }[];
  /** The marked values of x, as positions. */
  marks: number[];
};

const WIDTH = 600;
const HEIGHT = 220;
const TOP = 12;
const BASE = 188;
const STEPS = 160;

/** The bell curve, its shaded area and its axis, in a 600 × 220 drawing. */
export function curveGeometry(inputs: Inputs): Curve {
  const result = solve(inputs);
  const { mean, sd } = inputs;
  const reach = Math.min(8, Math.max(4, ...result.z.map((z) => Math.abs(z) + 0.5)));
  const lo = -reach;
  const hi = reach;
  const px = (z: number) => ((z - lo) / (hi - lo)) * WIDTH;
  const py = (z: number) => BASE - (standardPdf(z) / standardPdf(0)) * (BASE - TOP);
  const round = (n: number) => Math.round(n * 100) / 100;

  const trace = (from: number, to: number): string[] => {
    const points: string[] = [];
    const n = Math.max(2, Math.ceil(((to - from) / (hi - lo)) * STEPS));
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n;
      points.push(`${round(px(z))},${round(py(z))}`);
    }
    return points;
  };

  const line = `M${trace(lo, hi).join('L')}`;
  const shaded: string[] = [];
  for (const region of result.regions) {
    const from = Math.max(lo, (region.from - mean) / sd);
    const to = Math.min(hi, (region.to - mean) / sd);
    if (!(to > from)) continue;
    shaded.push(
      `M${round(px(from))},${BASE}L${trace(from, to).join('L')}L${round(px(to))},${BASE}Z`,
    );
  }
  const ticks: Curve['ticks'] = [];
  for (let k = -Math.floor(reach); k <= Math.floor(reach); k++) {
    // Seven labels fit at phone width; more would overlap.
    if (Math.abs(k) > 3) continue;
    ticks.push({ at: round(px(k)), label: formatNumber(mean + k * sd, 4) });
  }
  const marks = result.z.filter((z) => z >= lo && z <= hi).map((z) => round(px(z)));
  return { width: WIDTH, height: HEIGHT, baseline: BASE, line, shaded, ticks, marks };
}

/** What the drawing shows, for people who cannot see it. */
export function curveDescription(inputs: Inputs): string {
  const result = solve(inputs);
  return s.curveAlt(
    formatValue(inputs.mean),
    formatValue(inputs.sd),
    formatPercent(result.probability),
  );
}
