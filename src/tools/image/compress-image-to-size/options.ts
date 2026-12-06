import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  targetKb: field.number(s.targetSize, 100, {
    min: 1,
    max: 51_200,
    step: 1,
    unit: s.kb,
    help: s.targetHelp,
  }),
  format: field.segmented(s.saveAs, { jpeg: 'JPEG', webp: s.webp }, 'jpeg'),
  minQuality: field.slider(
    s.minQuality,
    40,
    { min: 1, max: 100, step: 1 },
    { help: s.minQualityHelp },
  ),
  allowResize: field.toggle(s.allowResize, true, { help: s.allowResizeHelp }),
  background: field.color(s.background, '#ffffff', { when: (v) => v.format === 'jpeg' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
