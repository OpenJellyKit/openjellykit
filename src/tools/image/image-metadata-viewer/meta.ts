import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-metadata-viewer',
  category: 'image',
  title: 'Image Metadata Viewer',
  description:
    'Read the camera, lens, shutter speed, aperture, ISO, timestamps and GPS coordinates stored inside a photo.',
  intro:
    'Find out how a picture was made. Drop in a photo to see the camera and lens that took it, the shutter speed, aperture, ISO, focal length and flash, when it was taken (with the time-zone offset when the camera recorded one), where, and any title, caption, keywords or copyright line. Every EXIF, GPS and IPTC field the file holds is listed underneath.\n\nThe file is read on this device and nothing is uploaded. Location is shown as coordinates in decimal degrees and in degrees, minutes and seconds; no map is loaded.',
  keywords: [
    'exif',
    'exif data',
    'camera settings',
    'shutter speed',
    'aperture',
    'iso',
    'lens model',
    'focal length',
    'date taken',
    'gps coordinates',
    'iptc',
    'photo info',
  ],
  related: [
    'security/exif-viewer',
    'image/strip-image-metadata',
    'security/exif-remover',
    'image/image-dimensions',
    'image/image-converter',
  ],
  howItWorks: [
    'The file’s structure is walked to find its EXIF and IPTC blocks, PNG text chunks and JPEG comments. WebP files are read through their EXIF chunk. An XMP block is noticed and reported, but its fields are not listed yet.',
    'The fields are decoded with the exifr library, which loads the first time you open a photo.',
    'Values are written the way photographers read them: 1/250 s rather than 0.004, f/2.8, +1/3 EV, and a lens range such as 24–105 mm f/4.',
    'GPS coordinates are converted to decimal degrees and to degrees, minutes and seconds. They are shown as text only, so no map service learns the place.',
  ],
  faq: [
    {
      q: 'Why is there no map of where the photo was taken?',
      a: 'Drawing a map would mean asking a map service for tiles around that spot, which would tell it the location. The coordinates have a copy button so you can paste them into a map yourself.',
    },
    {
      q: 'Why are some photos missing camera or exposure details?',
      a: 'Many apps and websites remove metadata when they save or recompress a picture, and screenshots and edited exports often never had it. The tool can only show what is stored in the file.',
    },
    {
      q: 'Are the timestamps in my time zone?',
      a: 'They are shown exactly as the camera stored them, which is usually its local clock time. When the camera also recorded an offset such as +02:00 it is added. GPS time, when present, is in UTC.',
    },
    {
      q: 'Which formats and sizes does it read?',
      a: 'JPEG, PNG, WebP, HEIC and TIFF files up to 200 MB. AVIF, GIF and RAW camera files are not supported. Manufacturer maker notes and XMP fields are not decoded, and the full list stops at 500 fields.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/tiff'],
    minFiles: 1,
    maxFiles: 1,
    action: 'View photo details',
    intent: 'inspect',
    relevance: 45,
    boostWhen: ['hasExif', 'hasGps'],
  },
  limits: { maxInputBytes: 200 * 1024 * 1024 },
});
