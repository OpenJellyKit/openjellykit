import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  cyrillic: field.select(
    s.cyrillic,
    {
      ru: s.russian,
      uk: s.ukrainian,
      bg: s.bulgarian,
      sr: s.serbian,
      iso9: s.iso9,
    },
    'ru',
    { help: s.cyrillicHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
