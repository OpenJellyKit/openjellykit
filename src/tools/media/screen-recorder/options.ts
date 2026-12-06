import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  systemAudio: field.toggle(s.systemAudio, true, { help: s.systemAudioHelp }),
  microphone: field.toggle(s.microphone, false, { help: s.microphoneHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
