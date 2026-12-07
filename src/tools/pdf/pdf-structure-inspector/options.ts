import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  // Which report to write. The version, font and color space routes are this page opened on theirs.
  // A menu, not a row of buttons: four names this long are cut short on a phone.
  view: field.select(
    s.view,
    {
      structure: s.viewStructure,
      version: s.viewVersion,
      fonts: s.viewFonts,
      colors: s.viewColors,
    },
    'structure',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type View = Options['view'];
