import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  scope: field.segmented(s.scope, { all: s.all, utm: s.utm }, 'all', { help: s.scopeHelp }),
} satisfies Fields;

export type CleanerOptions = FieldValues<typeof fields>;
