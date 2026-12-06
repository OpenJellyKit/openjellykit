import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  base: field.color(s.base, '#0b7c78'),
  harmony: field.select(
    s.harmony,
    {
      complementary: s.complementary,
      analogous: s.analogous,
      triadic: s.triadic,
      split: s.split,
      tetradic: s.tetradic,
      square: s.square,
      monochromatic: s.monochromatic,
    },
    'triadic',
  ),
  scales: field.toggle(s.scales, true, { help: s.scalesHelp }),
  name: field.text(s.name, 'brand', {
    mono: true,
    maxLength: 32,
    placeholder: s.namePlaceholder,
    help: s.nameHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Harmony = Options['harmony'];
