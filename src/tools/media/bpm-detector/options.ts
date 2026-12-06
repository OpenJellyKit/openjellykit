import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  range: field.select(
    s.range,
    { '60-120': s.range60, '80-160': s.range80, '100-200': s.range100, '120-240': s.range120 },
    '80-160',
    { help: s.rangeHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
