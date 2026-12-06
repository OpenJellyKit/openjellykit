import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'x-post-image',
  category: 'social',
  title: 'X Post Image',
  description:
    'Build a 1600 × 900 image for a post on X, in the 16:9 shape the timeline shows without cutting it down.',
  intro:
    'An image attached to a post on X is shown whole in the timeline when it is 16:9, so 1600 × 900 pixels is a safe shape for a quote, a chart title, a launch announcement or an event date. Write the headline and the line underneath, pick the background, and the text is centred and sized for a landscape frame.\n\nTrouble usually starts when an image is cropped to fit: a tall or square picture can lose its top and bottom in the preview, and so can each picture in a post with two or more. Keep a single 16:9 image per post when the words matter, and keep the words away from the edges.',
  keywords: [
    'twitter image',
    'tweet image',
    'twitter post size',
    '1600x900',
    '16:9 image',
    'timeline image',
    'quote graphic',
    'in-stream photo',
  ],
  faq: [
    {
      q: 'What image size should I use on X?',
      a: '1600 × 900 pixels, a 16:9 ratio, appears in full in the timeline on both phones and computers.',
    },
    {
      q: 'Why does X sometimes crop my picture?',
      a: 'When several images share one post, each is cut to fit its place in a grid, and very tall images are trimmed in the preview. A single 16:9 image avoids both.',
    },
    {
      q: 'Is there a safe area for this size?',
      a: 'There are no buttons or profile picture over a post image, so no zone is shaded. Leave a margin of a few percent anyway: the corners of the preview are rounded.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make an X post',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'x-post', align: 'center' },
  },
});
