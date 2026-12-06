import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'images-to-pdf',
  category: 'pdf',
  title: 'Images to PDF Converter',
  description:
    'Combine JPG, PNG, HEIC, WebP and other images into one PDF, one per page or several to a page, in the order you choose.',
  intro:
    'Add photos, scans or screenshots, put them in order, and get a single PDF: one image per page, or two, four, six or nine to a page in a tidy grid. Pages can be A4, Letter and other paper sizes, turned to suit each image, or exactly the size of each image.\n\nJPEG photos go into the PDF byte for byte, with no recompression and no loss of quality, and phone photos stay upright. PNG images keep every pixel, at 8 bits per channel. iPhone HEIC photos and other formats such as WebP or GIF are decoded locally in your browser first, with nothing uploaded.',
  keywords: [
    'jpg to pdf',
    'png to pdf',
    'photos to pdf',
    'combine pictures',
    'scans to pdf',
    'screenshots to pdf',
    'heic to pdf',
    'webp to pdf',
    'photo album pdf',
  ],
  related: [
    'pdf/heic-to-pdf',
    'pdf/merge-pdf',
    'pdf/pdf-to-images',
    'pdf/text-to-pdf',
    'pdf/docx-to-pdf',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each image is read in your browser. JPEG files are kept exactly as they are and PNG files keep every pixel; HEIC photos are decoded locally with libheif and other formats such as WebP, GIF and BMP are redrawn, photos as high-quality JPEG and graphics as lossless PNG.',
    'The pages are planned from your options: the paper size and orientation, how many images go on a page, and whether each image fits whole or fills its space.',
    'The PDF is written in a background worker with pdf-lib, each image embedded once. A JPEG’s EXIF orientation is applied as it is drawn, so its bytes stay untouched.',
  ],
  faq: [
    {
      q: 'Does converting reduce the quality of my photos?',
      a: 'Not for JPEG: it is embedded exactly as it is. PNGs keep every pixel, at 8 bits per channel. Formats a PDF cannot hold directly, such as WebP and HEIC, are converted first, photos to JPEG at high quality and graphics to PNG.',
    },
    {
      q: 'Can I convert iPhone HEIC photos?',
      a: 'Yes, in every browser. HEIC and HEIF photos are decoded locally on your device using a self-hosted libheif WebAssembly decoder (about 1.5 MB on first use, then cached offline), upright with phone rotation applied.',
    },
    {
      q: 'How do I change the order of the pages?',
      a: 'Images go into the PDF in the order of the list. Move an image up or down with its arrow buttons before making the PDF.',
    },
    {
      q: 'What does “Same as each image” do?',
      a: 'Each page takes the size of its image, at 96 pixels per inch, plus the margins, so nothing is scaled or cropped. Very large images are scaled to the largest page size PDF readers allow, 200 inches.',
    },
    {
      q: 'How many images can I add?',
      a: 'Up to 200 images of up to 100 MB each, and 1 GB in all. Large sets take longer, as every image is held in memory while the PDF is written.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    action: 'Make a PDF',
    intent: 'convert',
    relevance: 80,
    prefersMany: true,
    // Formats a PDF cannot hold are redrawn on the page's canvas, so the browser must open them.
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['application/pdf'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 200,
    maxTotalBytes: 1024 * 1024 * 1024,
  },
});
