import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'linkedin-post-image',
  category: 'social',
  title: 'LinkedIn Post Image',
  description:
    'Create a 1200 × 627 landscape image for a LinkedIn feed post, with a headline big enough to read on a phone.',
  intro:
    'A landscape picture of 1200 × 627 pixels, roughly 1.91:1, is the shape LinkedIn uses for images shared with a link and shows in full in the feed. Use it for an announcement, a statistic, a hiring post or the cover of an article: write the headline, add a supporting line and your logo, and download.\n\nMost people read LinkedIn on a phone, where this image is shown about a third of its real width. Small print vanishes at that size, so the headline here starts large and only shrinks when it would not otherwise fit, and a warning appears if the text and background are too close in tone.',
  keywords: [
    'linkedin graphic',
    'linkedin feed image',
    '1200x627',
    '1.91:1',
    'announcement graphic',
    'hiring post',
    'article cover',
    'b2b social image',
  ],
  faq: [
    {
      q: 'What image size works best in the LinkedIn feed?',
      a: 'For a landscape image or a link preview, 1200 × 627 pixels. LinkedIn also shows square and portrait images; change the size in the list if you want one of those instead.',
    },
    {
      q: 'Will LinkedIn crop it?',
      a: 'A single 1200 × 627 image is shown whole in the feed. When you post several images together, LinkedIn arranges them in a grid and may trim the edges, so keep the main words near the middle.',
    },
    {
      q: 'Can I use it as the preview image for a link?',
      a: 'Yes. Download it and set it as the preview image on your page, or add it when LinkedIn shows the link card. It is the same 1.91:1 shape.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a LinkedIn post',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'linkedin-post' },
  },
});
