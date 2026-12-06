import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-watermark',
  category: 'image',
  title: 'Image Watermark',
  description:
    'Stamp your name or logo on one photo or a whole batch, in a corner or tiled across, with opacity and rotation, and download them as a ZIP.',
  intro:
    'Protect or credit your photos before you share them. Type a line of text or choose a logo, set its size, opacity and angle, and put it in any of nine positions or repeat it across the whole picture so it cannot simply be cropped away.\n\nDrop in as many images as you like: each one is stamped at its own full size, with the watermark scaled to its width so it looks the same on portrait and landscape shots. Files keep their format where the browser can write it (JPEG stays JPEG, WebP stays WebP except in Safari, which saves it as PNG, and everything else becomes PNG) unless you choose another, and the whole batch downloads as one ZIP.',
  keywords: [
    'copyright',
    'stamp',
    'logo on photo',
    'brand images',
    'protect photos',
    'batch',
    'tile',
    'overlay',
    'transparent text',
    'photographer',
    'zip',
  ],
  related: [
    'image/add-text-to-image',
    'image/image-resizer',
    'image/image-compressor',
    'image/image-border-frame',
    'image/image-converter',
  ],
  howItWorks: [
    'Each image is decoded by your browser and drawn at full size on a canvas; nothing is uploaded.',
    'The text or logo is sized as a share of that image’s width, placed by its turned outline so it stays inside the margin, or repeated in a brick pattern for Tiled.',
    'All copies are drawn on a layer of their own and faded together, so overlapping strokes do not show through each other.',
    'The result is encoded in the format you chose, and every finished file can be downloaded alone or together as a ZIP.',
  ],
  faq: [
    {
      q: 'Can a tiled watermark be removed?',
      a: 'Not by cropping, which is the point of tiling. No visible watermark is impossible to remove with enough editing work, so treat it as a deterrent and a credit, not a lock.',
    },
    {
      q: 'Which logo works best?',
      a: 'A PNG with a transparent background, so only the mark itself is stamped. Logos up to 20 MB and 16.7 megapixels are accepted; a few hundred pixels across is plenty.',
    },
    {
      q: 'Is the image quality reduced?',
      a: 'PNG output is lossless. JPEG and WebP are compressed once more at the quality you set (90% by default), which is hard to tell apart from the original.',
    },
    {
      q: 'How many images can I do at once?',
      a: 'Up to 300 files, each up to 100 MB. They are processed one after another in this tab, so a large batch takes a while but never leaves your device.',
    },
    {
      q: 'What happens to HEIC, AVIF or other formats?',
      a: 'HEIC opens in every browser through a built-in local decoder; AVIF and other formats open wherever your browser supports them. They are watermarked and saved as PNG, or as JPEG or WebP if you choose. Browsers that cannot open a format say so for that file.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    action: 'Watermark',
    intent: 'edit',
    relevance: 50,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: {
    maxInputBytes: 100 * 1024 * 1024,
    maxFiles: 300,
    warnBytes: 30 * 1024 * 1024,
  },
});
