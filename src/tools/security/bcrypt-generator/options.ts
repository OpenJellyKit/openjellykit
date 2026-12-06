import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { hash: s.hashMode, verify: s.verifyMode }, 'hash'),
  cost: field.slider(
    s.cost,
    10,
    { min: 4, max: 15, step: 1 },
    { help: s.costHelp, when: (values) => values.mode === 'hash' },
  ),
  hash: field.text(s.hashToCheck, '', {
    mono: true,
    placeholder: s.hashPlaceholder,
    when: (values) => values.mode === 'verify',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
