import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  voice: field.toggle(s.voice, true, { help: s.voiceHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
