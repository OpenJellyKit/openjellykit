import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/open-graph-preview', {
  inputTitle: 'HTML',
  inputLabel: 'HTML of the page or its head',
  inputPlaceholder:
    'Paste the page source, or just the <head> with its <meta> tags. View the source of a page with Ctrl+U (Option+Cmd+U on a Mac).',
  openFile: 'Open an HTML file',
  loadSample: 'Load sample',
  clear: 'Clear',
  previewsTitle: 'Previews',
  tagsTitle: 'What was found',
  emptyTitle: 'Nothing to preview yet',
  emptyHint: 'Paste HTML or open a file to see how its link card may look.',
  feed: 'Feed post, large image',
  chat: 'Chat message',
  search: 'Search result',
  imagePlaceholder: (address: string) => `Image not loaded: ${address}`,
  noImage: 'No image',
  imageNote:
    'Images are not loaded: this tool makes no network requests. The grey area shows where the image would sit and its usual shape.',
  cardLabel: (layout: string, title: string) => `${layout}: ${title}`,
  untitled: 'Untitled page',
  unknownSite: 'unknown site',

  field: 'Field',
  value: 'Value',
  source: 'Taken from',
  title: 'Title',
  description: 'Description',
  image: 'Image',
  url: 'Address',
  siteName: 'Site name',
  type: 'Type',
  card: 'Card',
  notSet: 'Not set',
  allTags: (count: number) => `All ${pluralize(count, 'tag')}`,
  shownOf: (shown: number, total: number) => `The first ${shown} of ${total} tags are listed.`,
  found: (count: number) => `${pluralize(count, 'tag')} found`,

  nothingFound:
    'No title or meta tags were found. Paste the HTML source of the page, including its <head>, not the text you see on screen.',
  missingOgTitle: 'There is no og:title, so cards fall back to the page title.',
  missingOgDescription:
    'There is no og:description, so cards fall back to the meta description, or show none.',
  missingImage: 'There is no og:image, so most cards show text only or a small placeholder.',
  missingUrl:
    'There is no og:url or canonical link, so shares of different addresses for this page may be counted separately.',
  relative: (tag: string, address: string) =>
    `${tag} is "${address}", which is not a full address. Crawlers fetch it on their own and need the whole address, starting with https://.`,
  smallImage: (width: number, height: number) =>
    `The image is declared as ${width} × ${height} pixels. Large cards usually need at least 600 × 315; about 1200 × 630 looks sharp.`,
  noAlt: 'The image has no og:image:alt, so screen readers have nothing to say about it.',
  longTitle: (count: number) =>
    `The title is ${pluralize(count, 'character')} long; most cards show about the first 60 to 70.`,
  noCard: 'There is no twitter:card tag, so cards that read it use the small layout.',

  sample: [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8">',
    '  <title>Glazing Day at the Studio | Clay &amp; Kiln</title>',
    '  <meta name="description" content="Notes from a day of dipping, pouring and layering glazes, with the recipes we keep coming back to.">',
    '  <link rel="canonical" href="https://example.com/journal/glazing-day/">',
    '  <meta property="og:type" content="article">',
    '  <meta property="og:site_name" content="Clay &amp; Kiln Journal">',
    '  <meta property="og:title" content="Glazing Day at the Studio">',
    '  <meta property="og:description" content="Dipping, pouring and layering: notes from a day of glazing, and the three recipes we use most.">',
    '  <meta property="og:url" content="https://example.com/journal/glazing-day/">',
    '  <meta property="og:image" content="https://example.com/images/glazing-day-1200x630.jpg">',
    '  <meta property="og:image:width" content="1200">',
    '  <meta property="og:image:height" content="630">',
    '  <meta property="og:image:alt" content="Rows of mugs drying on a wooden shelf after glazing">',
    '  <meta name="twitter:card" content="summary_large_image">',
    '</head>',
    '<body></body>',
    '</html>',
  ].join('\n'),
});
