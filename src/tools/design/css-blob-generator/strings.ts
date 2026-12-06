import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/css-blob-generator', {
  px: 'px',
  seconds: 's',
  seed: 'Shape number',
  seedHelp: 'Change it for a new shape. The same number always gives the same shape.',
  wobble: 'Irregularity',
  wobbleHelp: '0 is a perfect circle; higher values give lumpier shapes.',
  size: 'Size',
  color: 'Color',
  gradient: 'Use a gradient',
  color2: 'Second color',
  animate: 'Animate (morph between shapes)',
  duration: 'Loop length',
  page: 'Page color',
  radiusValue: 'Border-radius value',
  alt: (value: string) => `An organic blob shape with border-radius ${value}`,
  altAnimated: (value: string) =>
    `An organic blob shape that slowly morphs, starting from border-radius ${value}`,
});
