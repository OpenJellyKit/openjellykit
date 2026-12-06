import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  order: field.segmented(s.order, { feed: s.orderFeed, newest: s.orderNewest }, 'feed'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
