import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  precision: field.slider(s.precision, 3, { min: 0, max: 8, step: 1 }, { help: s.precisionHelp }),
  multipass: field.toggle(s.multipass, true),
  keepIds: field.toggle(s.keepIds, false, { help: s.keepIdsHelp }),
  removeScripts: field.toggle(s.removeScripts, false, { help: s.removeScriptsHelp }),
  pretty: field.toggle(s.pretty, false),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
