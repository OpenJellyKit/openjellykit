import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  format: field.segmented(s.savePagesAs, { png: 'PNG', jpeg: 'JPG' }, 'png'),
  dpi: field.select(
    s.resolution,
    {
      '72': s.n72DpiSmallScreenSize,
      '144': s.n144DpiSharpOnScreens,
      '300': s.n300DpiPrint,
    },
    '144',
  ),
  quality: field.slider(
    s.jpgQuality,
    88,
    { min: 1, max: 100, step: 1 },
    { when: (values) => values.format === 'jpeg' },
  ),
} satisfies Fields;
