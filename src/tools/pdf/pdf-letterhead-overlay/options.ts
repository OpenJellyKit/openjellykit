import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  layer: field.segmented(s.layer, { under: s.under, over: s.over }, 'under', {
    help: s.layerHelp,
  }),
  pages: field.select(s.pages, { all: s.allPages, first: s.firstPage, rest: s.restPages }, 'all'),
  placement: field.select(s.placement, { fit: s.fit, stretch: s.stretch, actual: s.actual }, 'fit'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
