import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'facebook-cover-image',
  category: 'social',
  title: 'Facebook Cover Image',
  description:
    'Lay out a 1640 × 624 Facebook cover photo for a page or profile, with the strip that phones show marked so nothing gets cut.',
  intro:
    'A Facebook cover is a wide banner, and computers and phones crop it differently. Computers show the full width, while phones show a narrower middle section. This tool starts at 1640 × 624 pixels with your headline centred, so it falls inside the part that everyone sees.\n\nAdd a tagline, a background gradient, a solid color or your own photo, and a logo if you want one. Then open the check image: the middle 1110 pixels that phones keep are outlined, so you can see before uploading whether a word or a logo will be cut off at the sides. The guides only appear on the check image, never on the PNG, JPG or WebP you download.',
  keywords: [
    'fb cover',
    'cover photo maker',
    'facebook banner',
    'page header',
    'profile cover',
    '1640x624',
    'timeline cover',
    'header photo',
    'mobile crop',
  ],
  faq: [
    {
      q: 'What size should a Facebook cover photo be?',
      a: 'This tool uses 1640 × 624 pixels, twice the 820 × 312 that a computer screen shows, so the cover stays sharp on high-density displays. Facebook scales it down for each screen.',
    },
    {
      q: 'Which part of the cover do phones show?',
      a: 'Roughly the middle 1110 of the 1640 pixels, at full height. The left and right edges are trimmed on a phone. The outline on the check image marks that middle section. It is an approximation, because Facebook changes its layout from time to time.',
    },
    {
      q: 'Will my profile picture cover part of the design?',
      a: 'On a personal profile the round profile photo sits low on the left and can overlap the bottom corner of the cover. The check image does not mark this, so keep the bottom-left corner free of text. With the text centred, the default layout already does.',
    },
    {
      q: 'Can I use my own photo as the background?',
      a: 'Yes. Add a photo up to 50 MB and it is scaled to fill the banner, with an optional dark layer so the text stays readable. The photo is processed in this tab and is not uploaded.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Make a Facebook cover',
    intent: 'create',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: {
    of: 'social/social-image-maker',
    values: { size: 'facebook-cover', align: 'center' },
  },
});
