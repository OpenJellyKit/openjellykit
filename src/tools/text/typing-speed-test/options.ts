import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  duration: field.segmented(
    s.duration,
    { '15': s.seconds15, '30': s.seconds30, '60': s.minute1, '120': s.minutes2 },
    '60',
  ),
  source: field.segmented(s.source, { passages: s.passages, custom: s.custom }, 'passages'),
  customText: field.text(s.customText, '', {
    multiline: true,
    maxLength: 5000,
    placeholder: s.customPlaceholder,
    help: s.customHelp,
    when: (values) => values.source === 'custom',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
