import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  count: field.number(s.count, 16, { min: 1, max: 100, step: 1, help: s.countHelp }),
  columns: field.number(s.columns, 4, { min: 1, max: 10, step: 1 }),
  size: field.select(
    s.size,
    {
      '160': s.widthPx(160),
      '240': s.widthPx(240),
      '320': s.widthPx(320),
      '480': s.widthPx(480),
      '640': s.widthPx(640),
    },
    '320',
  ),
  labels: field.toggle(s.labels, true),
  header: field.toggle(s.header, true),
  theme: field.segmented(s.theme, { light: s.light, dark: s.dark }, 'light'),
  format: field.segmented(s.format, { jpeg: 'JPEG', png: 'PNG' }, 'jpeg'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
