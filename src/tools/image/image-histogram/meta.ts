import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-histogram',
  category: 'image',
  title: 'Image Histogram Viewer',
  description:
    'See the luminance, red, green and blue histograms of a photo, with clipping warnings and exposure figures such as mean and median.',
  intro:
    'A histogram shows how many pixels sit at each brightness from black (0) to white (255). It answers questions a screen can hide: are the highlights blown, are the shadows crushed, is the picture really as dark as it looks on a dim phone?\n\nDrop in a photo to see four histograms side by side, switch to a logarithmic scale to spot small counts next to a tall peak, and read the figures underneath: mean and median brightness, how far the median sits from middle grey in stops, the share of shadows, midtones and highlights, and which channels clip. The counts can be saved as CSV for a spreadsheet.',
  keywords: [
    'exposure',
    'clipping',
    'rgb levels',
    'luminance',
    'brightness distribution',
    'blown highlights',
    'crushed shadows',
    'tonal range',
    'photo analysis',
  ],
  related: [
    'image/levels-curves-editor',
    'image/auto-white-balance',
    'image/gamma-correction',
    'image/image-metadata-viewer',
    'image/palette-from-image',
    'image/dominant-color-extractor',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The first frame of the image is decoded, upright, and every pixel that is not fully transparent is counted into 256 bins for red, green and blue.',
    'Luminance uses the Rec. 601 weights (0.299 red, 0.587 green, 0.114 blue) on the stored values, the brightness most image editors chart.',
    'A channel is reported as clipped when 0.5% or more of its pixels sit at exactly 0 or 255, where any detail they had is gone.',
    'Stops from middle grey compare the median luminance, converted to linear light, with 18% grey: +1 stop is twice as bright.',
  ],
  faq: [
    {
      q: 'What does a good histogram look like?',
      a: 'There is no single right shape. A snowy scene should lean right and a night scene left. What usually matters is the ends: a tall spike at 255 means highlights lost to white, and one at 0 means shadows lost to black.',
    },
    {
      q: 'Why do the colour channels clip when luminance does not?',
      a: 'A bright red flower can have its red channel at 255 while green and blue stay low, so its luminance is moderate. The colour detail in that red is still lost, which is why each channel is checked on its own.',
    },
    {
      q: 'Does it read RAW files?',
      a: 'No. It reads JPEG, PNG, WebP, AVIF, GIF, BMP and HEIC everywhere, and TIFF in Safari. A JPEG has already been processed by the camera, so its histogram can differ from the RAW file’s.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Files up to 200 MB and pictures up to 40 megapixels, or about 16.7 megapixels on browsers with a smaller canvas such as Safari on iPhone. Larger pictures are refused with a message before they are read.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. The image is decoded and counted by your browser, in a background worker on your own device, and nothing is sent anywhere.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Show histogram',
    intent: 'inspect',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/csv'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 50 * 1024 * 1024 },
});
