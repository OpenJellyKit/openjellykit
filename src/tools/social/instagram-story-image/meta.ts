import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'instagram-story-image',
  category: 'social',
  title: 'Instagram Story Image',
  description:
    'Lay out a full-screen 1080 × 1920 Instagram story or reel cover, with the strips the app covers marked so your words stay readable.',
  intro:
    'Stories and reels fill a phone screen top to bottom, in a 9:16 frame of 1080 × 1920 pixels. Write a headline and a short line underneath, choose a gradient, a solid color or a photo of your own, and the text is centred and sized for a tall, narrow screen.\n\nThe mistake most stories make is putting words where Instagram puts its own: your name and the progress bars sit across the top, and the reply field and buttons across the bottom. The check image shades about 250 pixels at the top and 340 at the bottom, and the text is kept between them.',
  keywords: [
    'ig story',
    'insta story template',
    'reel cover',
    'story background',
    '9:16 image',
    '1080x1920',
    'vertical post',
    'story safe zone',
    'announcement story',
  ],
  faq: [
    {
      q: 'What size is an Instagram story?',
      a: '1080 × 1920 pixels, a 9:16 ratio that fills a phone screen. Reels use the same frame, so the same image works as a reel cover.',
    },
    {
      q: 'Why is my text kept away from the top and bottom?',
      a: 'Instagram draws your profile name and the progress bars over the top of a story and the reply field over the bottom. The text here is laid out in the band between them, and the check image shades the covered strips.',
    },
    {
      q: 'Does it mark the crop of a reel cover on my profile grid?',
      a: 'No. The guides show the strips covered while a story plays. On the profile grid a reel cover is cut down to a shorter, middle part of the frame, so keep the headline near the centre as this layout does.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make an Instagram story',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'instagram-story', align: 'center' },
  },
});
