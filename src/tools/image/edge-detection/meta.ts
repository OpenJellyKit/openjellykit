import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'edge-detection',
  category: 'image',
  title: 'Edge Detection',
  description:
    'Find the outlines in a picture with a Sobel filter and save them as a black and white line image, with a threshold for cleaner lines.',
  intro:
    'Every place where brightness changes sharply becomes a line: the edge of a building against the sky, the outline of a face, the lettering on a sign. Flat areas turn black and a full black-to-white step comes out pure white, with softer edges in grey between.\n\nRaise the threshold to keep only the stronger edges as clean white lines, and switch on dark lines on white for something closer to a pencil outline or a colouring-page sketch.',
  keywords: [
    'sobel',
    'outline',
    'contour',
    'line art',
    'sketch',
    'trace',
    'gradient magnitude',
    'computer vision',
  ],
  faq: [
    {
      q: 'Which edge detector is this?',
      a: 'The Sobel operator, applied to the picture’s brightness (Rec. 709 weights). Its 3 × 3 kernels give the horizontal and vertical change, and the line strength is their combined magnitude.',
    },
    {
      q: 'Is this the Canny method?',
      a: 'No. Canny adds smoothing, thinning to one-pixel lines and two thresholds. Here you get the plain Sobel magnitude with a single optional threshold, so lines can be a few pixels wide.',
    },
    {
      q: 'My photo gives a noisy result. What helps?',
      a: 'Raise the threshold so weak edges drop out, or blur the photo slightly first with the blur effect, save it, and run edge detection on that.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Detect edges',
    intent: 'edit',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  preset: { of: 'image/image-effects', values: { effect: 'edges' } },
});
