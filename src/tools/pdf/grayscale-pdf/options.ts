import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  method: field.segmented(s.method, { overlay: s.keepText, images: s.images }, 'overlay', {
    help: s.methodHelp,
  }),
  dpi: field.select(
    s.resolution,
    { '100': s.dpi100, '150': s.dpi150, '200': s.dpi200, '300': s.dpi300 },
    '150',
    { when: (values) => values.method === 'images' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
