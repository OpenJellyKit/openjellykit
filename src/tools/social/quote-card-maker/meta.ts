import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'quote-card-maker',
  category: 'social',
  title: 'Quote Card Maker',
  description:
    'Turn a quote into a shareable image with a typography style, a color or photo background and an author line.',
  intro:
    'Type a quote and who said it, choose one of five typography styles (classic serif, modern sans, editorial, typewriter or bold poster) and a card size for a feed, a story or a link preview. The quote is fitted to the card automatically: it is set as large as it can be and made smaller only as far as it needs to be.\n\nPut it on a gradient, a flat color or your own photo, darkened so the words stay readable, and pick the text and accent colors. The tool warns you when the text would be hard to read or too long to fit, and saves the card as PNG, JPG or WebP.',
  keywords: [
    'quote image',
    'quote generator',
    'quote graphic',
    'instagram quote',
    'quote poster',
    'testimonial image',
    'typography card',
    'saying image',
    'inspirational quote',
  ],
  related: [
    'social/social-image-maker',
    'social/open-graph-image-maker',
    'social/instagram-story-image',
    'social/social-image-size-guide',
    'social/fancy-text-generator',
    'social/caption-formatter',
  ],
  howItWorks: [
    'The card is drawn on a canvas in your browser at the exact pixel size you choose; nothing is uploaded.',
    'The quote is wrapped at word boundaries and shrunk in small steps until the quote, its marks and the author line fit inside the margins. A word too long for a line is broken where it must be.',
    'Each typography style sets the typeface, weight, alignment, line spacing and how the quote is marked: a large opening mark, an accent bar or quotation marks around the text.',
    'The fonts are ones your device already has (such as Georgia or the system sans serif), so the card can look slightly different from one device to another.',
  ],
  faq: [
    {
      q: 'Can I use my own photo as the background?',
      a: 'Yes. Add a photo and it fills the card, cropped from the middle to the card’s shape. Use “Darken photo” to keep white text readable on a bright picture.',
    },
    {
      q: 'Why does my long quote look small?',
      a: 'The tool makes the text smaller until everything fits. If it reaches the smallest readable size and still does not fit, you see a warning: shorten the quote or choose a taller card, such as the portrait or story size.',
    },
    {
      q: 'Can I quote someone else on social media?',
      a: 'Short quotes with the author credited are common, but rules on using other people’s words differ by country and by platform. Credit the author in the byline and check before using a quote in an advert.',
    },
    {
      q: 'Which format should I download?',
      a: 'PNG keeps text crisp and works everywhere. JPG makes a smaller file, which helps with a photo background. WebP is smaller still, but some browsers, Safari among them, cannot save it; the tool tells you if yours cannot.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Use as quote background',
    intent: 'create',
    relevance: 5,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
