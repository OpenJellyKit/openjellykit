import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-compare',
  category: 'image',
  title: 'Image Compare',
  description:
    'Compare two images with a before and after slider, side by side, or as a map of every pixel that differs.',
  intro:
    'Check what an edit really changed, whether two exports are identical, or where a new screenshot differs from the last one. Add two images and switch between three views: a divider you slide across to reveal one over the other, the two next to each other, or a difference map.\n\nThe difference map marks every changed pixel in magenta over a faint copy of the first image, and counts them: how many, what share of the picture, the largest and average difference, and the rectangle that holds every change. A tolerance lets small differences, such as JPEG noise, count as the same.',
  keywords: [
    'before and after',
    'image diff',
    'pixel difference',
    'spot the difference',
    'visual regression',
    'screenshot diff',
    'compare photos',
    'image comparison slider',
  ],
  related: [
    'image/image-combiner',
    'image/image-dimensions',
    'image/image-resizer',
    'text/text-diff',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Both images are decoded by your browser the right way up. If their sizes differ, the slider and the difference map stretch the second to the size of the first, and the difference map says so.',
    'For the difference map, each pair of pixels is compared as it would look on white: the largest difference on any colour channel, or in transparency, is the pixel’s difference.',
    'Pixels whose difference is over the tolerance are counted and marked. The comparison runs in a background worker, so the page stays responsive and you can change views at any time.',
  ],
  faq: [
    {
      q: 'Why does the map show changes in an image that looks the same?',
      a: 'Saving a JPEG again, resizing or a colour profile can change pixel values by a few levels without a visible difference. Raise the tolerance to a few percent to ignore them; the largest difference figure shows how far apart the closest-looking pixels are.',
    },
    {
      q: 'What if the two images are different sizes?',
      a: 'The slider and the difference map stretch the second to the size of the first, and the difference map says so; side by side shows each at its own size. If the proportions differ too, the stretched image is distorted and the map will show widespread change, so crop them to the same shape first for a meaningful result.',
    },
    {
      q: 'How large can the images be?',
      a: 'Each file can be up to 100 MB. The slider and side-by-side views show any image your browser can open; the difference map works up to 25 megapixels, because it holds both images and the map in memory at once.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Compare',
    intent: 'inspect',
    relevance: 45,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, maxFiles: 2 },
});
