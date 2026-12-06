import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const isCustom = (values: Record<string, unknown>) => values.size === 'custom';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  size: field.select(
    s.size,
    { a4: s.a4, letter: s.letter, a3: s.a3, a5: s.a5, legal: s.legal, custom: s.custom },
    'a4',
  ),
  unit: field.segmented(s.unit, { mm: s.mm, in: s.inches }, 'mm', { when: isCustom }),
  width: field.number(s.width, 210, { min: 1, step: 0.1, when: isCustom }),
  height: field.number(s.height, 297, { min: 1, step: 0.1, when: isCustom }),
  orientation: field.segmented(
    s.orientation,
    { match: s.match, portrait: s.portrait, landscape: s.landscape },
    'match',
    { help: s.orientationHelp },
  ),
  enlarge: field.toggle(s.enlarge, true, { help: s.enlargeHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
