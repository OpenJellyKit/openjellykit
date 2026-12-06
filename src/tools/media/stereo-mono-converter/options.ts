import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.select(
    s.mode,
    { mono: s.mono, stereo: s.stereo, swap: s.swap, left: s.left, right: s.right },
    'mono',
  ),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
