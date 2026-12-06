import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'instagram-post-image',
  category: 'social',
  title: 'Instagram Post Image',
  description:
    'Design a square 1080 × 1080 Instagram post with a bold headline over a gradient, a solid color or your own photo.',
  intro:
    'Quote cards, announcements, tips and carousel covers all start as a square. Type your headline and a supporting line, choose the background, drop in a logo or your handle, and the post is laid out at 1080 × 1080 pixels with the text sized to fit.\n\nInstagram’s profile grid now shows posts as 3:4 tiles, trimming the left and right edges of a square. The check image marks that strip so nothing important is lost on your profile page. Need a taller portrait post or a story instead? Change the size and the design follows.',
  keywords: [
    'ig post',
    'insta post template',
    'quote card',
    'carousel cover',
    'square post',
    'instagram template',
    'feed post',
    'announcement graphic',
    '1080x1080',
  ],
  faq: [
    {
      q: 'Is 1080 × 1080 still the right size for Instagram?',
      a: 'Yes for square posts: Instagram stores them at 1080 pixels wide. Portrait posts at 1080 × 1350 take more room in the feed; choose that size from the list if you prefer it.',
    },
    {
      q: 'Why are the sides of my post marked?',
      a: 'Your profile grid shows each post as a 3:4 tile, so about an eighth of a square is hidden on each side there. The post itself still appears whole in the feed.',
    },
    {
      q: 'Can I make a whole carousel?',
      a: 'Make each slide in turn: change the headline, download, and repeat. Your colors and layout stay as they are between slides while the tab is open.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make an Instagram post',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'instagram-square', align: 'center' },
  },
});
