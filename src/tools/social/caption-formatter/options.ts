import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  filler: field.select(
    s.filler,
    {
      braille: s.fillerBraille,
      hangul: s.fillerHangul,
      zwsp: s.fillerZeroWidth,
      dot: s.fillerDot,
    },
    'braille',
    { help: s.fillerHelp },
  ),
  collapse: field.toggle(s.collapse, false),
  tidyHashtags: field.toggle(s.tidyHashtags, true, { help: s.tidyHelp }),
  hashtagGap: field.slider(
    s.hashtagGap,
    1,
    { min: 0, max: 5, step: 1 },
    { when: (values) => values.tidyHashtags === true },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
