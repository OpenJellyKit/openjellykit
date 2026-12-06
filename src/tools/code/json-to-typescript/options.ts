import { field, type Fields, type FieldValues } from '@/lib/fields';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  declaration: field.segmented(
    s.declaration,
    { interface: s.interface, type: s.typeAlias },
    'interface',
  ),
  rootName: field.text(s.rootName, code`Root`, { mono: true, maxLength: 64, help: s.rootNameHelp }),
  exportTypes: field.toggle(s.exportTypes, true),
  readonly: field.toggle(s.readonly, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
