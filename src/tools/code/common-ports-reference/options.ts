import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  query: field.text(s.search, '', {
    placeholder: s.searchPlaceholder,
    help: s.searchHelp,
    maxLength: 200,
  }),
  protocol: field.segmented(s.protocol, { any: s.any, tcp: s.tcp, udp: s.udp }, 'any'),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
