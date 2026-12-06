import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  color: field.text(s.color, '#0b7c78', {
    mono: true,
    placeholder: s.n0b7c78Rgb11124120,
    help: s.anyCssColorHex,
  }),
} satisfies Fields;
