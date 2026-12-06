import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  order: field.select(s.order, { stream: s.orderStream, layout: s.orderLayout }, 'stream', {
    help: s.orderHelp,
  }),
  between: field.select(
    s.between,
    { marker: s.marker, formfeed: s.formFeed, blank: s.blank },
    'marker',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
