import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/glassmorphism-generator', {
  px: 'px',
  blur: 'Backdrop blur',
  saturate: 'Backdrop saturation',
  tint: 'Glass tint',
  opacity: 'Tint opacity',
  border: 'Light edge',
  borderOpacity: 'Edge opacity',
  radius: 'Corner radius',
  shadow: 'Shadow strength',
  backdrop1: 'Backdrop color 1',
  backdrop2: 'Backdrop color 2',
  backdrop3: 'Backdrop color 3',
  cardTitle: 'Frosted glass',
  cardText: 'Whatever sits behind this card is blurred and softened.',
  alt: (filter: string) =>
    `A frosted glass card over colorful shapes, with backdrop filter ${filter}`,
  unsupported:
    'This browser does not draw backdrop-filter, so the preview shows the solid fallback instead of the blur. The CSS is still correct for browsers that do.',
});
