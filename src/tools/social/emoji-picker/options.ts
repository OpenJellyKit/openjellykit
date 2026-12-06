import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  tone: field.select(
    s.skinTone,
    {
      none: s.toneDefault,
      light: s.toneLight,
      'medium-light': s.toneMediumLight,
      medium: s.toneMedium,
      'medium-dark': s.toneMediumDark,
      dark: s.toneDark,
    },
    'none',
  ),
  hideMissing: field.toggle(s.hideMissing),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
