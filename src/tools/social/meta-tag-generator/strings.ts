import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/meta-tag-generator', {
  formTitle: 'Page details',
  resultTitle: 'Meta tags',
  title: 'Page title',
  titleDefault: 'Handmade Ceramic Mugs | Clay & Kiln Studio',
  description: 'Description',
  descriptionDefault:
    'Wheel-thrown stoneware mugs glazed in small batches. Dishwasher safe, made to order and shipped in plastic-free packaging.',
  url: 'Page address (canonical)',
  urlHelp: 'The full address, starting with https://. Leave empty to skip it.',
  siteName: 'Site name',
  siteNameDefault: 'Clay & Kiln Studio',
  image: 'Share image address',
  imageHelp: 'A full address. About 1200 × 630 pixels suits most link cards.',
  imageAlt: 'Share image description',
  imageAltHelp: 'Read aloud by screen readers when the card is shown.',
  ogType: 'Open Graph type',
  website: 'Website',
  article: 'Article',
  profile: 'Profile',
  locale: 'Locale',
  localeHelp: 'Language and region, such as en_US or fr_FR. Leave empty to skip it.',
  twitterCard: 'Card size',
  summary: 'Small image',
  largeImage: 'Large image',
  twitterSite: 'Site account',
  twitterCreator: 'Author account',
  handleHelp: 'An @handle, or leave empty.',
  robots: 'Search engines',
  robotsIndex: 'Index and follow links',
  robotsNoindex: 'Do not index, follow links',
  robotsNofollow: 'Index, do not follow links',
  robotsNone: 'Do not index or follow',
  robotsOmit: 'Leave out (same as index)',
  basics: 'Include charset and viewport',
  repeatTwitter: 'Repeat title, description and image as twitter: tags',
  repeatTwitterHelp: 'Cards read the Open Graph tags when these are missing.',
  download: 'Download',
  noTitle: 'Enter a page title.',
  badUrl: (what: string) => `The ${what} must be a full address starting with http:// or https://.`,
  urlWhat: 'page address',
  imageWhat: 'image address',
  badHandle: (handle: string) =>
    `"${handle}" is not an account handle. Use up to 15 letters, digits or underscores, with or without the @.`,
  badLocale: (locale: string) =>
    `"${locale}" is not a locale. Write a language and region joined by an underscore, such as en_US.`,
  tagCount: (count: number) => `${pluralize(count, 'tag')} ready to paste into the head`,
  titleLength: (count: number) =>
    `The title is ${pluralize(count, 'character')} long. Search results usually show around the first 60, so the end may be cut off.`,
  descriptionLong: (count: number) =>
    `The description is ${pluralize(count, 'character')} long. Search results usually show around 150 to 160, so the end may be cut off.`,
  descriptionShort: (count: number) =>
    `The description is only ${pluralize(count, 'character')} long. A sentence or two (70 to 160 characters) gives people more reason to click.`,
  noDescription:
    'There is no description, so search engines and link cards will pick text from the page themselves.',
  noImage: 'There is no share image, so most link cards will show text only.',
  noAlt: 'The share image has no description for people using screen readers.',
  smallCardImage:
    'The large image card needs a share image. Without one, it shows as a small text card.',
  titleChars: 'Title characters',
  descriptionChars: 'Description characters',
  html: 'HTML',
});
