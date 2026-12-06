import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/golden-ratio-calculator', {
  px: 'px',
  length: 'Length to split',
  lengthHelp: 'A width, a height or any size, such as a page or column width.',
  base: 'Scale base',
  baseHelp: 'Step 0 of the scale: your body text size or base spacing unit.',
  below: 'Steps below the base',
  above: 'Steps above the base',
  root: 'Root font size',
  formTitle: 'Length and scale',
  resultTitle: 'Golden ratio',
  lengthPositive: 'The length must be greater than zero.',
  summary: (length: string, larger: string, smaller: string) =>
    `${length} splits into ${larger} and ${smaller}.`,
  largerPart: 'Larger part',
  smallerPart: 'Smaller part',
  share: (percent: string) => `${percent}% of the length`,
  related: 'Related lengths',
  timesPhi: 'Length × φ (next size up)',
  overPhi: 'Length ÷ φ',
  overPhiSquared: 'Length ÷ φ²',
  scaleTitle: (base: string) => `Golden scale from ${base}`,
  step: 'Step',
  sizePx: 'Size (px)',
  sizeRem: 'Size (rem)',
  css: 'As CSS custom properties',
});
