import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  background: field.segmented(
    s.background,
    { checker: s.checker, light: s.light, dark: s.dark },
    'checker',
  ),
  zoom: field.select(
    s.zoom,
    {
      fit: s.fit,
      '25': s.percent('25'),
      '50': s.percent('50'),
      '100': s.percent('100'),
      '200': s.percent('200'),
      '400': s.percent('400'),
      '800': s.percent('800'),
    },
    'fit',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
