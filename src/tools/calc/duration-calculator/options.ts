import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  entries: field.text(s.entries, s.sample, {
    multiline: true,
    mono: true,
    placeholder: s.entriesPlaceholder,
    help: s.entriesHelp,
    maxLength: 10_000,
  }),
  bare: field.segmented(
    s.bare,
    { seconds: s.seconds, minutes: s.minutes, hours: s.hours },
    'minutes',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
