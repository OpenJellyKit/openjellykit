import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  name: field.text(s.name, code`Icon`, { mono: true, maxLength: 60 }),
  language: field.segmented(s.language, { tsx: s.typescript, jsx: s.javascript }, 'tsx'),
  sizeProp: field.toggle(s.sizeProp, true, { help: s.sizeHelp }),
  colorProp: field.toggle(s.colorProp, true, { help: s.colorHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
