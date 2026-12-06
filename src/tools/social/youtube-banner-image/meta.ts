import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'youtube-banner-image',
  category: 'social',
  title: 'YouTube Banner Image',
  description:
    'Design 2560 × 1440 YouTube channel art with the bands shown on TVs, computers, tablets and phones marked on a check image.',
  intro:
    'YouTube asks for channel banner art at 2560 × 1440 pixels, a 16:9 picture, but only a TV shows all of it. Computers show a wide band through the middle, tablets a narrower one, and phones only the central 1546 × 423 pixels.\n\nThat is the part people get wrong: a channel name placed anywhere outside the centre disappears for most viewers. Here the headline and the line under it are wrapped to fit inside that central area, and the check image outlines each band, so the background can run to the edges while the words stay where everyone sees them.',
  keywords: [
    'channel art',
    'youtube header',
    'channel banner',
    '2560x1440',
    'banner safe area',
    'youtube cover',
    'channel art template',
    'tv safe area',
  ],
  faq: [
    {
      q: 'What size is YouTube channel art?',
      a: '2560 × 1440 pixels, a 16:9 image, at no more than 6 MB. YouTube will not take a banner smaller than 2048 × 1152.',
    },
    {
      q: 'What will people see on a phone?',
      a: 'Only the middle 1546 × 423 pixels, the band YouTube calls the safe area. Computers show the full width of that band and tablets a little more than phones. The text here is kept inside the safe area.',
    },
    {
      q: 'Will my file be under the 6 MB limit?',
      a: 'A gradient or solid background is small in any format. With a detailed photo the PNG can be large; if YouTube refuses it, download the JPG instead.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a YouTube banner',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'youtube-banner', align: 'center' },
  },
});
