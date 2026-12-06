import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'open-graph-image-maker',
  category: 'social',
  title: 'Open Graph Image Maker',
  description:
    'Make a 1200 × 630 link preview card with a title, subtitle and logo, ready to use as the og:image of a page.',
  intro:
    'When someone pastes a link into a chat, a post or an email, most apps show a card built from the page’s og:image. This tool designs that card at 1200 × 630 pixels: type the page title and a short line under it, add your logo and web address, and choose a gradient, a flat color or a photo behind them.\n\nA check image marks the middle square that some chat apps crop the card to, so the important words stay visible everywhere. Save it as PNG or JPG and point your og:image and twitter:image tags at the file.',
  keywords: [
    'og image',
    'og:image',
    'link preview',
    'social card',
    'twitter card image',
    'share image',
    'meta image',
    'blog header',
    'preview thumbnail',
    'seo image',
  ],
  faq: [
    {
      q: 'Why 1200 × 630 pixels?',
      a: 'It is the 1.91 to 1 shape that Facebook, LinkedIn, X and most chat apps use for large link previews, and it is big enough to stay sharp on high-density screens. Smaller cards are scaled up and can look soft.',
    },
    {
      q: 'How do I put the image on my website?',
      a: 'Upload the downloaded file with the rest of your site, then add a meta tag with property og:image and the full address of the file to the head of the page. Many site builders have a social image field that does the same.',
    },
    {
      q: 'Why is the middle square marked?',
      a: 'Some messaging apps show link previews as a small square cut from the centre of the card. Keeping the title inside that square means it still reads there.',
    },
    {
      q: 'Should I save PNG or JPG?',
      a: 'PNG keeps text and logos crisp. JPG makes a smaller file when the background is a photo. Either works as an og:image.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a link preview image',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'link-preview', align: 'center' },
  },
});
