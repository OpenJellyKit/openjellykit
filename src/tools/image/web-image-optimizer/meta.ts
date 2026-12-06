import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'web-image-optimizer',
  category: 'image',
  title: 'Web Image Optimizer',
  description:
    'Prepare photos for a website in one pass: longest side capped at 1920 px, saved as WebP at quality 80.',
  intro:
    'Images straight from a camera or phone are often 4000 px wide and several megabytes, far more than any web page shows. This page starts with settings suited to publishing: the longest side is brought down to 1920 px (smaller pictures are left at their size), and each image is saved as WebP at quality 80.\n\nBecause every picture is redrawn and re-encoded, the new file carries no EXIF block, so camera details and GPS location are not copied across. Every setting can still be changed before you run it.',
  keywords: [
    'optimize images for website',
    'webp for web',
    'page speed images',
    'remove exif',
    'blog photos',
    'lighter images',
    'core web vitals',
  ],
  related: [
    'image/batch-image-compressor',
    'image/image-resizer',
    'image/image-converter',
    'image/batch-image-converter',
  ],
  faq: [
    {
      q: 'Why 1920 pixels and quality 80?',
      a: 'A width of 1920 px covers a full-width image on most laptop and desktop screens, and quality 80 WebP is very hard to tell from the original at that size while usually weighing a small fraction of it. Lower the cap for thumbnails or content columns, which are often 800 to 1200 px wide.',
    },
    {
      q: 'Is the metadata really removed?',
      a: 'The picture is decoded to pixels and encoded again, and the encoder writes only the image itself. EXIF fields such as camera model, date and GPS position are not carried over. Orientation is applied to the pixels first, so photos stay the right way up.',
    },
    {
      q: 'What if my visitors use an old browser?',
      a: 'Every current browser shows WebP, including Safari since version 14. If you must support something older, switch the format to JPEG before running it.',
    },
    {
      q: 'Can I optimise in Safari?',
      a: 'Safari can display WebP but cannot write it from a page, so this tool reports that it cannot save WebP there. Choose JPEG in Safari, or run it in Chrome, Edge or Firefox.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Optimize for the web',
    intent: 'compress',
    relevance: 65,
    boostWhen: ['large'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/webp'] },
  preset: { of: 'image/image-compressor', values: { format: 'webp', quality: 80, maxSide: 1920 } },
});
