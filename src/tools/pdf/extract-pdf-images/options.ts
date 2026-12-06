import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(s.saveAs, { png: 'PNG', jpeg: 'JPG' }, 'png'),
  quality: field.slider(
    s.quality,
    92,
    { min: 1, max: 100, step: 1 },
    { when: (values) => values.format === 'jpeg' },
  ),
  skipSmall: field.toggle(s.skipSmall, true, { help: s.skipSmallHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
