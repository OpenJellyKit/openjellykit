import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-filters',
  category: 'image',
  title: 'Photo Filters',
  description:
    'Give a photo a ready-made look (noir, warm, matte, fade or vivid) and dial its intensity from subtle to full.',
  intro:
    'Five looks, each a fixed recipe of contrast, saturation, warmth and tone curve. Noir turns the photo into punchy black and white. Warm adds a golden cast. Matte lifts the shadows and softens the highlights for a flat, printed feel. Fade washes the colour out like an old print. Vivid boosts colour and contrast.\n\nThe intensity slider blends the look with your original, so 30% gives a hint of it and 100% the whole recipe. The full-size photo is processed in your browser and saved as PNG, JPEG or WebP.',
  keywords: [
    'instagram filter',
    'noir',
    'matte look',
    'faded',
    'vintage',
    'warm tone',
    'vivid colours',
    'color grading',
    'preset',
    'film look',
  ],
  faq: [
    {
      q: 'What exactly does each look change?',
      a: 'Noir: black and white with 25% more contrast and an S-curve. Warm: red up and blue down by 16 levels, slightly more saturation. Matte: shadows lifted to 30 and highlights capped at 240. Fade: 40% less saturation, shadows lifted to 45. Vivid: 40% more saturation and 15% more contrast.',
    },
    {
      q: 'Can I make my own look?',
      a: 'Not on this page: the five recipes are fixed, and only their strength changes. Other effects such as gamma, tint and black and white are in the same tool under Effect.',
    },
    {
      q: 'Does the filter work on a PNG with transparency?',
      a: 'Yes. Only colour changes; transparent areas stay transparent if you save as PNG or WebP. JPEG has no transparency and fills it with black.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Apply a filter',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'look', look: 'matte' } },
});
