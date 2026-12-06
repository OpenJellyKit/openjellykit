import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  pagesWithText: field.segmented(
    s.pagesWithText,
    { skip: s.skipThem, include: s.readThemToo },
    'skip',
    { help: s.pagesWithTextHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
