import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  page: field.select(
    s.page,
    {
      'a4-portrait': s.a4Portrait,
      'a4-landscape': s.a4Landscape,
      'letter-portrait': s.letterPortrait,
      'letter-landscape': s.letterLandscape,
    },
    'a4-portrait',
  ),
  columns: field.number(s.columns, 4, { min: 1, max: 10, step: 1 }),
  captions: field.toggle(s.captions, true),
  format: field.segmented(s.format, { pdf: s.pdf, png: s.png }, 'pdf', { help: s.formatHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
