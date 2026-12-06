import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'stitch-screenshots-vertical',
  category: 'image',
  title: 'Stitch Screenshots Vertically',
  description:
    'Stack screenshots top to bottom into one long image, at a matched width, to share a whole chat, thread or page.',
  intro:
    'A conversation, a long article or a settings page rarely fits on one screen. Take a screenshot of each part, add them here in reading order, and get one tall image you can send or post as a single picture.\n\nThis page starts with every screenshot scaled to the width of the narrowest, so captures from the same phone stay pixel for pixel and the edges line up. The tool joins the images exactly as they are: it does not detect or trim the parts that repeat between screenshots, so crop them first if you want a seamless scroll.',
  keywords: [
    'long screenshot',
    'scrolling screenshot',
    'merge screenshots',
    'combine chat screenshots',
    'vertical collage',
    'stack screenshots',
    'join screenshots',
    'full page capture',
  ],
  faq: [
    {
      q: 'Is there a limit to how long the image can be?',
      a: 'Yes: 16,384 pixels tall, a height every browser can draw, and about 100 megapixels in all (about 16.7 on iPhones and iPads). For screenshots 1170 × 2532 pixels, a common iPhone size, that is six on a computer but five on the phone itself; a taller stack is refused with its size, so split it into two images.',
    },
    {
      q: 'Does it remove the overlap between my screenshots?',
      a: 'No. The screenshots are placed one under the other exactly as they are. If consecutive screenshots repeat a few lines, crop those lines out before stitching.',
    },
    {
      q: 'Which format should I save in?',
      a: 'PNG keeps text perfectly sharp and is the default. JPEG and WebP make a much smaller file, which helps when an app limits the upload size, at the cost of slight blur around text.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Stack screenshots',
    intent: 'organize',
    relevance: 35,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-combiner', values: { layout: 'vertical', match: 'smallest' } },
});
