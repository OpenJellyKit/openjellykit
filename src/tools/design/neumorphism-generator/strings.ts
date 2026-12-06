import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/neumorphism-generator', {
  px: 'px',
  color: 'Base color',
  colorHelp: 'Use the same color for the page behind the element.',
  shape: 'Shape',
  flat: 'Flat',
  concave: 'Concave',
  convex: 'Convex',
  pressed: 'Pressed',
  light: 'Light from',
  topLeft: 'Top left',
  topRight: 'Top right',
  bottomRight: 'Bottom right',
  bottomLeft: 'Bottom left',
  distance: 'Distance',
  blur: 'Blur',
  intensity: 'Intensity',
  size: 'Preview size',
  radius: 'Corner radius',
  shadowValue: 'Shadow value',
  alt: (shape: string, color: string) => `A ${shape} soft-UI element on a ${color} background`,
  tooLight:
    'This color is so light that the highlight cannot be lighter than the surface, so only the dark shadow shows. Try a slightly darker base.',
  tooDark:
    'This color is so dark that the shadow cannot be darker than the surface, so only the highlight shows. Try a slightly lighter base.',
});
