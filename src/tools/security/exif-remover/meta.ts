import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'exif-remover',
  category: 'security',
  title: 'Photo Metadata Remover',
  description:
    'Remove GPS location, camera details, timestamps and other hidden metadata from JPEG, PNG and WebP photos in bulk.',
  intro:
    'Before you post, sell or send a photo, take out what it says about you: the GPS position, the phone or camera model and serial number, the date and time, editing software, author names and embedded preview images. Drop one photo or a few hundred and download them back under the same names.\n\nThe metadata is cut out of the file directly, so the picture itself is copied byte for byte and loses no quality. By default the rotation flag and colour profile are kept so photos still look the same; both can be removed too. Nothing is uploaded.',
  keywords: [
    'remove exif',
    'strip metadata',
    'remove gps from photo',
    'remove location from photo',
    'delete exif',
    'scrub metadata',
    'anonymize photo',
    'geotag remover',
    'xmp',
    'iptc',
    'privacy',
  ],
  related: [
    'security/exif-viewer',
    'image/strip-image-metadata',
    'image/image-compressor',
    'security/text-redactor',
  ],
  howItWorks: [
    'Each file is walked block by block: JPEG segments, PNG chunks or WebP chunks. Nothing is decoded or re-compressed.',
    'EXIF, XMP, IPTC, comments, text notes, timestamps, embedded previews, maker and app data, and anything stored after the end of the image are dropped.',
    'If the photo was stored sideways, a new EXIF block holding only the rotation is written, so it still displays upright. Turn off "Keep rotation" to leave even that out.',
    'Rendering information (dimensions, transparency, pixel density and, unless you turn it off, the colour profile) is kept, and the file keeps its name and format.',
  ],
  faq: [
    {
      q: 'Does this reduce the quality of my photos?',
      a: 'No. The compressed picture data is copied unchanged; only the metadata blocks around it are removed. The files usually get slightly smaller.',
    },
    {
      q: 'Why are HEIC and TIFF files not accepted?',
      a: 'In those formats the metadata is woven into the file’s index rather than kept in separate blocks, so it cannot be cut out safely without rebuilding the file. Convert them to JPEG first, or check them with the photo privacy checker.',
    },
    {
      q: 'What else is removed besides EXIF?',
      a: 'Extra images stored after the main picture are removed too, such as depth maps, Motion Photo videos and HDR gain maps that some phones append. The photo looks the same, but those extra effects are lost.',
    },
    {
      q: 'How many photos can I clean at once?',
      a: 'Up to 500 files of up to 200 MB each. They are cleaned one after another on this device and can be downloaded singly or together as a zip.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg', 'image/png', 'image/webp'],
    minFiles: 1,
    action: 'Remove location and camera data',
    intent: 'protect',
    relevance: 60,
    boostWhen: ['hasGps', 'hasExif'],
    prefersMany: true,
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 500 },
});
