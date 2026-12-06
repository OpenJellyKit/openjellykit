import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  root: field.text(s.root, 'root', { mono: true, maxLength: 64 }),
  unwrap: field.toggle(s.unwrap, true, { help: s.unwrapHelp }),
  prefix: field.text(s.prefix, '@', { mono: true, maxLength: 16, help: s.prefixHelp }),
  textKey: field.text(s.textKey, '#text', { mono: true, maxLength: 32, help: s.textKeyHelp }),
  itemName: field.text(s.itemName, 'item', { mono: true, maxLength: 64, help: s.itemNameHelp }),
  indent: field.segmented(
    s.indent,
    { '2': s.twoSpaces, '4': s.fourSpaces, tab: s.tab, none: s.none },
    '2',
  ),
  declaration: field.toggle(s.declaration, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
