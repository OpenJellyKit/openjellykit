import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'batch-image-processor',
  category: 'files',
  title: 'Batch Image Processor',
  description:
    'Resize, convert and recompress a whole set of images in one go, and download the results as a single ZIP.',
  intro:
    'Getting a folder of photos ready for a website, an email or a listing usually means the same three steps for every file: make it smaller, save it in a sensible format, and squeeze the file size. This tool applies one set of choices to every image you add and hands back one ZIP.\n\nResize to fit a box, cap the longest side or scale by a percentage; save as JPEG, PNG or WebP, or keep each original format; set the quality. Several images are processed at once in the background, on your device, and nothing is uploaded.',
  keywords: [
    'bulk resize',
    'resize many photos',
    'convert images',
    'compress photos',
    'jpg',
    'png',
    'webp',
    'bulk',
    'shrink pictures',
    'zip',
  ],
  related: [
    'image/image-resizer',
    'image/image-compressor',
    'files/zip-maker',
    'files/batch-file-rename',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each image is opened by the browser, turned upright according to its camera orientation, and drawn at the new size with high-quality smoothing.',
    'It is then saved in the chosen format at the chosen quality. Transparent areas become white in JPEG, which has no transparency.',
    'Up to four images are processed at once in background workers where the browser supports drawing there, and one at a time on the page otherwise.',
    'The results are packed into one ZIP without compressing them again, since the images are already compressed. Clashing names are numbered.',
  ],
  faq: [
    {
      q: 'Is the photo metadata kept?',
      a: 'No. Saving through the browser writes a fresh file, so EXIF data such as camera details, dates and GPS location is removed. The image is turned upright first, so it still displays the right way up.',
    },
    {
      q: 'What does "Same as original" do with HEIC, GIF or AVIF files?',
      a: 'Browsers can only write JPEG, PNG and WebP. HEIC photos are saved as JPEG; other formats, such as GIF, BMP and AVIF, are saved as PNG so that transparency survives. Animated GIFs keep only their first frame.',
    },
    {
      q: 'Why does WebP fail in Safari?',
      a: 'Safari can open WebP images but cannot write them from a web page. The tool stops and says so rather than handing you PNGs with the wrong name. Choose JPEG or PNG there.',
    },
    {
      q: 'What if one of the images cannot be opened?',
      a: 'The batch stops and names the file, so nothing is silently missing from the ZIP. Remove that file and run it again. HEIC opens in every browser; TIFF opens only in Safari.',
    },
    {
      q: 'How many images can I add?',
      a: 'Up to 500 images of up to 100 MB each, and 1 GB in all. The ZIP is built in memory, so on a phone smaller batches are kinder.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 2,
    action: 'Process all',
    intent: 'edit',
    relevance: 55,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['application/zip'] },
  limits: {
    maxFiles: 500,
    maxInputBytes: 100 * 1024 * 1024,
    maxTotalBytes: 1024 * 1024 * 1024,
    warnBytes: 40 * 1024 * 1024,
  },
});
