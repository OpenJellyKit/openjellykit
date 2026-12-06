import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  count: field.slider(s.colors, 6, { min: 2, max: 16, step: 1 }),
  method: field.segmented(s.method, { kmeans: s.kmeans, 'median-cut': s.medianCut }, 'kmeans', {
    help: s.methodHelp,
  }),
  order: field.select(
    s.order,
    { share: s.byShare, lightness: s.byLightness, hue: s.byHue },
    'share',
  ),
  format: field.select(
    s.exportAs,
    {
      hex: s.hexList,
      css: s.css,
      scss: s.scss,
      tailwind4: s.tailwind4,
      tailwind3: s.tailwind3,
      json: s.json,
    },
    'hex',
  ),
  name: field.text(s.name, 'palette', {
    maxLength: 40,
    mono: true,
    help: s.nameHelp,
    when: (values) => values.format !== 'hex',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
