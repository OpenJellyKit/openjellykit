import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'exif-viewer',
  category: 'security',
  title: 'Photo Privacy Checker',
  description:
    'See what a photo gives away before you share it: GPS location, camera and serial number, timestamps and owner names.',
  intro:
    'Photos carry hidden details written by the phone or camera that took them. Drop one here to see, in plain terms, whether it reveals where it was taken, which device took it, when, and who owns it, followed by the complete list of fields for anyone who wants every detail.\n\nThe file is read on this device and never uploaded, so it is safe to check private pictures. JPEG, PNG, WebP, HEIC and TIFF files are supported.',
  keywords: [
    'exif',
    'metadata',
    'gps location',
    'geotag',
    'photo location',
    'camera serial number',
    'exif data',
    'image privacy',
    'where was this photo taken',
    'xmp',
    'iptc',
  ],
  related: [
    'security/exif-remover',
    'image/image-metadata-viewer',
    'image/strip-image-metadata',
    'security/text-redactor',
  ],
  howItWorks: [
    'The file’s structure is walked block by block to find EXIF, XMP, IPTC, comments, text notes and anything stored after the image.',
    'EXIF, GPS, XMP and IPTC fields are decoded with the exifr library, loaded the first time you check a photo. WebP files are read through their EXIF chunk.',
    'Coordinates are converted from degrees, minutes and seconds into decimal degrees. They are shown as text only; no map service is contacted.',
    'Details are graded by risk: location, serial numbers and names first, then device, timestamps and embedded previews.',
  ],
  faq: [
    {
      q: 'Does a photo sent through a messaging app keep its location?',
      a: 'Many messaging and social apps remove location when they recompress a picture, but email, cloud links and file transfers usually keep the original file with everything in it. Check the exact file you are about to send.',
    },
    {
      q: 'Why is the location shown as numbers, not a map?',
      a: 'Showing a map would mean asking a map service for tiles around that spot, which would tell it the location. The coordinates can be copied and pasted into a map yourself if you want to see the place.',
    },
    {
      q: 'Is the full list of fields complete?',
      a: 'It shows the standard EXIF, GPS, XMP, IPTC and PNG text fields, up to 300 rows. Manufacturer-specific maker notes are not decoded; the remover deletes them along with everything else.',
    },
    {
      q: 'How large a photo can I check?',
      a: 'Files up to 200 MB. Only the metadata is examined, so even large photos are checked in moments.',
    },
  ],
  accepts: {
    kinds: ['image/jpeg', 'image/heic', 'image/png', 'image/webp', 'image/tiff'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Check privacy data',
    intent: 'inspect',
    relevance: 45,
    boostWhen: ['hasGps', 'hasExif'],
  },
  limits: { maxInputBytes: 200 * 1024 * 1024 },
});
