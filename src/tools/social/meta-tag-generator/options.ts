import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The form. Kept here, free of React, so a preset route can be checked against it. */
export const fields = {
  title: field.text(s.title, s.titleDefault, { maxLength: 300 }),
  description: field.text(s.description, s.descriptionDefault, {
    multiline: true,
    maxLength: 2000,
  }),
  url: field.text(s.url, 'https://example.com/mugs/', {
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
    help: s.urlHelp,
  }),
  siteName: field.text(s.siteName, s.siteNameDefault, { maxLength: 200 }),
  image: field.text(s.image, 'https://example.com/images/mugs-1200x630.jpg', {
    mono: true,
    inputMode: 'url',
    maxLength: 2048,
    help: s.imageHelp,
  }),
  imageAlt: field.text(s.imageAlt, '', { maxLength: 420, help: s.imageAltHelp }),
  ogType: field.select(
    s.ogType,
    { website: s.website, article: s.article, profile: s.profile },
    'website',
  ),
  locale: field.text(s.locale, '', { mono: true, maxLength: 20, help: s.localeHelp }),
  twitterCard: field.segmented(
    s.twitterCard,
    { summary_large_image: s.largeImage, summary: s.summary },
    'summary_large_image',
  ),
  twitterSite: field.text(s.twitterSite, '', { mono: true, maxLength: 40, help: s.handleHelp }),
  twitterCreator: field.text(s.twitterCreator, '', {
    mono: true,
    maxLength: 40,
    help: s.handleHelp,
  }),
  robots: field.select(
    s.robots,
    {
      omit: s.robotsOmit,
      index: s.robotsIndex,
      noindex: s.robotsNoindex,
      nofollow: s.robotsNofollow,
      none: s.robotsNone,
    },
    'omit',
  ),
  basics: field.toggle(s.basics, false),
  repeatTwitter: field.toggle(s.repeatTwitter, false, { help: s.repeatTwitterHelp }),
} satisfies Fields;

export type Inputs = FieldValues<typeof fields>;
