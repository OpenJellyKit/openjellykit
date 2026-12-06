import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  showPanel: field.toggle(s.showPanel, true, { help: s.showPanelHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
