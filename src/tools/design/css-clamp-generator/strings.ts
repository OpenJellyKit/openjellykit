import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/css-clamp-generator', {
  property: 'Property',
  justTheValue: 'Just the value',
  px: 'px',
  rem: 'rem',
  sizeUnit: 'Sizes are in',
  smallSize: 'Size at the small viewport',
  largeSize: 'Size at the large viewport',
  sizeHelp: 'In the unit chosen above. The larger size may come first if the value should shrink.',
  minViewport: 'Small viewport width',
  maxViewport: 'Large viewport width',
  root: 'Root font size',
  rootHelp: 'What 1rem is. Browsers default to 16px.',
  output: 'Write the result in',
  formTitle: 'Fluid size',
  resultTitle: 'clamp() value',
  summary: (from: string, to: string, small: string, large: string) =>
    `Grows from ${from} at ${small} wide to ${to} at ${large} wide.`,
  summaryShrinks: (from: string, to: string, small: string, large: string) =>
    `Shrinks from ${from} at ${small} wide to ${to} at ${large} wide.`,
  summaryConstant: (size: string) => `Stays at ${size} at every width, so no clamp() is needed.`,
  value: 'Value',
  declaration: 'Declaration',
  details: 'How it is built',
  minimum: 'Minimum',
  preferred: 'Preferred value',
  maximum: 'Maximum',
  slope: 'Change per 100px of width',
  byWidth: 'Size by viewport width',
  viewport: 'Viewport',
  sizePx: 'Size (px)',
  sizeRem: 'Size (rem)',
  zoomWarning: (ratio: string) =>
    `The large size is ${ratio} times the small one. Text that grows with the viewport grows less when a person zooms, so keep the large font size at most 2.5 times the small one to let text reach 200% under browser zoom (WCAG 1.4.4).`,
  remNote: (root: string) =>
    `The rem values assume 1rem = ${root}px. If a person sets a larger default font size in their browser, the minimum and maximum scale with it but the vw part does not.`,
  previewTitle: 'Preview at several widths',
  previewAt: (width: string, size: string) => `At ${width} wide: ${size}`,
  sampleText: 'The quick brown fox jumps over the lazy dog',
  barLabel: (width: string, size: string) => `At ${width} wide the size is ${size}`,
});
