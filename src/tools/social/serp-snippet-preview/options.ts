import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  title: field.text(s.title, s.titleDefault, { maxLength: 300 }),
  description: field.text(s.description, s.descriptionDefault, {
    multiline: true,
    maxLength: 1000,
  }),
  url: field.text(s.url, 'https://example.com/shop/mugs/', {
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
  }),
  titleWidth: field.number(s.titleWidth, 600, {
    min: 200,
    max: 1200,
    step: 10,
    unit: s.px,
    help: s.widthHelp,
  }),
  descriptionWidth: field.number(s.descriptionWidth, 920, {
    min: 200,
    max: 2000,
    step: 10,
    unit: s.px,
  }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
