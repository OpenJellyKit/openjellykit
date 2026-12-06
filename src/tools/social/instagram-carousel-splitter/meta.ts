import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'instagram-carousel-splitter',
  category: 'social',
  title: 'Instagram Carousel Splitter',
  description:
    'Split a wide panorama into 1080 × 1350 or 1080 × 1080 carousel slides whose edges line up, so swiping looks like one image.',
  intro:
    'Post a panorama as a carousel that flows from one slide to the next. Drop in a wide photo or a designed banner and get numbered slides, each exactly 1080 × 1350 pixels (the tall 4:5 format) or 1080 × 1080 (square). Because every slide is cut from the same scaled picture, the right edge of one slide continues straight into the left edge of the next, and swiping through them reads as one continuous image.\n\nThe number of slides is chosen from your picture’s shape so as little as possible is cropped, and you can set it yourself. Crop evenly to fill every slide, or keep the whole picture on a border colour. A seam guide shows where each cut falls before you post.',
  keywords: [
    'panorama carousel',
    'seamless carousel',
    'swipeable post',
    'split panorama',
    'ig slides',
    '4:5 slides',
    '1080x1350',
    'multi image post',
  ],
  faq: [
    {
      q: 'What size are the slides?',
      a: 'Exactly 1080 × 1350 pixels for the 4:5 portrait choice, or 1080 × 1080 for square, whatever the size of your picture. Every slide from one run has the same size, so a post never mixes shapes.',
    },
    {
      q: 'Will the slides really join up when people swipe?',
      a: 'Yes. Each slide is drawn from the same scaled picture, shifted by exactly one slide width, so the last column of one slide and the first column of the next are neighbours in the original. Nothing is lost or repeated at a cut.',
    },
    {
      q: 'How many slides will I get?',
      a: 'By default, the count whose combined shape is closest to your picture: a 3240 × 1350 panorama gives three 4:5 slides. Choose a number from 1 to 20 to override it; the picture is then cropped from both sides, or from top and bottom, to fit.',
    },
    {
      q: 'What is the extra seams file?',
      a: 'A small preview of the whole picture with the cuts marked, slide numbers added and any cropped part shaded. It is there for checking, not for posting: upload only the numbered slides, in file order.',
    },
    {
      q: 'Is my photo uploaded anywhere?',
      a: 'No. The picture is decoded, cut and saved in your browser, and the slides are downloaded straight from it.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Split into carousel slides',
    intent: 'organize',
    relevance: 35,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'application/zip'] },
  preset: { of: 'image/image-splitter', values: { mode: 'slides' } },
});
