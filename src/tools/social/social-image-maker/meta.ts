import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'social-image-maker',
  category: 'social',
  title: 'Social Image Maker',
  description:
    'Design post images, banners and link previews for every major network from one template: background, headline, subtitle and logo.',
  intro:
    'Write a headline and a subtitle, pick a gradient, a solid color or your own photo for the background, add a logo, and the image is laid out for you at the exact size each network expects. Long text shrinks to fit, and the tool tells you when it cannot.\n\nSwitch between Instagram, X, Facebook, LinkedIn, YouTube, Pinterest and link preview sizes without starting again, and see on a separate check image where each platform crops the picture or covers it with its own buttons. Download one PNG, JPG or WebP, or every size at once in a ZIP.',
  keywords: [
    'post image',
    'quote card',
    'banner maker',
    'thumbnail maker',
    'story template',
    'safe zone',
    'twitter header',
    'og image',
    'cover photo',
    'graphic designer',
    'text on image',
    'gradient background',
  ],
  related: [
    'social/open-graph-image-maker',
    'social/instagram-post-image',
    'social/youtube-thumbnail-image',
    'social/social-image-resizer',
    'design/css-gradient-generator',
    'image/image-resizer',
  ],
  howItWorks: [
    'Everything is drawn on a canvas in your browser. Your photo and logo are decoded on this device and never leave it.',
    'Text is wrapped to the width of the safe area for the chosen size, then shrunk step by step until it fits. Past about a third of its natural size the end is cut off with an ellipsis and a warning appears.',
    'A photo is scaled to cover the whole image and centred, with an optional dark layer so white text stays readable. Without a photo the gradient or solid color is used.',
    'The safe-area check is a second, smaller picture with the zones drawn on top, so the guides never end up in the file you download.',
  ],
  faq: [
    {
      q: 'Are the safe areas exact?',
      a: 'They are approximations of where each platform currently crops the picture or puts its own buttons and profile photo. The YouTube banner zones follow YouTube’s published dimensions; the others are measured from typical layouts, which change from time to time.',
    },
    {
      q: 'Which fonts can I use?',
      a: 'A sans-serif, a serif and a monospaced font, taken from the fonts already installed on your device. That means the same design can look slightly different on another computer or phone; download the image rather than sharing the link if the exact look matters.',
    },
    {
      q: 'Does the link keep my design?',
      a: 'The address keeps the text and the settings, so you can bookmark or share a layout. The photo and logo stay only in this tab and must be added again.',
    },
    {
      q: 'How large can my photo and logo be?',
      a: 'Each file can be up to 50 MB. A custom size can be from 100 to 4096 pixels a side, which every current browser, including Safari on iPhone, can draw.',
    },
    {
      q: 'Why does the text color warning appear?',
      a: 'When the contrast between the text and the background color is below 3 to 1, many people will struggle to read it, especially on a phone in daylight. Pick a darker background or a lighter text color until the warning goes.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a social post',
    intent: 'create',
    relevance: 25,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp', 'application/zip'] },
  limits: { maxInputBytes: 50 * 1024 * 1024 },
});
