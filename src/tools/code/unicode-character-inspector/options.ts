import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  view: field.segmented(
    s.view,
    {
      characters: s.characters,
      graphemes: s.graphemes,
      encodings: s.encodings,
      escapes: s.escapes,
    },
    'characters',
    { help: s.viewHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
