import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.select(
    s.saveAs,
    { jpeg: 'JPEG', png: 'PNG', webp: s.webp, avif: s.avif, gif: 'GIF' },
    'png',
  ),
  quality: field.slider(
    s.quality,
    85,
    { min: 1, max: 100, step: 1 },
    { help: s.qualityHelp, when: (v) => v.format !== 'png' && v.format !== 'gif' },
  ),
  background: field.color(s.background, '#ffffff', {
    help: s.backgroundHelp,
    when: (v) => v.format === 'jpeg',
  }),
  colors: field.slider(
    s.colors,
    256,
    { min: 2, max: 256, step: 1 },
    { help: s.colorsHelp, when: (v) => v.format === 'gif' },
  ),
  dither: field.select(
    s.dither,
    { 'floyd-steinberg': s.ditherDiffusion, ordered: s.ditherPattern, none: s.ditherNone },
    'floyd-steinberg',
    { help: s.ditherHelp, when: (v) => v.format === 'gif' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
