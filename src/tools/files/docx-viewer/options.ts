import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  pageBreaks: field.segmented(
    s.pageBreaks,
    { saved: s.breaksAsSaved, manual: s.breaksManual },
    'saved',
  ),
  headersFooters: field.toggle(s.headersFooters, true),
  notes: field.toggle(s.notes, true),
  zoom: field.select(
    s.zoom,
    {
      fit: s.fitWidth,
      '50': s.percent('50'),
      '75': s.percent('75'),
      '100': s.percent('100'),
      '125': s.percent('125'),
      '150': s.percent('150'),
    },
    'fit',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
