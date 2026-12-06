import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const value = (label: string, initial: string, help?: string) =>
  field.text(label, initial, {
    inputMode: 'decimal',
    maxLength: 40,
    placeholder: s.blank,
    ...(help ? { help } : {}),
  });

export const fields = {
  a: value(s.sideA, '', s.sideHelp),
  b: value(s.sideB, '9'),
  c: value(s.sideC, '12'),
  angleA: value(s.angleA, '40', s.angleHelp),
  angleB: value(s.angleB, ''),
  angleC: value(s.angleC, ''),
  decimals: field.number(s.decimals, 3, { min: 0, max: 10, step: 1 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
