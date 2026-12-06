import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'linkedin-banner-image',
  category: 'social',
  title: 'LinkedIn Banner Image',
  description:
    'Design a 1584 × 396 LinkedIn profile background, with the text aligned away from your profile photo and the spot it covers marked.',
  intro:
    'The strip across the top of a LinkedIn profile is 1584 × 396 pixels, a wide 4:1 band that most people leave as the default blue. Put your role, what you offer or a line about your company there instead, over a gradient, a brand color or a photo.\n\nThe usual mistake is lettering that runs under the round profile photo, which sits over the lower left of the banner. This route starts with the text aligned to the right, and the check image draws a circle where the photo lands, so you can see what will be hidden before you upload.',
  keywords: [
    'linkedin background photo',
    'linkedin cover',
    'profile background',
    '1584x396',
    '4:1 banner',
    'personal brand',
    'header image',
    'company page cover',
  ],
  faq: [
    {
      q: 'What size should a LinkedIn banner be?',
      a: 'LinkedIn asks for 1584 × 396 pixels, a 4:1 ratio, for a personal profile background. Larger images are scaled down, and smaller ones look soft once stretched.',
    },
    {
      q: 'Where does my profile photo cover the banner?',
      a: 'Over the lower left, a little in from the edge. The check image draws a circle there. Its exact place shifts slightly between the website and the app, so leave a margin around it.',
    },
    {
      q: 'Why is the text on the right?',
      a: 'So that it stays clear of the profile photo. You can switch it to the centre, but avoid the left third. On phones the sides of the banner are also trimmed a little, so keep the text off the very edge.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a LinkedIn banner',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'linkedin-banner', align: 'right' },
  },
});
