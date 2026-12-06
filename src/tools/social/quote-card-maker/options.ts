import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const isGradient = (v: Record<string, unknown>) => v.background === 'gradient';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  quote: field.text(s.quote, s.defaultQuote, { multiline: true, maxLength: 600 }),
  author: field.text(s.author, s.defaultAuthor, { maxLength: 80 }),
  detail: field.text(s.detail, s.defaultDetail, { maxLength: 80 }),
  size: field.select(
    s.size,
    {
      square: s.square,
      portrait: s.portrait,
      story: s.story,
      landscape: s.landscape,
      link: s.link,
    },
    'square',
  ),
  style: field.select(
    s.style,
    {
      classic: s.classic,
      modern: s.modern,
      editorial: s.editorial,
      typewriter: s.typewriter,
      poster: s.poster,
    },
    'classic',
  ),
  textSize: field.slider(
    s.textSize,
    100,
    { min: 50, max: 150, step: 5, unit: '%' },
    { help: s.textSizeHelp },
  ),
  quoteMarks: field.toggle(s.quoteMarks, true, { help: s.quoteMarksHelp }),
  background: field.segmented(s.background, { gradient: s.gradient, solid: s.solid }, 'gradient', {
    help: s.backgroundHelp,
  }),
  color1: field.color(s.color1, '#1f2a44'),
  color2: field.color(s.color2, '#5b3a72', { when: isGradient }),
  textColor: field.color(s.textColor, '#ffffff'),
  accentColor: field.color(s.accentColor, '#f2b84b'),
  darken: field.slider(
    s.darken,
    45,
    { min: 0, max: 90, step: 5, unit: '%' },
    { help: s.darkenHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
