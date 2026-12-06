import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  rate: field.slider(s.rate, 1, { min: 0.5, max: 2, step: 0.1, unit: '×' }),
  pitch: field.slider(s.pitch, 1, { min: 0, max: 2, step: 0.1 }),
  volume: field.slider(s.volume, 100, { min: 0, max: 100, step: 5, unit: '%' }),
  online: field.toggle(s.online, false, { help: s.onlineHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
