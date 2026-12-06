import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  base: field.text(s.base, '', {
    mono: true,
    inputMode: 'url',
    placeholder: s.basePlaceholder,
    maxLength: 8192,
    help: s.baseHelp,
  }),
  arrays: field.select(
    s.arrays,
    { repeat: s.repeat, brackets: s.brackets, indexed: s.indexed, comma: s.comma },
    'repeat',
  ),
  spaces: field.segmented(s.spaces, { percent: s.percent, plus: s.plus }, 'percent'),
} satisfies Fields;

export type BuilderOptions = FieldValues<typeof fields>;
