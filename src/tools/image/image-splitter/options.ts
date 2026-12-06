import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const slides = (v: Record<string, unknown>) => v.mode === 'slides';

export const fields = {
  mode: field.segmented(s.mode, { grid: s.grid, slides: s.slidesMode }, 'grid'),
  rows: field.number(s.rows, 1, { min: 1, max: 20, step: 1, when: (v) => v.mode !== 'slides' }),
  columns: field.number(s.columns, 3, {
    min: 1,
    max: 20,
    step: 1,
    when: (v) => v.mode !== 'slides',
  }),
  slideSize: field.segmented(s.slideSize, { portrait: s.portrait, square: s.square }, 'portrait', {
    when: slides,
  }),
  count: field.segmented(s.count, { auto: s.auto, set: s.set }, 'auto', {
    help: s.countHelp,
    when: slides,
  }),
  slides: field.number(s.slides, 3, {
    min: 1,
    max: 20,
    step: 1,
    when: (v) => slides(v) && v.count === 'set',
  }),
  fit: field.segmented(s.fit, { crop: s.crop, pad: s.pad }, 'crop', {
    help: s.fitHelp,
    when: slides,
  }),
  background: field.color(s.background, '#ffffff', {
    when: (v) => slides(v) && v.fit === 'pad',
  }),
  guide: field.toggle(s.guide, true, { help: s.guideHelp, when: slides }),
  format: field.select(s.format, { original: s.original, png: s.png, jpeg: s.jpeg }, 'original', {
    help: s.formatHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
