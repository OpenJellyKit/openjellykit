import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'x-header-image',
  category: 'social',
  title: 'X Header Image',
  description:
    'Make a 1500 × 500 header for your X profile, with the area under your round profile picture marked before you upload.',
  intro:
    'The header at the top of an X profile is 1500 × 500 pixels, a 3:1 strip. Fill it with a tagline, the name of your project or a photo, and the image is laid out at exactly that size, ready to upload from your profile settings.\n\nWhat catches people out is the profile picture: it is a circle that overlaps the bottom left of the header, so a slogan that starts at the left edge loses its first word. This route aligns the text to the right, and the check image draws the circle so you can see what it will hide.',
  keywords: [
    'twitter header',
    'twitter banner',
    'profile header',
    '1500x500',
    '3:1 banner',
    'cover image',
    'profile banner',
    'header photo',
  ],
  faq: [
    {
      q: 'What size is an X header?',
      a: '1500 × 500 pixels, a 3:1 ratio. PNG and JPG are the safest formats to upload it in.',
    },
    {
      q: 'Which part does the profile picture cover?',
      a: 'A circle over the lower left, straddling the bottom edge. The check image marks it. Its size and position change a little between the app and the website, so leave some room around it.',
    },
    {
      q: 'Is anything else cut off?',
      a: 'On narrow screens X may trim a little from the top and bottom of the header to fit the space. Keep your words near the middle of the height and away from the edges.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make an X header',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'x-header', align: 'right' },
  },
});
