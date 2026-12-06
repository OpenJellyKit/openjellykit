import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  kind: field.select(
    s.kind,
    { protan: s.protan, deutan: s.deutan, tritan: s.tritan, achroma: s.achroma },
    'deutan',
  ),
  severity: field.slider(
    s.severity,
    100,
    { min: 0, max: 100, step: 5, unit: '%' },
    { help: s.severityHelp },
  ),
  layout: field.segmented(s.layout, { side: s.side, simulated: s.simulated }, 'side'),
  palette: field.text(s.palette, '#0b7c78 #e4572e #f3a712 #4c9f38 #29335c #c2185b', {
    multiline: true,
    mono: true,
    maxLength: 2000,
    placeholder: s.palettePlaceholder,
    help: s.paletteHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Kind = Options['kind'];
