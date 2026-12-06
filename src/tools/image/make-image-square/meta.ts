import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'make-image-square',
  category: 'image',
  title: 'Make Image Square Without Cropping',
  description:
    'Pad any photo out to a square with a white or coloured background, so it posts whole instead of being cropped by a square frame.',
  intro:
    'Square frames crop whatever does not fit them: the ends of a panorama, the feet in a full-length shot, the edge of a poster. This page avoids that by growing the canvas instead of cutting the picture. A wide photo gets equal white bands above and below, a tall one at its left and right, until it is exactly square. The photo itself is not scaled or resampled, so a 4000 × 3000 picture becomes 4000 × 4000.\n\nPick another padding colour to match your feed, or choose transparent padding when saving PNG or WebP. Drop a whole set of pictures and they come back together in one zip, made in your browser.',
  keywords: [
    'square photo no crop',
    'add white background',
    'fit photo in square',
    'post without cropping',
    'white border',
    'letterbox',
    '1:1',
    'square canvas',
  ],
  related: [
    'image/batch-image-transform',
    'image/image-resizer',
    'image/image-cropper',
    'social/social-image-resizer',
  ],
  faq: [
    {
      q: 'Does making it square lower the quality?',
      a: 'The picture is not scaled, so its pixels are kept as they are. PNG keeps them exactly; JPEG and WebP are compressed once more when saved, at a high quality of 92 unless you choose a format and set one.',
    },
    {
      q: 'Can I use a colour other than white?',
      a: 'Yes. Change the padding colour, or turn on transparent padding when the result is PNG or WebP. JPEG has no transparency, so a JPEG result always uses the colour.',
    },
    {
      q: 'How big is the square?',
      a: 'As big as the photo\'s longer side: 3000 × 2000 becomes 3000 × 3000. To get a fixed size such as 1080 × 1080, resize the square afterwards, or use the Image Resizer in Exact size mode with "Pad".',
    },
    {
      q: 'Why was a very large photo refused on my iPhone?',
      a: 'Safari on iPhone and iPad cannot draw images over about 16.7 megapixels, and squaring a photo adds pixels. A 12-megapixel phone photo fits; a 48-megapixel one does not. Resize it smaller first.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    action: 'Pad to a square',
    intent: 'edit',
    relevance: 45,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] },
  preset: {
    of: 'image/batch-image-transform',
    values: { ratioFit: 'pad', padRatio: '1:1', paddingColor: '#ffffff' },
  },
});
