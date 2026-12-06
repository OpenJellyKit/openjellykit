import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-converter',
  category: 'image',
  title: 'Image Converter',
  description:
    'Convert images between HEIC, JPEG, PNG, WebP, AVIF and GIF, one file or a whole batch, with quality and colour settings, all in one zip.',
  intro:
    'Turn a folder of pictures into the format you need: PNG for lossless graphics and transparency, JPEG for photos that open everywhere, WebP for smaller web images, AVIF where your browser can write it, or a still GIF for places that take nothing else. Drop in iPhone HEIC photos or any standard image and download the results one by one or together as a zip.\n\nEach image is decoded and re-encoded locally in your browser (with a built-in HEIF decoder for HEIC photos), so nothing is uploaded. Before converting, the tool checks which formats this browser can really save and tells you plainly if one is missing, instead of quietly handing you a PNG with the wrong name. GIF is written by the tool itself, so it works in every browser.',
  keywords: [
    'change image format',
    'convert photo',
    'heic to jpg',
    'heif converter',
    'jpeg',
    'png',
    'webp',
    'avif',
    'gif',
    'file type',
    'batch convert',
    'save as',
    'transparent background',
  ],
  related: [
    'image/heic-to-jpg',
    'image/heic-to-png',
    'image/heic-to-webp',
    'image/image-compressor',
    'image/image-resizer',
    'image/png-to-jpg',
  ],
  howItWorks: [
    'Each file is recognised from its first bytes, not its name, and decoded the right way up (phone rotation is applied). HEIC and HEIF photos are decoded locally in a worker with libheif whenever your browser does not open them natively.',
    'The picture is drawn onto a canvas. For JPEG, which has no transparency, transparent areas are filled with the background colour you choose.',
    'The canvas is encoded in the chosen format and the result is checked byte by byte, because some browsers silently write PNG when they cannot write WebP or AVIF.',
    'For GIF, a palette of up to 256 colours is built from the picture itself (every colour is kept exactly when there are few enough), dithered if you ask, and written in a background worker.',
  ],
  faq: [
    {
      q: 'Which formats can I convert from?',
      a: 'JPEG, PNG, WebP, GIF, BMP, ICO and HEIC/HEIF in every browser, AVIF in current browsers, and TIFF in Safari. HEIC photos are decoded locally on your device using a self-hosted libheif WebAssembly decoder (about 1.5 MB on first use, then cached offline).',
    },
    {
      q: 'Why can I not save as WebP or AVIF?',
      a: 'Saving uses the encoders built into your browser. Safari cannot write WebP from a canvas, and few browsers can write AVIF. The tool tests this when the page opens and tells you which formats are available.',
    },
    {
      q: 'What happens to animated GIFs and WebPs?',
      a: 'Only the first frame is converted. Each animated file is marked in the list before you start, so this never comes as a surprise.',
    },
    {
      q: 'Is the photo metadata kept?',
      a: 'No. Redrawing the picture drops EXIF data such as GPS position, camera model and date, and colour profiles are converted to standard sRGB by the browser.',
    },
    {
      q: 'How large can an image be?',
      a: 'Files up to 200 MB each, up to 300 at once. Very large pictures are limited by what your browser can draw: about 100 megapixels on a computer and about 16.7 megapixels on an iPhone or iPad. GIF output takes pictures up to 4096 px a side.',
    },
    {
      q: 'What do I lose by saving as GIF?',
      a: 'GIF holds one palette of at most 256 colours and no partial transparency. Photos are reduced to that palette, with dithering to hide banding; a pixel at least half opaque becomes solid and anything less becomes clear. After converting, the tool lists each file that lost soft edges or colours, or came out larger than the original.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Convert format',
    intent: 'convert',
    relevance: 86,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
