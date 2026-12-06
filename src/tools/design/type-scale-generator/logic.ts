import {
  formatLength,
  modularScale,
  requireRoot,
  stepName,
  tokenPrefix,
  type NamedLength,
} from '@/engines/css-length';
import type { Inputs } from './options';

/** The named ratios, exactly: musical intervals and φ. */
export const RATIOS: Record<Exclude<Inputs['ratio'], 'custom'>, number> = {
  'minor-second': 16 / 15,
  'major-second': 9 / 8,
  'minor-third': 6 / 5,
  'major-third': 5 / 4,
  'perfect-fourth': 4 / 3,
  'augmented-fourth': Math.SQRT2,
  'perfect-fifth': 3 / 2,
  golden: (1 + Math.sqrt(5)) / 2,
};

/** One step: its name (`step-0`, `step-n1`), its size in px and as written in the chosen unit. */
export type TypeStep = NamedLength & { step: number; px: number };

export function ratioOf(inputs: Pick<Inputs, 'ratio' | 'customRatio'>): number {
  return inputs.ratio === 'custom' ? inputs.customRatio : RATIOS[inputs.ratio];
}

export function buildTypeScale(inputs: Inputs): TypeStep[] {
  const prefix = tokenPrefix(inputs.prefix);
  const root = inputs.unit === 'rem' ? requireRoot(inputs.root) : 1;
  const steps = modularScale({
    base: inputs.base,
    ratio: ratioOf(inputs),
    below: inputs.below,
    above: inputs.above,
  });
  // Largest first: the order a reader meets headings and body text.
  return steps.reverse().map(({ step, px }) => ({
    step,
    name: stepName(prefix, step),
    px,
    value: inputs.unit === 'rem' ? formatLength(px / root, 'rem') : formatLength(px, 'px', 2),
  }));
}
