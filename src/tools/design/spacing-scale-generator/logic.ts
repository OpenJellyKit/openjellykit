import {
  MAX_STEPS,
  formatLength,
  formatNumber,
  modularScale,
  requireNumber,
  requireRoot,
  roundTo,
  tokenPrefix,
  type NamedLength,
} from '@/engines/css-length';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

/** One step: its name, its size in px and as written in the chosen unit. */
export type SpacingStep = NamedLength & { px: number };

/**
 * The doubling sequence 1, 2, 3, 4, 6, 8, 12, 16, 24…: after 2, each pair is
 * 3 and 4 times a power of two. It keeps small steps fine and large ones coarse.
 */
export function progressiveMultipliers(count: number): number[] {
  const out = [1, 2];
  for (let power = 1; out.length < count; power *= 2) out.push(3 * power, 4 * power);
  return out.slice(0, count);
}

/** The sizes in pixels, smallest first, before naming. */
export function spacingSizes(inputs: Inputs): number[] {
  const count = Math.trunc(inputs.count);
  if (!(count >= 1 && count <= MAX_STEPS)) throw new ToolError(s.badCount(MAX_STEPS));
  const base = inputs.base;
  if (!(Number.isFinite(base) && base > 0)) throw new ToolError(s.basePositive);
  requireNumber(base);
  let sizes: number[];
  if (inputs.method === 'linear') sizes = Array.from({ length: count }, (_, i) => base * (i + 1));
  else if (inputs.method === 'progressive')
    sizes = progressiveMultipliers(count).map((multiple) => base * multiple);
  else {
    sizes = modularScale({ base, ratio: inputs.ratio, below: 0, above: count - 1 }).map(
      (step) => step.px,
    );
    // Small ratios can round two steps to the same pixel; a scale needs each size once.
    if (inputs.roundPx) sizes = [...new Set(sizes.map((px) => Math.max(1, Math.round(px))))];
  }
  return inputs.includeZero ? [0, ...sizes] : sizes;
}

export function buildSpacingScale(inputs: Inputs): SpacingStep[] {
  const prefix = tokenPrefix(inputs.prefix);
  const root = inputs.unit === 'rem' ? requireRoot(inputs.root) : 1;
  const sizes = spacingSizes(inputs);
  const offset = inputs.includeZero ? 0 : 1;
  const steps = sizes.map((px, index) => {
    // A pixel value with a decimal point would make an awkward name, so 1.5 is written 1_5.
    const label =
      inputs.naming === 'pixels' ? formatNumber(px, 2).replace('.', '_') : String(index + offset);
    return {
      name: code`${prefix}-${label}`,
      px: roundTo(px, 6),
      value: inputs.unit === 'rem' ? formatLength(px / root, 'rem') : formatLength(px, 'px', 2),
    };
  });
  if (new Set(steps.map((step) => step.name)).size !== steps.length)
    throw new ToolError(s.duplicateNames);
  return steps;
}
