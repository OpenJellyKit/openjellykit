import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'strip-image-metadata',
  category: 'image',
  title: 'Strip Image Metadata',
  description:
    'Cut EXIF, GPS, XMP, IPTC and ICC colour profile blocks out of JPEG, PNG and WebP files without re-encoding the pixels.',
  intro:
    'Image files carry far more than pixels: EXIF camera data and GPS coordinates, XMP edit histories, IPTC captions and credits, text chunks, embedded thumbnails and an ICC colour profile. This page starts with all of that set to go, colour profile included, so the files you save hold the picture and very little else.\n\nThe blocks are removed from the file’s own structure, JPEG segments, PNG chunks or WebP chunks, and the compressed image data is copied across untouched, so there is no quality loss and the file usually gets smaller. The rotation flag is kept by default so photos stay upright; switch it off for a completely bare file.',
  keywords: [
    'remove exif data',
    'delete gps',
    'remove icc profile',
    'strip xmp',
    'clean photo',
    'lossless metadata removal',
    'png chunks',
    'jpeg app segments',
    'anonymise image',
    'before upload',
  ],
  faq: [
    {
      q: 'What changes when the colour profile is removed?',
      a: 'Most phone and web images are sRGB, and those look the same without it. A photo saved in a wide-gamut space such as Display P3 or Adobe RGB can look slightly duller once its profile is gone. Switch “Keep colour profile” back on if that matters.',
    },
    {
      q: 'Are the pixels re-compressed?',
      a: 'No. Only the metadata blocks are cut out; the compressed image data is copied byte for byte, so a JPEG does not lose another generation of quality.',
    },
    {
      q: 'Which formats can it clean?',
      a: 'JPEG, PNG and WebP. Other formats such as HEIC, TIFF or AVIF are refused with a message rather than saved half-cleaned.',
    },
    {
      q: 'Why does the photo stay upright?',
      a: 'Cameras often save a picture sideways and record how to turn it. By default that single value is carried over in a new, otherwise empty EXIF block. Switch “Keep rotation” off to drop it as well.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg', 'image/png', 'image/webp'],
    minFiles: 1,
    action: 'Remove metadata',
    intent: 'protect',
    relevance: 55,
    boostWhen: ['hasGps', 'hasExif'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  preset: { of: 'security/exif-remover', values: { keepColorProfile: false } },
});
