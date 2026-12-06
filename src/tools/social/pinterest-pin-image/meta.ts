import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'pinterest-pin-image',
  category: 'social',
  title: 'Pinterest Pin Image',
  description:
    'Make a tall 1000 × 1500 Pinterest pin with a photo, a large headline and your brand or site name along the bottom.',
  intro:
    'Pins that get saved are tall, readable at thumbnail size and say plainly what is behind the click. Start with a 2:3 canvas of 1000 × 1500 pixels, add a photo of the recipe, room or product, write a short headline and put your blog or shop name in the small line at the foot of the pin.\n\nThe headline is centred and shrinks to fit when it runs long, and the photo can be darkened so white text stays legible over a busy picture. Without a photo, a gradient or a solid color works as a text-only pin. Save it as PNG or JPG and upload it to Pinterest yourself.',
  keywords: [
    'pin design',
    'pin template',
    'pinterest graphic',
    'tall pin',
    '1000x1500',
    '2:3 image',
    'blog pin',
    'recipe pin',
    'idea pin cover',
    'pin maker',
  ],
  faq: [
    {
      q: 'What size should a Pinterest pin be?',
      a: 'Pinterest recommends a 2:3 ratio, and 1000 × 1500 pixels is the size most people use. Much taller pins may be cut off in the home feed, so this route starts at 2:3.',
    },
    {
      q: 'Where does my brand name go?',
      a: 'Type it into the small print field. It is set in small type at the foot of the pin, which is where people expect to see whose pin it is.',
    },
    {
      q: 'Is my photo uploaded anywhere?',
      a: 'No. The photo is decoded and drawn on a canvas in this browser tab. The finished pin is saved to your device, and you post it to Pinterest yourself.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a Pinterest pin',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'pinterest-pin', align: 'center', valign: 'bottom' },
  },
});
