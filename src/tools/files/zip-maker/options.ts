import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  name: field.text(s.archiveName, 'archive', { placeholder: s.archive }),
  level: field.select(
    s.compression,
    { normal: s.normal, max: s.smallestFileSlower, store: s.noneFastest },
    'normal',
  ),
} satisfies Fields;
