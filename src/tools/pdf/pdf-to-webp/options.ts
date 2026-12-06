import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  dpi: field.select(s.resolution, { '72': s.dpi72, '144': s.dpi144, '300': s.dpi300 }, '144'),
  quality: field.slider(s.quality, 80, { min: 1, max: 100, step: 1 }),
  fallback: field.toggle(s.fallback, true, { help: s.fallbackHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
