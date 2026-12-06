import { num } from '@/engines/css-effects';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The two inner control points of a CSS cubic-bezier(); the outer ones are fixed at (0,0) and (1,1). */
export type Curve = { x1: number; y1: number; x2: number; y2: number };

export const Y_MIN = -1;
export const Y_MAX = 2;

/** The CSS keywords that are cubic-bezier() curves, with their defined control points. */
export const KEYWORDS: Readonly<Record<string, Curve>> = {
  linear: { x1: 0, y1: 0, x2: 1, y2: 1 },
  ease: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
  'ease-in': { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  'ease-out': { x1: 0, y1: 0, x2: 0.58, y2: 1 },
  'ease-in-out': { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
};

/** Starting points offered in the tool: the keywords plus three curves that leave the 0–1 band. */
export const STARTS: Readonly<Record<string, Curve>> = {
  ...KEYWORDS,
  overshoot: { x1: 0.34, y1: 1.4, x2: 0.64, y2: 1 },
  anticipate: { x1: 0.38, y1: -0.4, x2: 0.7, y2: 0.4 },
  snappy: { x1: 0.2, y1: 0.9, x2: 0.1, y2: 1 },
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Keeps a point inside what CSS allows for x and what this tool offers for y, on a 0.01 grid. */
export function clampPoint(x: number, y: number): { x: number; y: number } {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 0;
  return {
    x: round2(Math.min(1, Math.max(0, safeX))),
    y: round2(Math.min(Y_MAX, Math.max(Y_MIN, safeY))),
  };
}

/** `cubic-bezier(0.65, 0, 0.35, 1)`, with at most three decimals. */
export function cubicBezier(curve: Curve): string {
  return code`cubic-bezier(${num(curve.x1, 3)}, ${num(curve.y1, 3)}, ${num(curve.x2, 3)}, ${num(curve.y2, 3)})`;
}

/** The CSS keyword whose curve this is, if there is one. */
export function keywordFor(curve: Curve): string | null {
  for (const [name, known] of Object.entries(KEYWORDS)) {
    if (
      Math.abs(known.x1 - curve.x1) < 1e-9 &&
      Math.abs(known.y1 - curve.y1) < 1e-9 &&
      Math.abs(known.x2 - curve.x2) < 1e-9 &&
      Math.abs(known.y2 - curve.y2) < 1e-9
    ) {
      return name;
    }
  }
  return null;
}

/** True when the motion goes below its start or beyond its end at some point. */
export function leavesBand(curve: Curve): boolean {
  return curve.y1 < 0 || curve.y1 > 1 || curve.y2 < 0 || curve.y2 > 1;
}

const NUMBER = String.raw`([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)`;
const BEZIER = new RegExp(
  String.raw`^cubic-bezier\(\s*${NUMBER}\s*,\s*${NUMBER}\s*,\s*${NUMBER}\s*,\s*${NUMBER}\s*\)$`,
  'i',
);

/**
 * Reads a timing function as written in CSS: one of the cubic keywords, or
 * `cubic-bezier(x1, y1, x2, y2)`. A trailing semicolon and an
 * `animation-timing-function:` style prefix are tolerated.
 */
export function parseTimingFunction(text: string): Curve {
  if (text.length > 200)
    throw new ToolError(s.notATimingFunction, { detail: s.notATimingFunctionDetail });
  const cleaned = text
    .trim()
    .replace(/^[a-z-]*timing-function\s*:\s*/i, '')
    .replace(/;\s*$/, '')
    .trim();
  const keyword = KEYWORDS[cleaned.toLowerCase()];
  if (keyword && Object.hasOwn(KEYWORDS, cleaned.toLowerCase())) return { ...keyword };
  const match = BEZIER.exec(cleaned);
  if (!match) throw new ToolError(s.notATimingFunction, { detail: s.notATimingFunctionDetail });
  const [x1, y1, x2, y2] = match.slice(1, 5).map(Number) as [number, number, number, number];
  if (x1 < 0 || x1 > 1 || x2 < 0 || x2 > 1) {
    throw new ToolError(s.xOutOfRange, {
      detail: s.xOutOfRangeDetail(num(x1, 3), num(x2, 3)),
    });
  }
  if ([y1, y2].some((y) => y < Y_MIN || y > Y_MAX)) throw new ToolError(s.yOutOfRange);
  return { x1, y1, x2, y2 };
}

function axis(p1: number, p2: number, u: number): number {
  // B(u) for a cubic with end points 0 and 1: 3(1-u)²u·p1 + 3(1-u)u²·p2 + u³
  const v = 1 - u;
  return 3 * v * v * u * p1 + 3 * v * u * u * p2 + u * u * u;
}

function slope(p1: number, p2: number, u: number): number {
  const v = 1 - u;
  return 3 * v * v * p1 + 6 * v * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

/**
 * How far along the motion is (y) at a given share of the duration (x), as a
 * browser computes it: solve x(u) = time for the curve parameter, then read y(u).
 */
export function progressAt(curve: Curve, time: number): number {
  if (time <= 0) return 0;
  if (time >= 1) return 1;
  let u = time;
  for (let i = 0; i < 8; i++) {
    const error = axis(curve.x1, curve.x2, u) - time;
    if (Math.abs(error) < 1e-7) return axis(curve.y1, curve.y2, u);
    const d = slope(curve.x1, curve.x2, u);
    if (Math.abs(d) < 1e-6) break;
    u -= error / d;
  }
  // Newton's method can stall where the x curve is flat; bisection always converges
  // because x(u) is monotonic for x1, x2 in [0, 1].
  let low = 0;
  let high = 1;
  u = time;
  for (let i = 0; i < 60; i++) {
    const x = axis(curve.x1, curve.x2, u);
    if (Math.abs(x - time) < 1e-9) break;
    if (x < time) low = u;
    else high = u;
    u = (low + high) / 2;
  }
  return axis(curve.y1, curve.y2, u);
}

/** The CSS a person copies: the bare function, a transition and an animation declaration. */
export function snippets(curve: Curve, durationMs: number) {
  const fn = cubicBezier(curve);
  const duration = code`${Math.round(durationMs)}ms`;
  return {
    timing: fn,
    transition: code`transition: transform ${duration} ${fn};`,
    animation: code`animation-timing-function: ${fn};\nanimation-duration: ${duration};`,
  };
}
