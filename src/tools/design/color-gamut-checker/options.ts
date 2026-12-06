import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  method: field.segmented(s.method, { map: s.methodMap, clip: s.methodClip }, 'map', {
    help: s.methodHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
