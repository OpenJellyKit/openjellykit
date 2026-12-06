import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const choices = {
  georgia: s.georgia,
  times: s.times,
  palatino: s.palatino,
  baskerville: s.baskerville,
  uiSerif: s.uiSerif,
  system: s.system,
  helvetica: s.helvetica,
  verdana: s.verdana,
  trebuchet: s.trebuchet,
  gill: s.gill,
  rounded: s.rounded,
  mono: s.mono,
  custom: s.custom,
} as const;

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  heading: field.select(s.heading, choices, 'georgia'),
  headingCustom: field.text(s.headingCustom, '', {
    maxLength: 300,
    help: s.customHelp,
    when: (values) => values.heading === 'custom',
  }),
  weight: field.segmented(s.weight, { '400': s.regular, '600': s.semibold, '700': s.bold }, '700'),
  body: field.select(s.body, choices, 'system'),
  bodyCustom: field.text(s.bodyCustom, '', {
    maxLength: 300,
    help: s.customHelp,
    when: (values) => values.body === 'custom',
  }),
  layout: field.segmented(
    s.layout,
    { article: s.article, landing: s.landing, card: s.card },
    'article',
  ),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
