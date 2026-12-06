import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/dashed-border-generator', {
  px: 'px',
  seconds: 's',
  color: 'Line color',
  width: 'Line width',
  dash: 'Dash length',
  dashHelp: 'Set it to 0 with round ends for a dotted border.',
  gap: 'Gap',
  radius: 'Corner radius',
  cap: 'Dash ends',
  butt: 'Flat',
  round: 'Round',
  square: 'Square',
  capHelp: 'Round and square ends are counted in the dash length, so the spacing stays as set.',
  animate: 'Animate (marching ants)',
  duration: 'Time per step',
  durationHelp: 'How long the dashes take to move by one dash and one gap.',
  reverse: 'Run the other way',
  boxWidth: 'Preview width',
  boxHeight: 'Preview height',
  page: 'Preview background',
  css: 'CSS',
  svg: 'SVG',
  downloadSvg: 'Download SVG',
  invisible:
    'Dashes of length 0 with flat ends draw nothing. Choose round ends for dots, or make the dashes longer.',
  alt: (dash: string, gap: string, width: string) =>
    `A box with a dashed border: ${dash} px dashes, ${gap} px gaps, ${width} px thick`,
  altAnimated: (dash: string, gap: string, width: string) =>
    `A box with a moving dashed border: ${dash} px dashes, ${gap} px gaps, ${width} px thick`,
});
