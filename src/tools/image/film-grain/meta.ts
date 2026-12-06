import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'film-grain',
  category: 'image',
  title: 'Film Grain Effect',
  description:
    'Add analogue-style grain to a digital photo, monochrome or colour, with amount and grain size, from a subtle texture to gritty film stock.',
  intro:
    'Digital photos can look too clean. Film grain adds the fine random texture of a film negative: a little takes the plastic smoothness off skin and skies, a lot gives the gritty look of high-speed black and white stock.\n\nAmount sets how strong the grain is, grain size how coarse, and you can choose monochrome grain, which changes only brightness, or colour grain, which varies each channel separately like cheap colour film. The pattern stays the same while you adjust, so you can compare settings fairly.',
  keywords: [
    'noise',
    'analog',
    'analogue',
    'texture',
    'vintage',
    'gritty',
    'film look',
    'add noise',
  ],
  faq: [
    {
      q: 'Is the grain random each time?',
      a: 'The pattern is generated from a fixed starting number, so it stays the same while you move the sliders and the same settings always give the same result.',
    },
    {
      q: 'How strong is 100%?',
      a: 'At 100% the grain varies each pixel with a spread (standard deviation) of 40 levels out of 255. Values around 15 to 35% look like ordinary film.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add film grain',
    intent: 'edit',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'grain' } },
});
