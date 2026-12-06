import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/quote-card-maker', {
  quote: 'Quote',
  defaultQuote:
    'Small steps, taken every day, will carry you further than a perfect plan that never leaves the drawer.',
  author: 'Author',
  defaultAuthor: 'Mara Ellis',
  detail: 'Role or source (optional)',
  defaultDetail: 'Community gardener',
  size: 'Size',
  square: 'Square post, 1080 × 1080',
  portrait: 'Portrait post, 1080 × 1350',
  story: 'Story, 1080 × 1920',
  landscape: 'Landscape post, 1600 × 900',
  link: 'Link preview, 1200 × 630',
  style: 'Typography',
  classic: 'Classic serif',
  modern: 'Modern sans',
  editorial: 'Editorial',
  typewriter: 'Typewriter',
  poster: 'Bold poster',
  textSize: 'Text size',
  textSizeHelp: 'The quote is fitted to the card; this sets how large it may grow.',
  quoteMarks: 'Quotation marks',
  quoteMarksHelp: 'Modern sans shows an accent bar instead.',
  background: 'Background',
  gradient: 'Gradient',
  solid: 'Solid color',
  backgroundHelp: 'A photo, if you add one, replaces the color.',
  color1: 'Main color',
  color2: 'Second color',
  textColor: 'Text color',
  accentColor: 'Accent color',
  darken: 'Darken photo',
  darkenHelp: 'Only used with a photo, to keep the words readable.',

  chooseBackground: 'Add a background photo (optional)',
  alt: (quote: string, author: string) =>
    author ? `Quote card: “${quote}” by ${author}` : `Quote card: “${quote}”`,
  byline: (author: string, detail: string) =>
    author && detail ? `— ${author}, ${detail}` : `— ${author || detail}`,
  openQuote: '“',
  closeQuote: '”',
  wrapped: (quote: string) => `“${quote}”`,

  emptyQuote: 'Type a quote to make a card.',
  tooLong: 'The quote does not fit at a readable size. Shorten it, or choose a taller card.',
  lowContrast: (ratio: string) =>
    `The text and background have a contrast of ${ratio}:1, which is hard to read. Aim for 4.5:1 or more.`,
});
