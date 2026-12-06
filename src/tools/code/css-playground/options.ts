import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  page: field.select(s.page, { article: s.article, form: s.form, cards: s.cards }, 'article'),
  width: field.segmented(s.width, { fill: s.fill, tablet: s.tablet, phone: s.phone }, 'fill'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
