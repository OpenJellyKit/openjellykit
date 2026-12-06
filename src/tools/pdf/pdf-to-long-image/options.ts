import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  width: field.number(s.width, 1080, {
    min: 320,
    max: 4096,
    step: 1,
    unit: s.px,
    help: s.widthHelp,
  }),
  gap: field.number(s.gap, 16, { min: 0, max: 400, step: 1, unit: s.px }),
  background: field.color(s.background, '#e4e4e7', { help: s.backgroundHelp }),
  format: field.segmented(s.format, { jpeg: 'JPEG', png: 'PNG' }, 'jpeg', { help: s.formatHelp }),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1 },
    { when: (values) => values.format === 'jpeg' },
  ),
  pages: field.text(s.pages, '', { placeholder: s.pagesPlaceholder, help: s.pagesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
