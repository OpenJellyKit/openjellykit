import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  resolution: field.select(
    s.resolution,
    { '96': s.dpi96, '150': s.dpi150, '220': s.dpi220, '300': s.dpi300 },
    '150',
    { help: s.resolutionHelp },
  ),
  format: field.segmented(s.format, { jpeg: 'JPEG', png: 'PNG' }, 'jpeg', { help: s.formatHelp }),
  quality: field.slider(
    s.quality,
    85,
    { min: 1, max: 100, step: 1 },
    { when: (values) => values.format === 'jpeg' },
  ),
  pages: field.text(s.pages, '', { placeholder: s.pagesPlaceholder, help: s.pagesHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
