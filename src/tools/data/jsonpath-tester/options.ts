import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  path: field.text(s.path, '$.store.book[*].title', {
    mono: true,
    placeholder: s.pathPlaceholder,
    maxLength: 2000,
  }),
  copyAs: field.segmented(
    s.copyAs,
    { values: s.values, paths: s.paths, pointers: s.pointers },
    'values',
    { help: s.copyAsHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
