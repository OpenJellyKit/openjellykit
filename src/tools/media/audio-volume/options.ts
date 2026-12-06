import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  change: field.number(s.change, 6, { min: -60, max: 40, step: 0.5, unit: s.db }),
  fadeIn: field.number(s.fadeIn, 0, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  fadeOut: field.number(s.fadeOut, 0, { min: 0, max: 600, step: 0.1, unit: s.seconds }),
  stopOnClip: field.toggle(s.stopOnClip, true, { help: s.stopOnClipHelp }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
