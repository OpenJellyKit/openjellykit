import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(s.output, { hex: s.hex, base64: s.base64 }, 'hex'),
  uppercase: field.toggle(s.uppercase, false, { when: (values) => values.format === 'hex' }),
  expected: field.text(s.compareWithOptional, '', {
    mono: true,
    placeholder: s.pasteAPublishedChecksum,
  }),
} satisfies Fields;
