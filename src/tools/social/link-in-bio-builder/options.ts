import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const isCustom = (v: Record<string, unknown>) => v.theme === 'custom';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  name: field.text(s.name, s.defaultName, { maxLength: 80 }),
  bio: field.text(s.bio, s.defaultBio, { multiline: true, maxLength: 300 }),
  links: field.text(s.links, s.defaultLinks, {
    multiline: true,
    maxLength: 6000,
    help: s.linksHelp,
  }),
  theme: field.select(
    s.theme,
    {
      paper: s.paper,
      midnight: s.midnight,
      sunset: s.sunset,
      forest: s.forest,
      custom: s.custom,
    },
    'paper',
  ),
  pageColor: field.color(s.pageColor, '#f6f3ee', { when: isCustom }),
  textColor: field.color(s.textColor, '#1f2328', { when: isCustom }),
  buttonColor: field.color(s.buttonColor, '#ffffff', { when: isCustom }),
  buttonTextColor: field.color(s.buttonTextColor, '#1f2328', { when: isCustom }),
  shape: field.segmented(
    s.shape,
    { rounded: s.rounded, pill: s.pill, square: s.square },
    'rounded',
  ),
  font: field.segmented(s.font, { sans: s.sans, serif: s.serif, mono: s.mono }, 'sans'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
