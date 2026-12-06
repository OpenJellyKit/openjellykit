import { defineStrings } from '@/lib/strings';

export const s = defineStrings('design/box-shadow-generator', {
  layers: 'Layers',
  px: 'px',
  one: '1',
  two: '2',
  three: '3',
  offsetX: (layer: number) => `Layer ${layer}: horizontal offset`,
  offsetY: (layer: number) => `Layer ${layer}: vertical offset`,
  blur: (layer: number) => `Layer ${layer}: blur`,
  spread: (layer: number) => `Layer ${layer}: spread`,
  color: (layer: number) => `Layer ${layer}: color`,
  opacity: (layer: number) => `Layer ${layer}: opacity`,
  inset: (layer: number) => `Layer ${layer}: inset (inner shadow)`,
  boxColor: 'Box color',
  pageColor: 'Page color',
  radius: 'Corner radius',
  shadowValue: 'Shadow value',
  alt: (count: number, css: string) =>
    count === 1
      ? `A box with one shadow layer: ${css}`
      : `A box with ${count} shadow layers: ${css}`,
});
