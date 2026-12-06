import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  backdrop: field.segmented(
    s.backdrop,
    { checker: s.backdropChecker, dark: s.backdropDark, light: s.backdropLight },
    'checker',
  ),
  pixelated: field.toggle(s.pixelated, false, { help: s.pixelatedHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
