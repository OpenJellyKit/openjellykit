import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/css-button-generator', {
  px: 'px',
  label: 'Button text',
  sampleLabel: 'Get started',
  style: 'Style',
  solid: 'Solid',
  outline: 'Outline',
  soft: 'Soft',
  brutal: 'Neo-brutal',
  color: 'Main color',
  autoText: 'Choose the text color for me',
  textColor: 'Text color',
  radius: 'Corner radius',
  padX: 'Horizontal padding',
  padY: 'Vertical padding',
  fontSize: 'Font size',
  weight: 'Font weight',
  regular: 'Regular',
  medium: 'Medium',
  semibold: 'Semibold',
  bold: 'Bold',
  borderWidth: 'Border width',
  page: 'Page color',
  normal: 'Normal',
  hover: 'Hover',
  pressed: 'Pressed',
  alt: (label: string, style: string) =>
    `A ${style} button reading “${label}”, shown normal, hovered and pressed`,
  contrastGood: (ratio: string) =>
    `Text contrast ${ratio}:1. That meets the 4.5:1 WCAG AA minimum for normal text.`,
  contrastLow: (ratio: string) =>
    `Text contrast ${ratio}:1 is below the 4.5:1 WCAG AA minimum for normal text. Pick a darker or lighter text color.`,
});
