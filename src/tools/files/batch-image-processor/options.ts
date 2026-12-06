import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  resize: field.select(
    s.resize,
    { none: s.keepSize, fit: s.fitWithin, longest: s.longestSide, percent: s.percentage },
    'fit',
  ),
  width: field.number(s.maxWidth, 1920, {
    min: 0,
    max: 16384,
    step: 1,
    unit: s.px,
    when: (v) => v.resize === 'fit',
  }),
  height: field.number(s.maxHeight, 1920, {
    min: 0,
    max: 16384,
    step: 1,
    unit: s.px,
    when: (v) => v.resize === 'fit',
  }),
  longest: field.number(s.longest, 2048, {
    min: 1,
    max: 16384,
    step: 1,
    unit: s.px,
    when: (v) => v.resize === 'longest',
  }),
  percent: field.number(s.scale, 50, {
    min: 1,
    max: 400,
    step: 1,
    unit: '%',
    when: (v) => v.resize === 'percent',
  }),
  upscale: field.toggle(s.allowEnlarging, false, {
    when: (v) => v.resize === 'fit' || v.resize === 'longest',
  }),
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, jpeg: 'JPEG', png: 'PNG', webp: s.webp },
    'jpeg',
  ),
  quality: field.slider(
    s.quality,
    82,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.format !== 'png' },
  ),
  name: field.text(s.archiveName, 'processed-images', { placeholder: s.archivePlaceholder }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
