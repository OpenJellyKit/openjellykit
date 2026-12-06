import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  pages: field.text(s.pages, 'all', {
    mono: true,
    placeholder: s.pagesPlaceholder,
    help: s.pagesHelp,
  }),
  position: field.select(
    s.position,
    {
      'top-left': s.topLeft,
      'top-center': s.topCenter,
      'top-right': s.topRight,
      'middle-left': s.middleLeft,
      'middle-center': s.middleCenter,
      'middle-right': s.middleRight,
      'bottom-left': s.bottomLeft,
      'bottom-center': s.bottomCenter,
      'bottom-right': s.bottomRight,
    },
    'bottom-right',
  ),
  width: field.slider(s.width, 20, { min: 1, max: 100, step: 1, unit: '%' }, { help: s.widthHelp }),
  margin: field.number(s.margin, 10, { min: 0, max: 200, step: 1, unit: s.marginUnit }),
  opacity: field.slider(s.opacity, 100, { min: 5, max: 100, step: 5, unit: '%' }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
