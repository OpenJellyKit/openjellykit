import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'social-image-size-guide',
  category: 'social',
  title: 'Social Media Image Size Guide',
  description:
    'Look up the pixel sizes and shapes for posts, stories, covers and profile photos on each platform, and download a blank template.',
  intro:
    'One table of the image and video sizes the main platforms use: Instagram, Facebook, X, LinkedIn, YouTube, TikTok and Pinterest. Each row gives the size in pixels, the shape as a ratio and a tip about what gets cropped or covered. Filter by platform, or by posts, stories and video, or profiles and covers.\n\nPick any size to download a blank PNG template at exactly that size, with a light grid, and with the safe area or the circle crop marked where the platform has one. The sizes were reviewed in 2026; platforms change them from time to time, so check before a large campaign.',
  keywords: [
    'image dimensions',
    'instagram size',
    'story size',
    'youtube banner size',
    'linkedin banner size',
    'cover photo size',
    'profile picture size',
    'aspect ratio',
    'post dimensions',
    'thumbnail size',
    'cheat sheet',
  ],
  related: [
    'social/social-image-resizer',
    'social/social-image-maker',
    'social/short-video-safe-zones',
    'social/youtube-banner-image',
    'social/profile-picture-maker',
    'social/instagram-grid-planner',
  ],
  howItWorks: [
    'The table is built into the page; filtering it is instant and works offline.',
    'Ratios are rounded to the shape people know (1.91:1 rather than 40:21), and every ratio is checked against its pixel size.',
    'A template is drawn in your browser at the exact size: a pale background, a grid, the size written in the middle, and the safe area or circle crop in orange where one applies.',
  ],
  faq: [
    {
      q: 'Can I upload a larger image than the size listed?',
      a: 'Usually yes, as long as the shape is the same: a 2160 × 2700 portrait post is scaled down to 1080 × 1350 and can look sharper on high-density screens. A different shape is cropped, so match the ratio first.',
    },
    {
      q: 'What is a safe area?',
      a: 'The part of the image that every device shows without anything on top of it. On a YouTube banner it is the middle 1546 × 423 px; on a story it is everything but the top and bottom 250 px, where the app draws the profile name and the reply box.',
    },
    {
      q: 'How current are these sizes?',
      a: 'They were reviewed in 2026. Platforms rarely announce changes, and some show different crops on phones and computers, so treat the table as a reliable starting point and check the platform’s help pages before paid campaigns.',
    },
    {
      q: 'Are the templates sent from a server?',
      a: 'No. Each template is drawn in this page when you press the button and saved straight to your device.',
    },
  ],
  produces: { kinds: ['image/png'] },
});
