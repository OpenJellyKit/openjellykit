import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-resizer',
  category: 'image',
  title: 'Batch Image Resizer',
  description:
    'Apply one size rule to many images at once: fit a width, fit a height, exact pixels or a percentage.',
  intro:
    'Resize a whole set of pictures to the same rule and download the lot as one ZIP. This page starts at "fit within 1200 px wide, any height", the usual rule for a blog or product catalogue: each picture keeps its proportions and nothing is enlarged.\n\nTo fit a height instead, set the width to 0 and enter the height. Exact size stretches every picture to the numbers you give, and percentage scales each one by the same factor. The output keeps each file\'s format unless you choose another.',
  keywords: [
    'resize multiple images',
    'bulk resize photos',
    'resize folder of images',
    'mass resize',
    'same size images',
    'scale images',
    'shrink many photos',
  ],
  related: [
    'image/image-resizer',
    'image/batch-crop-to-ratio',
    'image/batch-image-compressor',
    'image/web-image-optimizer',
  ],
  faq: [
    {
      q: 'How do I make every image the same width?',
      a: 'Keep "Fit within", type the width and set the height to 0. Each picture is scaled so its width matches and its height follows its own proportions. Pictures already narrower stay as they are unless you allow enlarging.',
    },
    {
      q: 'How do I make them all exactly the same size without stretching?',
      a: 'Exact size stretches pictures whose shape differs. To get identical dimensions without distortion, crop them to one aspect ratio first with the batch crop tool, then resize.',
    },
    {
      q: 'Is there a limit on how many images?',
      a: 'Up to 300 files of up to 200 MB each, and no output side over 16,384 px. They are processed one at a time, so memory use stays near that of a single picture.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Resize all',
    intent: 'edit',
    relevance: 55,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  preset: { of: 'image/image-resizer', values: { mode: 'fit', width: 1200, height: 0 } },
});
