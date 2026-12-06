/**
 * CSS length engine: the arithmetic behind the design sizing tools.
 *
 * Pixel and rem conversion, modular (geometric) scales and fluid clamp()
 * values, and named sizes written out as CSS custom properties, SCSS
 * variables or design tokens. Used by the type scale, spacing scale, golden
 * ratio, clamp, px/rem, grid snap and viewport unit tools. Synchronous and
 * dependency-free. It returns numbers and CSS text; the tools word their own
 * results.
 */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

export {
  cssCustomProperties,
  designTokens,
  scssVariables,
  stepName,
  tokenPrefix,
  type NamedLength,
} from './tokens';

/** Largest length any of the tools accepts, in pixels. Far beyond any real layout. */
export const MAX_LENGTH = 1_000_000;
/** Most steps a scale may have on either side of its base. */
export const MAX_STEPS = 24;

/** Rounds to `digits` decimals, without negative zero or float noise. */
export function roundTo(value: number, digits = 4): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  const rounded = Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** A number as CSS writes it: rounded, no trailing zeros, no leading "0" dropped. */
export function formatNumber(value: number, digits = 4): string {
  return String(roundTo(value, digits));
}

/** A length with its unit, e.g. `1.5rem`. Zero is written `0`, which CSS accepts without a unit. */
export function formatLength(value: number, unit: string, digits = 4): string {
  const text = formatNumber(value, digits);
  return text === '0' ? '0' : `${text}${unit}`;
}

/** Throws a ToolError unless `value` is a finite number. */
export function requireNumber(value: number): number {
  if (!Number.isFinite(value)) throw new ToolError(s.notANumber);
  if (Math.abs(value) > MAX_LENGTH) throw new ToolError(s.tooLarge(MAX_LENGTH));
  return value;
}

/** Throws unless the root (or parent) font size is a usable positive number. */
export function requireRoot(root: number): number {
  if (!Number.isFinite(root) || root <= 0) throw new ToolError(s.rootPositive);
  if (root > MAX_LENGTH) throw new ToolError(s.tooLarge(MAX_LENGTH));
  return root;
}

export function pxToRem(px: number, root = 16): number {
  return px / requireRoot(root);
}

export function remToPx(rem: number, root = 16): number {
  return rem * requireRoot(root);
}

export type ScaleStep = {
  /** Position relative to the base: negative below it, 0 for the base itself. */
  step: number;
  /** Size in pixels, unrounded. */
  px: number;
};

/**
 * A geometric scale: `base × ratio^step` for every step from `-below` to
 * `above`, smallest first.
 */
export function modularScale(options: {
  base: number;
  ratio: number;
  below: number;
  above: number;
}): ScaleStep[] {
  const { base, ratio } = options;
  if (!Number.isFinite(base) || base <= 0) throw new ToolError(s.baseAboveZero);
  if (base > MAX_LENGTH) throw new ToolError(s.tooLarge(MAX_LENGTH));
  if (!Number.isFinite(ratio) || ratio <= 1) throw new ToolError(s.ratioAboveOne);
  const below = Math.trunc(options.below);
  const above = Math.trunc(options.above);
  if (!(below >= 0 && below <= MAX_STEPS && above >= 0 && above <= MAX_STEPS))
    throw new ToolError(s.tooManySteps(MAX_STEPS));
  const steps: ScaleStep[] = [];
  for (let step = 0 - below; step <= above; step++) steps.push({ step, px: base * ratio ** step });
  return steps;
}

export type FluidClamp = {
  /** Smaller and larger of the two sizes, in pixels. */
  minPx: number;
  maxPx: number;
  /** Change in size per pixel of viewport width (negative when the size shrinks). */
  slope: number;
  /** Size at a zero-width viewport, in pixels: the constant part of the preferred value. */
  interceptPx: number;
  /** True when both sizes are equal, so the value does not change at all. */
  constant: boolean;
  /** The CSS value: `clamp(…)`, or a plain length when it is constant. */
  css: string;
  /** The preferred (middle) value of the clamp, e.g. `0.75rem + 1.25vw`. */
  preferred: string;
};

/**
 * Fluid size between two viewport widths: `sizeAtMin` at `minViewport` and
 * below, `sizeAtMax` at `maxViewport` and above, linear in between. All inputs
 * are pixels; `unit` chooses how the result is written.
 */
export function fluidClamp(options: {
  sizeAtMin: number;
  sizeAtMax: number;
  minViewport: number;
  maxViewport: number;
  root?: number;
  unit?: 'rem' | 'px';
  digits?: number;
}): FluidClamp {
  const { sizeAtMin, sizeAtMax, minViewport, maxViewport } = options;
  const root = requireRoot(options.root ?? 16);
  const unit = options.unit ?? 'rem';
  const digits = options.digits ?? 4;
  for (const value of [sizeAtMin, sizeAtMax, minViewport, maxViewport]) requireNumber(value);
  if (sizeAtMin < 0 || sizeAtMax < 0) throw new ToolError(s.sizeNotNegative);
  if (minViewport <= 0 || maxViewport <= 0) throw new ToolError(s.viewportPositive);
  if (maxViewport <= minViewport) throw new ToolError(s.viewportOrder);

  const slope = (sizeAtMax - sizeAtMin) / (maxViewport - minViewport);
  const interceptPx = sizeAtMin - slope * minViewport;
  const minPx = Math.min(sizeAtMin, sizeAtMax);
  const maxPx = Math.max(sizeAtMin, sizeAtMax);
  const length = (px: number) =>
    unit === 'rem' ? formatLength(px / root, 'rem', digits) : formatLength(px, 'px', digits);

  const vw = formatNumber(slope * 100, digits);
  const constant = roundTo(slope * 100, digits) === 0;
  const interceptText = length(Math.abs(interceptPx));
  const preferred =
    roundTo(interceptPx / (unit === 'rem' ? root : 1), digits) === 0
      ? code`${vw}vw`
      : vw.startsWith('-')
        ? code`${length(interceptPx)} - ${vw.slice(1)}vw`
        : interceptPx < 0
          ? code`${vw}vw - ${interceptText}`
          : code`${length(interceptPx)} + ${vw}vw`;

  return {
    minPx,
    maxPx,
    slope,
    interceptPx,
    constant,
    preferred: constant ? length(sizeAtMin) : preferred,
    css: constant
      ? length(sizeAtMin)
      : code`clamp(${length(minPx)}, ${preferred}, ${length(maxPx)})`,
  };
}

/** The size a fluid clamp gives at a viewport width, in pixels. */
export function fluidSizeAt(clamp: FluidClamp, viewport: number): number {
  const raw = clamp.interceptPx + clamp.slope * viewport;
  return Math.min(clamp.maxPx, Math.max(clamp.minPx, raw));
}
