import { seededRandom } from '@/engines/css-effects';
import { parseCssColor, toHex } from '@/engines/css-color';
import type { Found } from './readout';

export type Rgb = [number, number, number];

/** One filter chain. Amounts are fractions (1 is 100%); the hue turn is in degrees. */
export type FilterChain = {
  invert: number;
  sepia: number;
  saturate: number;
  hueRotate: number;
  brightness: number;
  contrast: number;
};

const unit = (value: number) => Math.min(1, Math.max(0, value));

function matrix(rgb: Rgb, m: readonly number[]): Rgb {
  const [r, g, b] = rgb;
  return [
    unit((m[0] ?? 0) * r + (m[1] ?? 0) * g + (m[2] ?? 0) * b),
    unit((m[3] ?? 0) * r + (m[4] ?? 0) * g + (m[5] ?? 0) * b),
    unit((m[6] ?? 0) * r + (m[7] ?? 0) * g + (m[8] ?? 0) * b),
  ];
}

/*
 * The filter functions as the Filter Effects specification defines them: each
 * is a color matrix or a transfer function on sRGB values, and each result is
 * clamped to 0..1 before the next function sees it.
 */

export function invert(rgb: Rgb, amount: number): Rgb {
  const a = unit(amount);
  return rgb.map((c) => unit(a + c * (1 - 2 * a))) as Rgb;
}

export function sepia(rgb: Rgb, amount: number): Rgb {
  const k = 1 - unit(amount);
  return matrix(rgb, [
    0.393 + 0.607 * k,
    0.769 - 0.769 * k,
    0.189 - 0.189 * k,
    0.349 - 0.349 * k,
    0.686 + 0.314 * k,
    0.168 - 0.168 * k,
    0.272 - 0.272 * k,
    0.534 - 0.534 * k,
    0.131 + 0.869 * k,
  ]);
}

export function saturate(rgb: Rgb, amount: number): Rgb {
  const v = Math.max(0, amount);
  return matrix(rgb, [
    0.213 + 0.787 * v,
    0.715 - 0.715 * v,
    0.072 - 0.072 * v,
    0.213 - 0.213 * v,
    0.715 + 0.285 * v,
    0.072 - 0.072 * v,
    0.213 - 0.213 * v,
    0.715 - 0.715 * v,
    0.072 + 0.928 * v,
  ]);
}

export function hueRotate(rgb: Rgb, degrees: number): Rgb {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return matrix(rgb, [
    0.213 + cos * 0.787 - sin * 0.213,
    0.715 - cos * 0.715 - sin * 0.715,
    0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143,
    0.715 + cos * 0.285 + sin * 0.14,
    0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787,
    0.715 - cos * 0.715 + sin * 0.715,
    0.072 + cos * 0.928 + sin * 0.072,
  ]);
}

export function brightness(rgb: Rgb, amount: number): Rgb {
  const v = Math.max(0, amount);
  return rgb.map((c) => unit(c * v)) as Rgb;
}

export function contrast(rgb: Rgb, amount: number): Rgb {
  const v = Math.max(0, amount);
  return rgb.map((c) => unit(c * v + 0.5 - 0.5 * v)) as Rgb;
}

/** What the chain turns a pixel into, in the order the CSS lists the functions. */
export function applyChain(rgb: Rgb, chain: FilterChain): Rgb {
  let color = invert(rgb, chain.invert);
  color = sepia(color, chain.sepia);
  color = saturate(color, chain.saturate);
  color = hueRotate(color, chain.hueRotate);
  color = brightness(color, chain.brightness);
  return contrast(color, chain.contrast);
}

type Lab = [number, number, number];

function linear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** sRGB (0..1) to OKLab. */
export function oklab([r8, g8, b8]: Rgb): Lab {
  const r = linear(r8);
  const g = linear(g8);
  const b = linear(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s_,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s_,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s_,
  ];
}

/** Color difference as distance in OKLab, times 100: about 2 is the smallest most people notice. */
export function deltaE(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = oklab(a);
  const [l2, a2, b2] = oklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2) * 100;
}

const BLACK: Rgb = [0, 0, 0];
const DIMENSIONS = 6;
const STARTS = 16;
const ITERATIONS = 260;
const GOOD_ENOUGH = 0.5;

/** Search coordinates (each 0..1) to a chain. Saturation is squared: big values are rare but needed. */
function chainAt(u: readonly number[]): FilterChain {
  const at = (i: number) => unit(u[i] ?? 0);
  return {
    invert: at(0),
    sepia: at(1),
    saturate: at(2) * at(2) * 80,
    hueRotate: at(3) * 360,
    brightness: at(4) * 2,
    contrast: at(5) * 2,
  };
}

/** The chain as it will be written: whole percents (tenths for small ones) and degrees. */
export function roundChain(chain: FilterChain): FilterChain {
  const tenth = (value: number) => Math.round(value * 1000) / 1000;
  return {
    invert: tenth(chain.invert),
    sepia: tenth(chain.sepia),
    saturate: Math.round(chain.saturate * 100) / 100,
    hueRotate: Math.round(chain.hueRotate * 10) / 10,
    brightness: tenth(chain.brightness),
    contrast: tenth(chain.contrast),
  };
}

/**
 * Nelder-Mead downhill simplex inside the unit cube: a few hundred steps of
 * reflecting, stretching and shrinking a simplex of seven points towards lower
 * error. Points that leave the cube are pulled back onto its faces.
 */
function simplexSearch(
  start: number[],
  error: (u: number[]) => number,
  iterations: number,
): { u: number[]; value: number } {
  const clampPoint = (u: number[]) => u.map(unit);
  let points = [clampPoint(start)];
  for (let i = 0; i < DIMENSIONS; i += 1) {
    const next = [...start];
    next[i] = (next[i] ?? 0) + ((next[i] ?? 0) > 0.5 ? -0.2 : 0.2);
    points.push(clampPoint(next));
  }
  let values = points.map(error);

  for (let step = 0; step < iterations; step += 1) {
    const order = values.map((_, i) => i).sort((a, b) => (values[a] ?? 0) - (values[b] ?? 0));
    points = order.map((i) => points[i] as number[]);
    values = order.map((i) => values[i] as number);
    const best = values[0] ?? Infinity;
    if (best < GOOD_ENOUGH) break;

    const worst = points[DIMENSIONS] as number[];
    const worstValue = values[DIMENSIONS] ?? Infinity;
    const centroid = Array.from({ length: DIMENSIONS }, (_, k) => {
      let sum = 0;
      for (let i = 0; i < DIMENSIONS; i += 1) sum += points[i]?.[k] ?? 0;
      return sum / DIMENSIONS;
    });
    const along = (t: number) => clampPoint(centroid.map((c, k) => c + t * (c - (worst[k] ?? 0))));

    const reflected = along(1);
    const reflectedValue = error(reflected);
    if (reflectedValue < best) {
      const expanded = along(2);
      const expandedValue = error(expanded);
      const keep = expandedValue < reflectedValue;
      points[DIMENSIONS] = keep ? expanded : reflected;
      values[DIMENSIONS] = keep ? expandedValue : reflectedValue;
      continue;
    }
    if (reflectedValue < (values[DIMENSIONS - 1] ?? Infinity)) {
      points[DIMENSIONS] = reflected;
      values[DIMENSIONS] = reflectedValue;
      continue;
    }
    const contracted = along(reflectedValue < worstValue ? 0.5 : -0.5);
    const contractedValue = error(contracted);
    if (contractedValue < Math.min(reflectedValue, worstValue)) {
      points[DIMENSIONS] = contracted;
      values[DIMENSIONS] = contractedValue;
      continue;
    }
    const first = points[0] as number[];
    for (let i = 1; i <= DIMENSIONS; i += 1) {
      points[i] = clampPoint(first.map((b, k) => b + 0.5 * ((points[i]?.[k] ?? 0) - b)));
      values[i] = error(points[i] as number[]);
    }
  }
  let bestIndex = 0;
  values.forEach((value, i) => {
    if (value < (values[bestIndex] ?? Infinity)) bestIndex = i;
  });
  return { u: points[bestIndex] as number[], value: values[bestIndex] ?? Infinity };
}

export type Solution = {
  chain: FilterChain;
  /** What the rounded chain turns black into. */
  result: Rgb;
  deltaE: number;
};

/**
 * Searches for a chain that turns black into the target. The search is
 * repeatable: the same target and attempt number always give the same chain,
 * and another attempt number starts from different places.
 */
export function solveFilter(target: Rgb, attempt = 1): Solution {
  const random = seededRandom(Math.max(1, Math.round(attempt)) * 7919);
  const error = (u: number[]) => deltaE(applyChain(BLACK, chainAt(u)), target);
  let best: { u: number[]; value: number } = { u: [0, 0, 0, 0, 0.5, 0.5], value: Infinity };
  for (let start = 0; start < STARTS && best.value >= GOOD_ENOUGH; start += 1) {
    const point = Array.from({ length: DIMENSIONS }, () => random());
    const found = simplexSearch(point, error, ITERATIONS);
    if (found.value < best.value) best = found;
  }
  // Polish the best one with a fresh simplex around it.
  const polished = simplexSearch(best.u, error, ITERATIONS);
  if (polished.value < best.value) best = polished;

  const chain = roundChain(chainAt(best.u));
  const result = applyChain(BLACK, chain);
  return { chain, result, deltaE: deltaE(result, target) };
}

export type { Found } from './readout';
export { accuracy, chainCss, filterDeclaration, filterReadout, verdict } from './readout';

/** Reads the target, then searches. Runs in a worker: a hard color can take a moment. */
export function solveColor(color: string, attempt: number): Found {
  const parsed = parseCssColor(color);
  const rounded = Math.max(1, Math.min(999, Math.round(attempt) || 1));
  const solution = solveFilter([parsed.r, parsed.g, parsed.b], rounded);
  return {
    target: toHex(parsed),
    solution,
    produced: toHex({ r: solution.result[0], g: solution.result[1], b: solution.result[2] }),
  };
}
